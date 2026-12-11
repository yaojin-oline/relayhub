package sqlite

import (
	"context"
	"errors"
	"testing"
	"time"

	"relayhub/internal/store"
)

func TestRegistrationHashAndRollback(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	now := time.Now()
	if err := st.CreateRegistrationChallenge(ctx, "challenge", "new@example.com", "SECRET", "ip", now); err != nil {
		t.Fatal(err)
	}
	var hash string
	if err := st.db.QueryRowContext(ctx, `SELECT code_hash FROM registration_challenge WHERE id='challenge'`).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	if hash == "SECRET" || hash != codeHash("SECRET") {
		t.Fatal("code not hashed")
	}
	// Force failure after CreateUser, at the final verified binding write.
	if _, err := st.db.ExecContext(ctx, `CREATE TRIGGER fail_registration_binding BEFORE INSERT ON user_notify_binding BEGIN SELECT RAISE(ABORT,'test rollback'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.RegisterUser(ctx, "challenge", "new@example.com", "SECRET", "new-user", "hash", "ip", now); err == nil {
		t.Fatal("forced failure accepted")
	}
	if user, err := st.GetUserByUsername(ctx, "new-user"); err != nil || user != nil {
		t.Fatalf("partial user=%+v err=%v", user, err)
	}
	var count int
	if err := st.db.QueryRowContext(ctx, `SELECT count(*) FROM user_registration_email`).Scan(&count); err != nil || count != 0 {
		t.Fatalf("partial email count=%d err=%v", count, err)
	}
	if _, err := st.db.ExecContext(ctx, `DROP TRIGGER fail_registration_binding`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.RegisterUser(ctx, "challenge", "new@example.com", "SECRET", "new-user", "hash", "ip", now); err != nil {
		t.Fatalf("rollback consumed code: %v", err)
	}
}

func TestRegistrationChallengeSurvivesReopen(t *testing.T) {
	ctx := context.Background()
	options := Options{Path: t.TempDir() + "/registration.db"}
	st, err := Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	if err := st.CreateRegistrationChallenge(ctx, "durable", "durable@example.com", "CODE", "ip", now); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	st, err = Open(ctx, options)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	id, err := st.RegisterUser(ctx, "durable", "durable@example.com", "CODE", "durable", "hash", "ip", now)
	if err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteUser(ctx, id); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateRegistrationChallenge(ctx, "deleted", "durable@example.com", "NEW", "new-ip", now.Add(time.Minute)); err != nil {
		t.Fatalf("deleted user retained email: %v", err)
	}
	for i := 0; i < 5; i++ {
		_, _ = st.RegisterUser(ctx, "deleted", "durable@example.com", "BAD", "new", "hash", "verify-ip", now.Add(time.Minute))
	}
	if _, err := st.RegisterUser(ctx, "deleted", "durable@example.com", "NEW", "new", "hash", "new-verify-ip", now.Add(time.Minute)); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("attempt count not durable: %v", err)
	}
}
