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

func testRegistration(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Now().Truncate(time.Minute)
	issue := func(id, email, code string, at time.Time) {
		t.Helper()
		if err := st.CreateRegistrationChallenge(ctx, id, email, code, id, at); err != nil {
			t.Fatal(err)
		}
	}
	register := func(id, email, code, name, ip string, at time.Time) (int64, error) {
		return st.RegisterUser(ctx, id, email, code, name, "hash", ip, at)
	}
	issue("success", "success@example.com", "CODE", now)
	if _, err := register("success", "other@example.com", "CODE", "alice", "mismatch", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("email mismatch: %v", err)
	}
	if _, err := register("success", "success@example.com", "WRONG", "alice", "wrong", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("wrong code: %v", err)
	}
	id, err := register("success", "success@example.com", "CODE", "alice", "success", now)
	if err != nil {
		t.Fatal(err)
	}
	user, err := st.GetUser(ctx, id)
	if err != nil || user == nil || user.Role != "member" || !user.Enabled {
		t.Fatalf("user=%+v err=%v", user, err)
	}
	bindings, err := st.NotifyBindings(ctx, id)
	if err != nil || len(bindings) != 1 || bindings[0].Address != "success@example.com" {
		t.Fatalf("bindings=%+v err=%v", bindings, err)
	}
	if _, err := register("success", "success@example.com", "CODE", "replay", "replay", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("replay: %v", err)
	}
	if err := st.UnbindNotify(ctx, id, "email", now); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateRegistrationChallenge(ctx, "duplicate", "success@example.com", "CODE2", "duplicate", now.Add(time.Minute)); !errors.Is(err, store.ErrRegistrationConflict) {
		t.Fatalf("registration email lost after unbind: %v", err)
	}
	if err := st.DeleteUser(ctx, id); err != nil {
		t.Fatalf("delete registered user: %v", err)
	}
	if err := st.CreateRegistrationChallenge(ctx, "deleted-email", "success@example.com", "CODE3", "deleted-email", now.Add(2*time.Minute)); err != nil {
		t.Fatalf("deleted user retained email: %v", err)
	}

	issue("expired", "expired@example.com", "OLD", now)
	if _, err := register("expired", "expired@example.com", "OLD", "expired", "expired", now.Add(10*time.Minute)); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("expiry: %v", err)
	}
	issue("attempts", "attempts@example.com", "RIGHT", now)
	for i := 0; i < 5; i++ {
		if _, err := register("attempts", "attempts@example.com", "BAD", "attempts", fmt.Sprint(i), now); !errors.Is(err, store.ErrRegistrationCode) {
			t.Fatalf("attempt %d: %v", i, err)
		}
	}
	if _, err := register("attempts", "attempts@example.com", "RIGHT", "attempts", "fresh-ip", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("exhausted: %v", err)
	}
	issue("resend-old", "resend@example.com", "OLD", now)
	issue("resend-new", "resend@example.com", "NEW", now.Add(time.Minute))
	if _, err := register("resend-old", "resend@example.com", "OLD", "resend", "resend", now.Add(time.Minute)); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("resend old: %v", err)
	}
	if _, err := register("resend-new", "resend@example.com", "NEW", "admin", "conflict", now.Add(time.Minute)); !errors.Is(err, store.ErrRegistrationConflict) {
		t.Fatalf("duplicate username: %v", err)
	}
	if _, err := register("resend-new", "resend@example.com", "NEW", "resend", "retry", now.Add(time.Minute)); err != nil {
		t.Fatalf("failed registration consumed code: %v", err)
	}
	issue("revoked", "revoked@example.com", "REVOKED", now)
	if err := st.RevokeRegistrationChallenge(ctx, "revoked"); err != nil {
		t.Fatal(err)
	}
	if _, err := register("revoked", "revoked@example.com", "REVOKED", "revoked", "revoked", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("revoked: %v", err)
	}
}

func testRegistrationLimitsAndConcurrency(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Now().Truncate(time.Minute)
	for i := 0; i < 3; i++ {
		if err := st.CreateRegistrationChallenge(ctx, fmt.Sprint(i), fmt.Sprintf("%d@example.com", i), "CODE", "same-ip", now); err != nil {
			t.Fatal(err)
		}
	}
	if err := st.CreateRegistrationChallenge(ctx, "limit", "four@example.com", "CODE", "same-ip", now); !errors.Is(err, store.ErrBindingRate) {
		t.Fatalf("IP limit: %v", err)
	}
	if err := st.CreateRegistrationChallenge(ctx, "email-limit", "0@example.com", "CODE", "new-ip", now); !errors.Is(err, store.ErrBindingRate) {
		t.Fatalf("email limit: %v", err)
	}
	if err := st.CreateRegistrationChallenge(ctx, "race", "race@example.com", "CODE", "race", now); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, err := st.RegisterUser(ctx, "race", "race@example.com", "CODE", fmt.Sprintf("race%d", i), "hash", fmt.Sprint(i), now)
			results <- err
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
		t.Fatalf("concurrent successes=%d", successes)
	}
	for i := 0; i < 5; i++ {
		_, _ = st.RegisterUser(ctx, "missing", "x@example.com", "CODE", "name", "hash", "verify-ip", now)
	}
	if _, err := st.RegisterUser(ctx, "missing", "x@example.com", "CODE", "name", "hash", "verify-ip", now); !errors.Is(err, store.ErrBindingRate) {
		t.Fatalf("verify IP limit: %v", err)
	}
}
