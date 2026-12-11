package sqlite

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"
	"relayhub/internal/store"
)

func TestUsers(t *testing.T) {
	ctx := context.Background()
	st, err := Open(ctx, Options{Path: ":memory:"})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close(ctx) })
	var seq int
	var name, filename string
	if err := st.db.QueryRowContext(ctx, `PRAGMA database_list`).Scan(&seq, &name, &filename); err != nil || filename != "" {
		t.Fatalf("expected in-memory database: filename=%q err=%v", filename, err)
	}
	count, err := st.CountUsers(ctx)
	if err != nil || count < 1 {
		t.Fatalf("initial users: count=%d err=%v", count, err)
	}
	owner, err := st.GetUser(ctx, 1)
	if err != nil || owner == nil || owner.Role != "owner" || owner.Username != "admin" || !strings.HasPrefix(owner.PasswordHash, "$2") {
		t.Fatalf("initial owner: %+v err=%v", owner, err)
	}
	if _, err := bcrypt.Cost([]byte(owner.PasswordHash)); err != nil {
		t.Fatalf("invalid owner hash: %v", err)
	}
	if _, err := time.Parse(time.RFC3339, owner.CreatedAt); err != nil {
		t.Fatalf("invalid creation time: %v", err)
	}
	if err := st.ensureOwner(ctx); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetUser(ctx, 1); err != nil || got == nil || *got != *owner {
		t.Fatalf("owner initialization not idempotent: %+v err=%v", got, err)
	}
	id, err := st.CreateUser(ctx, "alice", "x", "member")
	if err != nil || id <= 1 {
		t.Fatalf("create alice: id=%d err=%v", id, err)
	}
	alice, err := st.GetUserByUsername(ctx, "alice")
	if err != nil || alice == nil || alice.ID != id || alice.Username != "alice" || alice.PasswordHash != "x" || alice.Role != "member" {
		t.Fatalf("get alice: %+v err=%v", alice, err)
	}
	raw, err := json.Marshal(alice)
	if err != nil || strings.Contains(string(raw), "password_hash") || strings.Contains(string(raw), `"x"`) {
		t.Fatalf("password hash leaked: %s err=%v", raw, err)
	}
	if _, err := st.CreateUser(ctx, "alice", "different", "member"); err == nil {
		t.Fatal("duplicate username accepted")
	}
	if _, err := st.CreateUser(ctx, "invalid", "x", "admin"); err == nil {
		t.Fatal("invalid role accepted")
	}
	for _, username := range []string{"missing", "alice' OR 1=1 --"} {
		if got, err := st.GetUserByUsername(ctx, username); err != nil || got != nil {
			t.Fatalf("unexpected user for %q: %+v err=%v", username, got, err)
		}
	}
	if got, err := st.GetUser(ctx, -1); err != nil || got != nil {
		t.Fatalf("unexpected missing user: %+v err=%v", got, err)
	}
	rollback := errors.New("rollback user creation")
	err = st.WithTx(ctx, func(tx store.Store) error {
		if _, err := tx.CreateUser(ctx, "rolled-back", "x", "member"); err != nil {
			return err
		}
		if got, err := tx.GetUserByUsername(ctx, "rolled-back"); err != nil || got == nil {
			t.Fatalf("transaction cannot read its user: %+v err=%v", got, err)
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatalf("transaction error lost: %v", err)
	}
	if got, err := st.GetUserByUsername(ctx, "rolled-back"); err != nil || got != nil {
		t.Fatalf("user creation not rolled back: %+v err=%v", got, err)
	}
	if count, err := st.CountUsers(ctx); err != nil || count != 2 {
		t.Fatalf("unexpected final count: count=%d err=%v", count, err)
	}
}
