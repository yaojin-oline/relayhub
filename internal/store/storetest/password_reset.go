package storetest

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"relayhub/internal/store"
)

func testPasswordReset(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Now().Truncate(time.Minute)
	email := "reset@example.com"
	if err := st.CreateRegistrationChallenge(ctx, "reg", email, "REGISTER", "register-ip", now); err != nil {
		t.Fatal(err)
	}
	userID, err := st.RegisterUser(ctx, "reg", email, "REGISTER", "reset-member", "old-hash", "register-ip", now)
	if err != nil {
		t.Fatal(err)
	}
	// Registration codes cannot reset an existing account.
	if err := st.ResetUserPassword(ctx, "reg", email, "REGISTER", "attacker-hash", "cross-purpose", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("cross-purpose code: %v", err)
	}
	exists, err := st.CreatePasswordResetChallenge(ctx, "unknown", "missing@example.com", "CODE", "unknown-ip", now)
	if err != nil || exists {
		t.Fatalf("unknown email: %v %v", exists, err)
	}
	if err := st.ResetUserPassword(ctx, "unknown", "missing@example.com", "CODE", "hash", "unknown-verify", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("unknown reset: %v", err)
	}
	issue := func(id string, at time.Time) {
		t.Helper()
		exists, err := st.CreatePasswordResetChallenge(ctx, id, email, "CODE", id, at)
		if err != nil || !exists {
			t.Fatalf("issue %s: %v %v", id, exists, err)
		}
	}
	reset := func(id, code, ip string, at time.Time) error {
		return st.ResetUserPassword(ctx, id, email, code, "new-hash", ip, at)
	}
	issue("attempts", now)
	if _, err := st.CreatePasswordResetChallenge(ctx, "rate", email, "CODE", "other-ip", now); !errors.Is(err, store.ErrBindingRate) {
		t.Fatalf("resend rate: %v", err)
	}
	for i := 0; i < 5; i++ {
		if err := reset("attempts", "BAD", fmt.Sprintf("wrong-%d", i), now); !errors.Is(err, store.ErrRegistrationCode) {
			t.Fatal(err)
		}
	}
	if err := reset("attempts", "CODE", "correct-after-lock", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("attempt limit: %v", err)
	}
	now = now.Add(time.Minute)
	issue("expired", now)
	if err := reset("expired", "CODE", "expired-verify", now.Add(10*time.Minute)); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("expiry: %v", err)
	}
	now = now.Add(time.Minute)
	issue("revoked", now)
	if err := st.RevokePasswordResetChallenge(ctx, "revoked"); err != nil {
		t.Fatal(err)
	}
	if err := reset("revoked", "CODE", "revoke-verify", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("revoke: %v", err)
	}
	now = now.Add(time.Minute)
	issue("stale", now)
	if err := st.UpdateUserPassword(ctx, userID, "changed-by-owner"); err != nil {
		t.Fatal(err)
	}
	if err := reset("stale", "CODE", "stale-verify", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("code survived password change: %v", err)
	}
	// Verified registration identity remains usable after notification unbinding.
	if err := st.UnbindNotify(ctx, userID, "email", now); err != nil {
		t.Fatal(err)
	}
	now = now.Add(time.Minute)
	issue("disabled", now)
	if err := st.UpdateUser(ctx, userID, "reset-member", "member", false); err != nil {
		t.Fatal(err)
	}
	if err := reset("disabled", "CODE", "disabled-verify", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("disabled reset: %v", err)
	}
	if err := st.UpdateUser(ctx, userID, "reset-member", "member", true); err != nil {
		t.Fatal(err)
	}
	now = now.Add(time.Minute)
	issue("concurrent", now)
	if err := st.CreateAuthSession(ctx, "old-session", userID, time.Now().UTC().Format(time.RFC3339), time.Now().Add(time.Hour).UTC().Format(time.RFC3339), "", ""); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			results <- reset("concurrent", "CODE", fmt.Sprintf("concurrent-%d", i), now)
		}(i)
	}
	wg.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		} else if !errors.Is(err, store.ErrRegistrationCode) {
			t.Fatal(err)
		}
	}
	if successes != 1 {
		t.Fatalf("concurrent reset successes=%d", successes)
	}
	if id, err := st.GetAuthSession(ctx, "old-session"); err != nil || id != 0 {
		t.Fatalf("old session survived reset: %d %v", id, err)
	}
	user, err := st.GetUser(ctx, userID)
	if err != nil || user.PasswordHash != "new-hash" || user.MustChangePassword {
		t.Fatalf("reset user: %+v %v", user, err)
	}
}
