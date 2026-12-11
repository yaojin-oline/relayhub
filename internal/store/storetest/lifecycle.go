package storetest

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

func testUsersAndAuthSessions(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	owner, err := st.GetUser(ctx, 1)
	if err != nil || owner == nil || owner.Username != "admin" || owner.Role != "owner" || owner.PasswordHash == "!" {
		t.Fatalf("owner=%+v err=%v", owner, err)
	}
	uid, err := st.CreateUser(ctx, "member", "hash", "member")
	if err != nil || uid <= 1 {
		t.Fatalf("new user=%d err=%v", uid, err)
	}
	u, err := st.GetUserByUsername(ctx, "member")
	if err != nil || u == nil || u.ID != uid || u.PasswordHash != "hash" {
		t.Fatalf("user=%+v err=%v", u, err)
	}
	if count, err := st.CountUsers(ctx); err != nil || count != 2 {
		t.Fatalf("users=%d err=%v", count, err)
	}
	if _, err := st.CreateUser(ctx, "member", "hash", "member"); err == nil {
		t.Fatal("duplicate user accepted")
	}
	if _, err := st.CreateUser(ctx, "invalid", "hash", "admin"); err == nil {
		t.Fatal("invalid role accepted")
	}
	if u, err := st.GetUserByUsername(ctx, "' OR 1=1 --"); err != nil || u != nil {
		t.Fatalf("unexpected user=%+v err=%v", u, err)
	}
	if u, err := st.GetUser(ctx, -1); err != nil || u != nil {
		t.Fatalf("missing user=%+v err=%v", u, err)
	}
	now := time.Now().UTC()
	for _, tc := range []struct {
		id     string
		expiry time.Time
	}{{"live", now.Add(time.Hour)}, {"expired", now.Add(-time.Hour)}} {
		// Include a non-UTC offset to catch lexicographic expiry comparisons.
		expires := tc.expiry.In(time.FixedZone("offset", -12*3600)).Format(time.RFC3339)
		if err := st.CreateAuthSession(ctx, tc.id, uid, now.Format(time.RFC3339), expires, "browser", "127.0.0.1"); err != nil {
			t.Fatal(err)
		}
	}
	if got, err := st.GetAuthSession(ctx, "live"); err != nil || got != uid {
		t.Fatalf("live=%d err=%v", got, err)
	}
	for _, id := range []string{"missing", "expired"} {
		if got, err := st.GetAuthSession(ctx, id); err != nil || got != 0 {
			t.Fatalf("inactive=%d err=%v", got, err)
		}
	}
	if err := st.PruneAuthSessions(ctx, now.Format(time.RFC3339)); err != nil {
		t.Fatal(err)
	}
	rollback := errors.New("rollback")
	err = st.WithTx(ctx, func(tx store.Store) error {
		if err := tx.CreateAuthSession(ctx, "rollback", uid, store.NowISO(), now.Add(time.Hour).Format(time.RFC3339), "", ""); err != nil {
			return err
		}
		if _, err := tx.CreateUser(ctx, "rollback", "hash", "member"); err != nil {
			return err
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
	if got, err := st.GetAuthSession(ctx, "rollback"); err != nil || got != 0 {
		t.Fatalf("rollback=%d err=%v", got, err)
	}
	if u, err := st.GetUserByUsername(ctx, "rollback"); err != nil || u != nil {
		t.Fatalf("rollback user=%+v err=%v", u, err)
	}
	if err := st.DeleteAuthSession(ctx, "live"); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetAuthSession(ctx, "live"); err != nil || got != 0 {
		t.Fatalf("deleted=%d err=%v", got, err)
	}
	if err := st.CreateAuthSession(ctx, "disable", uid, store.NowISO(), now.Add(time.Hour).Format(time.RFC3339), "", ""); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateUser(ctx, uid, "renamed", "member", false); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetAuthSession(ctx, "disable"); err != nil || got != 0 {
		t.Fatalf("disabled user's session=%d err=%v", got, err)
	}
	u, err = st.GetUser(ctx, uid)
	if err != nil || u == nil || u.Username != "renamed" || u.Enabled {
		t.Fatalf("updated user=%+v err=%v", u, err)
	}
	if err := st.UpdateUser(ctx, uid, "member", "member", true); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateAuthSession(ctx, "password", uid, store.NowISO(), now.Add(time.Hour).Format(time.RFC3339), "", ""); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateUserPassword(ctx, uid, "new-hash"); err != nil {
		t.Fatal(err)
	}
	if got, err := st.GetAuthSession(ctx, "password"); err != nil || got != 0 {
		t.Fatalf("password change left session=%d err=%v", got, err)
	}
	site := &model.Site{BaseURL: "https://example.com", Account: "user-delete", Status: "active"}
	if _, err := st.CreateSite(ctx, uid, site); err != nil {
		t.Fatal(err)
	}
	if _, err := st.StartSyncRun(ctx, uid, "sync", &site.ID); err != nil {
		t.Fatal(err)
	}
	settings, err := st.GetSettings(ctx, uid)
	if err != nil {
		t.Fatal(err)
	}
	settings.SyncConcurrency = 7
	if err := st.SaveSettings(ctx, uid, settings); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteUser(ctx, uid); err != nil {
		t.Fatal(err)
	}
	if user, err := st.GetUser(ctx, uid); err != nil || user != nil {
		t.Fatalf("deleted user=%+v err=%v", user, err)
	}
	if sites, err := st.ListSites(ctx, uid); err != nil || len(sites) != 0 {
		t.Fatalf("deleted user's sites=%+v err=%v", sites, err)
	}
	if runs, err := st.ListSyncRuns(ctx, uid, 10); err != nil || len(runs) != 0 {
		t.Fatalf("deleted user's sync runs=%+v err=%v", runs, err)
	}
	if _, err := st.GetUser(ctx, uid); err != nil {
		t.Fatal(err)
	}
	if count, err := st.CountUsers(ctx); err != nil || count != 1 {
		t.Fatalf("users after delete=%d err=%v", count, err)
	}
	if err := st.DeleteUser(ctx, uid); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("delete missing user err=%v", err)
	}
	ctx, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := st.ListSites(ctx, 1); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancellation=%v", err)
	}
}

func testSiteLifecycleAndCredentials(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	site := testSite(t, st, "lifecycle")
	site.PasswordEnc = []byte("v1:password")
	site.SessionEnc = []byte("v1:session")
	site.AccessToken = []byte("v1:legacy-token")
	site.Name, site.UseProxy = "updated", true
	if err := st.UpdateSite(ctx, 1, site); err != nil {
		t.Fatal(err)
	}
	got, err := st.GetSite(ctx, 1, site.ID)
	if err != nil || got.Name != site.Name || !got.UseProxy || !bytes.Equal(got.PasswordEnc, site.PasswordEnc) || !bytes.Equal(got.AccessToken, site.AccessToken) {
		t.Fatalf("update=%+v err=%v", got, err)
	}
	if err := st.UpdateSitePassword(ctx, 1, site.ID, []byte("v1:new-password")); err != nil {
		t.Fatal(err)
	}
	if err := st.SaveSession(ctx, 1, site.ID, []byte("v1:new-session"), "Token"); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateSitePublicMeta(ctx, 1, site.ID, "public", "avatar", 123); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateSiteAdapter(ctx, 1, site.ID, "newapi"); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateSiteAfterLogin(ctx, 1, site.ID, "sub2api", "login", "", 0); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateSiteSyncState(ctx, 1, site.ID, "active", "", true, true, "2026-12-10"); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateSiteLastError(ctx, 1, site.ID, "last error"); err != nil {
		t.Fatal(err)
	}
	got, err = st.GetSite(ctx, 1, site.ID)
	if err != nil || got.Name != "login" || got.Avatar != "avatar" || got.QuotaPerUnit != 123 || got.Adapter != "sub2api" || got.LastError != "last error" || !got.CheckinEnabled || !got.CheckedInToday || got.LastLoginAt == "" || got.LastSyncAt == "" || string(got.PasswordEnc) != "v1:new-password" || string(got.SessionEnc) != "v1:new-session" || len(got.AccessToken) != 0 {
		t.Fatalf("site=%+v err=%v", got, err)
	}
	if err := st.SaveSession(ctx, 1, site.ID, nil, ""); err != nil {
		t.Fatal(err)
	}
	got, err = st.GetSite(ctx, 1, site.ID)
	if err != nil || len(got.SessionEnc) != 0 {
		t.Fatalf("empty session=%+v err=%v", got, err)
	}
	if err := st.ReplaceModels(ctx, 1, site.ID, []model.ModelPrice{{ModelName: "z"}, {ModelName: "Alpha"}}); err != nil {
		t.Fatal(err)
	}
	models, err := st.ListModels(ctx, 1)
	if err != nil || len(models) != 2 || models[0].ModelName != "Alpha" {
		t.Fatalf("model order=%+v err=%v", models, err)
	}
	if _, err := st.StartSyncRun(ctx, 1, "sync", &site.ID); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteSite(ctx, 1, site.ID); err != nil {
		t.Fatal(err)
	}
	counts, err := st.DebugCounts(ctx)
	if err != nil || counts["sites"] != 0 || counts["models"] != 0 || counts["sync_runs"] != 0 {
		t.Fatalf("delete counts=%v err=%v", counts, err)
	}
}

func testNestedSavepointRecovery(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	err := st.WithTx(ctx, func(tx store.Store) error {
		if _, err := tx.CreateUser(ctx, "unique", "hash", "member"); err != nil {
			return err
		}
		// A PostgreSQL SQL error aborts the transaction until the savepoint is
		// rolled back. The outer transaction must still accept and commit writes.
		if err := tx.WithTx(ctx, func(inner store.Store) error {
			if err := inner.SetKV(ctx, "discard", "value"); err != nil {
				return err
			}
			_, err := inner.CreateUser(ctx, "unique", "hash", "member")
			return err
		}); err == nil {
			return errors.New("duplicate user accepted")
		}
		if _, ok := tx.GetKV(ctx, "discard"); ok {
			return errors.New("savepoint leaked write")
		}
		if err := tx.Close(ctx); err == nil {
			return errors.New("closed transaction store")
		}
		return tx.SetKV(ctx, "survived", "yes")
	})
	if err != nil {
		t.Fatal(err)
	}
	if got, ok := st.GetKV(ctx, "survived"); !ok || got != "yes" {
		t.Fatal("outer transaction did not commit")
	}
}

func testConcurrentUsageSameSite(t *testing.T, open Opener) {
	st := open(t)
	site := testSite(t, st, "concurrent")
	ctx := context.Background()
	const workers = 8
	start := make(chan struct{})
	errs := make(chan error, workers)
	var wg sync.WaitGroup
	for i := range workers {
		wg.Go(func() {
			<-start
			records := []model.UsageRecord{{ExtID: fmt.Sprint(i), RequestID: "same-request", Model: "GPT-test", TS: 100, Day: "2026-12-10", Cost: 2}}
			_, err := st.InsertUsage(ctx, 1, site.ID, records)
			errs <- err
		})
	}
	close(start)
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Error(err)
		}
	}
	if cost, err := st.SumCost(ctx, 1, "2026-12-10", "2026-12-10"); err != nil || cost != 2 {
		t.Fatalf("deduplicated cost=%v err=%v", cost, err)
	}
	logs, total, err := st.Logs(ctx, 1, model.LogFilter{SiteID: site.ID, Model: "gpt", From: "2026-12-10", To: "2026-12-10", Page: 1, Size: 1})
	if err != nil || total != 1 || len(logs) != 1 {
		t.Fatalf("combined log filters=%+v total=%d err=%v", logs, total, err)
	}
}

func testConcurrentNotificationQuota(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	now := time.Now()
	bindNotifyUser(t, st, 1, "email", "quota@example.com", "", now)
	cfg := model.DefaultSettings()
	cfg.SMTPEnabled, cfg.NotifyDailyLimit = true, 1
	start := make(chan struct{})
	errs := make(chan error, 8)
	var wg sync.WaitGroup
	for i := range 8 {
		wg.Go(func() {
			<-start
			n := model.Notification{Event: model.ProfileEvent{Day: "2026-12-10", Level: "warning", Category: fmt.Sprint(i)}}
			_, err := st.ReserveNotification(ctx, 1, n, cfg, now)
			errs <- err
		})
	}
	close(start)
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Error(err)
		}
	}
	if due, err := st.DueNotifications(ctx, now); err != nil || len(due) != 1 {
		t.Fatalf("quota oversubscribed: deliveries=%+v err=%v", due, err)
	}
}
