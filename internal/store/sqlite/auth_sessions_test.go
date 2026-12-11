package sqlite

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"relayhub/internal/secure"
	"relayhub/internal/store"
)

func TestInitialPasswordFileAndReopen(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	path := filepath.Join(dir, "auth.db")
	st, err := Open(ctx, Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	owner, err := st.GetUser(ctx, 1)
	if err != nil || owner == nil {
		t.Fatalf("owner missing: %v", err)
	}
	passwordPath := filepath.Join(dir, "initial_password.txt")
	password, err := os.ReadFile(passwordPath)
	if err != nil || len(password) != 16 || !secure.CheckPassword(owner.PasswordHash, string(password)) {
		t.Fatalf("initial password invalid: length=%d err=%v", len(password), err)
	}
	for _, c := range password {
		if !strings.ContainsRune("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", rune(c)) {
			t.Fatal("initial password contains a non-alphanumeric character")
		}
	}
	info, err := os.Stat(passwordPath)
	if err != nil || info.Mode().Perm() != 0o644 {
		t.Fatalf("initial password permissions: %v err=%v", info, err)
	}
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	// Reopening must preserve an initialized hash and must not recreate the file.
	if err := os.Remove(passwordPath); err != nil {
		t.Fatal(err)
	}
	st, err = Open(ctx, Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	got, err := st.GetUser(ctx, 1)
	if err != nil || got == nil || got.PasswordHash != owner.PasswordHash {
		t.Fatal("owner password changed on reopen", err)
	}
	if _, err := os.Stat(passwordPath); !os.IsNotExist(err) {
		t.Fatal("password file recreated on reopen", err)
	}
}

func TestAuthSessionsLifecycleAndTransactions(t *testing.T) {
	ctx := context.Background()
	st, err := Open(ctx, Options{Path: filepath.Join(t.TempDir(), "auth.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	now := time.Now().UTC()
	created := now.Format(time.RFC3339)
	future := now.Add(time.Hour).Format(time.RFC3339)
	past := now.Add(-time.Hour).Format(time.RFC3339)
	for _, tc := range []struct{ id, expiry string }{{"live", future}, {"expired", past}} {
		if err := st.CreateAuthSession(ctx, tc.id, 1, created, tc.expiry, "browser", "192.0.2.1"); err != nil {
			t.Fatal(err)
		}
	}
	if id, err := st.GetAuthSession(ctx, "live"); err != nil || id != 1 {
		t.Fatalf("live session id=%d err=%v", id, err)
	}
	for _, id := range []string{"missing", "expired"} {
		if userID, err := st.GetAuthSession(ctx, id); err != nil || userID != 0 {
			t.Fatalf("inactive session user=%d err=%v", userID, err)
		}
	}
	if err := st.PruneAuthSessions(ctx, created); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := st.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM auth_sessions`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("prune count=%d err=%v", count, err)
	}
	rollback := errors.New("rollback session")
	err = st.WithTx(ctx, func(tx store.Store) error {
		if err := tx.CreateAuthSession(ctx, "rolled-back", 1, created, future, "", ""); err != nil {
			return err
		}
		if id, err := tx.GetAuthSession(ctx, "rolled-back"); err != nil || id != 1 {
			t.Fatalf("transaction session id=%d err=%v", id, err)
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
	if id, err := st.GetAuthSession(ctx, "rolled-back"); err != nil || id != 0 {
		t.Fatalf("rolled back session id=%d err=%v", id, err)
	}
	if err := st.DeleteAuthSession(ctx, "live"); err != nil {
		t.Fatal(err)
	}
	if id, err := st.GetAuthSession(ctx, "live"); err != nil || id != 0 {
		t.Fatalf("deleted session id=%d err=%v", id, err)
	}
}

func TestInitialPasswordFlagUpgradeAndRotation(t *testing.T) {
	ctx := context.Background()
	opts := Options{Path: filepath.Join(t.TempDir(), "upgrade.db")}
	st, err := Open(ctx, opts)
	if err != nil {
		t.Fatal(err)
	}
	user, err := st.GetUser(ctx, 1)
	if err != nil || !user.MustChangePassword {
		t.Fatalf("new owner flag: %+v %v", user, err)
	}
	// Simulate an older installation with the original file/hash and no marker.
	if _, err := st.db.ExecContext(ctx, `UPDATE users SET must_change_password=0 WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	st, err = Open(ctx, opts)
	if err != nil {
		t.Fatal(err)
	}
	user, err = st.GetUser(ctx, 1)
	if err != nil || !user.MustChangePassword {
		t.Fatalf("upgrade flag: %+v %v", user, err)
	}
	hash, err := secure.HashPassword("rotated-password")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateUserPassword(ctx, 1, hash); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	st, err = Open(ctx, opts)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	user, err = st.GetUser(ctx, 1)
	if err != nil || user.MustChangePassword || user.PasswordHash != hash {
		t.Fatalf("rotation flag/hash: %+v %v", user, err)
	}
}
