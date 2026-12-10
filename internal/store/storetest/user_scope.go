package storetest

import (
	"context"
	"database/sql"
	"errors"
	"reflect"
	"testing"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

func testSitesScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	otherID, err := st.CreateUser(ctx, "other", "!", "member")
	if err != nil {
		t.Fatal(err)
	}
	ownerSite := testSite(t, st, "owner")
	otherSite := &model.Site{BaseURL: "https://example.com", Account: "other", Status: "error"}
	if _, err := st.CreateSite(ctx, otherID, otherSite); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		userID int64
		site   *model.Site
		other  *model.Site
	}{{1, ownerSite, otherSite}, {otherID, otherSite, ownerSite}} {
		sites, err := st.ListSites(ctx, tc.userID)
		if err != nil || len(sites) != 1 || sites[0].ID != tc.site.ID {
			t.Fatalf("user %d list=%+v err=%v", tc.userID, sites, err)
		}
		if site, err := st.GetSite(ctx, tc.userID, tc.other.ID); !errors.Is(err, sql.ErrNoRows) || site != nil {
			t.Fatalf("cross-user read: site=%+v err=%v", site, err)
		}
		backup, err := st.BackupSites(ctx, tc.userID)
		if err != nil || len(backup) != 1 || backup[0]["id"] != tc.site.ID {
			t.Fatalf("user %d backup=%+v err=%v", tc.userID, backup, err)
		}
		counts, err := st.SiteCountByStatus(ctx, tc.userID)
		if err != nil || len(counts) != 1 || counts[tc.site.Status] != 1 {
			t.Fatalf("user %d counts=%+v err=%v", tc.userID, counts, err)
		}
	}

	baseline, err := st.GetSite(ctx, 1, ownerSite.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.StartSyncRun(ctx, 1, "sync", &ownerSite.ID); err != nil {
		t.Fatal(err)
	}
	id := ownerSite.ID
	mutated := *baseline
	mutated.Name = "intruder"
	updates := []struct {
		name string
		run  func() error
	}{
		{"site", func() error { return st.UpdateSite(ctx, otherID, &mutated) }},
		{"public meta", func() error { return st.UpdateSitePublicMeta(ctx, otherID, id, "intruder", "avatar", 1) }},
		{"adapter", func() error { return st.UpdateSiteAdapter(ctx, otherID, id, "intruder") }},
		{"password", func() error { return st.UpdateSitePassword(ctx, otherID, id, []byte("intruder")) }},
		{"session", func() error { return st.SaveSession(ctx, otherID, id, []byte("intruder"), "Token") }},
		{"login", func() error { return st.UpdateSiteAfterLogin(ctx, otherID, id, "intruder", "intruder", "avatar", 1) }},
		{"sync", func() error {
			return st.UpdateSiteSyncState(ctx, otherID, id, "error", "intruder", true, true, "today")
		}},
		{"last error", func() error { return st.UpdateSiteLastError(ctx, otherID, id, "intruder") }},
		{"transaction", func() error {
			return st.WithTx(ctx, func(tx store.Store) error { return tx.UpdateSiteLastError(ctx, otherID, id, "intruder") })
		}},
		{"delete", func() error { return st.DeleteSite(ctx, otherID, id) }},
	}
	for _, update := range updates {
		t.Run(update.name, func(t *testing.T) {
			// An unauthorized write may return an error or affect zero rows.
			_ = update.run()
			got, err := st.GetSite(ctx, 1, id)
			if err != nil || !reflect.DeepEqual(got, baseline) {
				t.Fatalf("cross-user write changed site: got=%+v err=%v", got, err)
			}
		})
	}
	runs, err := st.ListSyncRuns(ctx, 1, 10)
	if err != nil || len(runs) != 1 {
		t.Fatalf("cross-user delete changed sync runs: %+v err=%v", runs, err)
	}
}

func testSettingsScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	owner := model.DefaultSettings()
	owner.SyncConcurrency = 7
	if err := st.SaveSettings(ctx, 1, owner); err != nil {
		t.Fatal(err)
	}
	other, err := st.GetSettings(ctx, 2)
	if err != nil || other.SyncConcurrency != model.DefaultSettings().SyncConcurrency {
		t.Fatalf("new user inherited settings: %+v err=%v", other, err)
	}
	other.SyncConcurrency = 9
	if err := st.SaveSettings(ctx, 2, other); err != nil {
		t.Fatal(err)
	}
	for userID, want := range map[int64]int{1: 7, 2: 9} {
		got, err := st.GetSettings(ctx, userID)
		if err != nil || got.SyncConcurrency != want {
			t.Fatalf("user %d settings concurrency=%d err=%v", userID, got.SyncConcurrency, err)
		}
	}
}
