package storetest

import (
	"context"
	"fmt"
	"reflect"
	"testing"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

func scopedTestSites(t *testing.T, st store.Store) map[int64]*model.Site {
	t.Helper()
	otherID, err := st.CreateUser(context.Background(), "history-member", "!", "member")
	if err != nil {
		t.Fatal(err)
	}
	sites := map[int64]*model.Site{1: testSite(t, st, "history-owner"), otherID: {BaseURL: "https://example.com", Account: "history-member", Status: "active"}}
	if _, err := st.CreateSite(context.Background(), otherID, sites[otherID]); err != nil {
		t.Fatal(err)
	}
	return sites
}

func testUsageScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	sites := scopedTestSites(t, st)
	for userID, site := range sites {
		records := []model.UsageRecord{
			{ExtID: "shared-id", RequestID: "shared-request", TS: 100, Day: "2026-12-10", Model: fmt.Sprintf("model-%d", userID), Cost: float64(userID), PromptTokens: 10, CompletionTokens: 20},
			{ExtID: "older-id", TS: 200, Day: fmt.Sprintf("2026-12-%02d", 7+userID), Model: fmt.Sprintf("model-%d", userID), Cost: float64(userID * 2), PromptTokens: 10, CompletionTokens: 20},
		}
		if n, err := st.InsertUsage(ctx, userID, site.ID, records); err != nil || n != 2 {
			t.Fatalf("user %d insert=%d err=%v", userID, n, err)
		}
		if n, err := st.InsertUsage(ctx, userID, site.ID, records); err != nil || n != 0 {
			t.Fatalf("user %d duplicate insert=%d err=%v", userID, n, err)
		}
	}
	for userID, site := range sites {
		t.Run(fmt.Sprint(userID), func(t *testing.T) {
			modelName := fmt.Sprintf("model-%d", userID)
			wantCost := float64(userID * 3)
			daily, err := st.DailyTotals(ctx, userID, "2026-12-10", "2026-12-10")
			wantDaily := []model.DailyTotal{{Day: "2026-12-10", Cost: float64(userID), Requests: 1, PromptTokens: 10, CompletionTokens: 20}}
			if err != nil || !reflect.DeepEqual(daily, wantDaily) {
				t.Fatalf("daily=%+v err=%v", daily, err)
			}
			all, err := st.AllDailyTotals(ctx, userID)
			if err != nil || len(all) != 2 || all[0].Cost+all[1].Cost != wantCost {
				t.Fatalf("all daily=%+v err=%v", all, err)
			}
			bySite, err := st.DailyBySite(ctx, userID, "2026-12-01", "2026-12-31")
			if err != nil || len(bySite) != 2 || bySite[0].SiteID != site.ID || bySite[1].SiteID != site.ID || bySite[0].Cost+bySite[1].Cost != wantCost {
				t.Fatalf("daily by site=%+v err=%v", bySite, err)
			}
			if cost, err := st.SumCost(ctx, userID, "2026-12-01", "2026-12-31"); err != nil || cost != wantCost {
				t.Fatalf("sum=%v err=%v", cost, err)
			}
			if day, err := st.FirstUsageDay(ctx, userID); err != nil || day != fmt.Sprintf("2026-12-%02d", 7+userID) {
				t.Fatalf("first day=%q err=%v", day, err)
			}
			models, err := st.TopModels(ctx, userID, "2026-12-01", "2026-12-31", 10)
			if err != nil || len(models) != 1 || models[0].Model != modelName || models[0].Cost != wantCost || models[0].Requests != 2 || models[0].Tokens != 60 {
				t.Fatalf("top models=%+v err=%v", models, err)
			}
			topSites, err := st.TopSites(ctx, userID, "2026-12-01", "2026-12-31", 10)
			if err != nil || len(topSites) != 1 || topSites[0].SiteID != site.ID || topSites[0].Cost != wantCost || topSites[0].Requests != 2 {
				t.Fatalf("top sites=%+v err=%v", topSites, err)
			}
			logs, total, err := st.Logs(ctx, userID, model.LogFilter{})
			if err != nil || total != 2 || len(logs) != 2 || logs[0].SiteID != site.ID || logs[1].SiteID != site.ID {
				t.Fatalf("logs=%+v total=%d err=%v", logs, total, err)
			}
			for otherID, otherSite := range sites {
				if otherID == userID {
					continue
				}
				if logs, total, err := st.Logs(ctx, userID, model.LogFilter{SiteID: otherSite.ID}); err != nil || total != 0 || len(logs) != 0 {
					t.Fatalf("foreign site filter: logs=%+v total=%d err=%v", logs, total, err)
				}
			}
			if models, err := st.DistinctLogModels(ctx, userID); err != nil || !reflect.DeepEqual(models, []string{modelName}) {
				t.Fatalf("distinct models=%v err=%v", models, err)
			}
			perf, err := st.ModelPerfStats(ctx, userID, 0)
			if err != nil || len(perf) != 1 || perf[0].SiteID != site.ID || perf[0].Model != modelName || perf[0].Requests30d != 2 {
				t.Fatalf("perf=%+v err=%v", perf, err)
			}
			hourly, err := st.ModelUsageHourlyStats(ctx, userID, 0)
			if err != nil || len(hourly) != 1 || hourly[0].SiteID != site.ID || hourly[0].Model != modelName || hourly[0].Requests != 2 {
				t.Fatalf("hourly=%+v err=%v", hourly, err)
			}
		})
	}
	if daily, err := st.DailyTotals(ctx, 99, "2026-12-01", "2026-12-31"); err != nil || len(daily) != 0 {
		t.Fatalf("empty user daily=%+v err=%v", daily, err)
	}
}

func testHistoryAndModelsScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	sites := scopedTestSites(t, st)
	runIDs := map[int64]int64{}
	for userID, site := range sites {
		for _, balance := range []float64{1, 2} {
			if err := st.InsertSnapshot(ctx, userID, &model.Snapshot{SiteID: site.ID, TS: "2026-12-10T00:00:00Z", Balance: balance}); err != nil {
				t.Fatal(err)
			}
		}
		runID, err := st.StartSyncRun(ctx, userID, "sync", &site.ID)
		if err != nil {
			t.Fatal(err)
		}
		runIDs[userID] = runID
		if err := st.FinishSyncRun(ctx, userID, runID, "success", "own run"); err != nil {
			t.Fatal(err)
		}
		if _, err := st.StartSyncRun(ctx, userID, "all", nil); err != nil {
			t.Fatal(err)
		}
		if err := st.UpdateLastLogTS(ctx, userID, site.ID, 100); err != nil {
			t.Fatal(err)
		}
		if err := st.SaveLogCursor(ctx, userID, &model.LogCursor{SiteID: site.ID, WatermarkTS: 200, HeadTS: 300, BackfillDone: true, LastError: "own error"}); err != nil {
			t.Fatal(err)
		}
		if err := st.ReplaceModels(ctx, userID, site.ID, []model.ModelPrice{{ModelName: "shared-model"}}); err != nil {
			t.Fatal(err)
		}
	}
	for userID, site := range sites {
		snaps, err := st.LatestSnapshots(ctx, userID)
		if err != nil || len(snaps) != 1 || snaps[site.ID].Balance != 2 {
			t.Fatalf("snapshots=%+v err=%v", snaps, err)
		}
		if snap, err := st.LatestSnapshot(ctx, userID, site.ID); err != nil || snap == nil || snap.Balance != 2 {
			t.Fatalf("snapshot=%+v err=%v", snap, err)
		}
		if runs, err := st.ListSyncRuns(ctx, userID, 10); err != nil || len(runs) != 2 || runs[0].Kind != "all" || runs[1].ID != runIDs[userID] || runs[1].Status != "success" {
			t.Fatalf("runs=%+v err=%v", runs, err)
		}
		if models, err := st.ListModels(ctx, userID); err != nil || len(models) != 1 || models[0].SiteID != site.ID {
			t.Fatalf("models=%+v err=%v", models, err)
		}
		if count, err := st.CountModels(ctx, userID); err != nil || count != 1 {
			t.Fatalf("count=%d err=%v", count, err)
		}
		if has, err := st.HasSiteModels(ctx, userID, site.ID); err != nil || !has {
			t.Fatalf("has models=%v err=%v", has, err)
		}
		for otherID, otherSite := range sites {
			if otherID == userID {
				continue
			}
			if snap, err := st.LatestSnapshot(ctx, userID, otherSite.ID); err != nil || snap != nil {
				t.Fatalf("foreign snapshot=%+v err=%v", snap, err)
			}
			if has, err := st.HasSiteModels(ctx, userID, otherSite.ID); err != nil || has {
				t.Fatalf("foreign models=%v err=%v", has, err)
			}
			if cursor, err := st.GetLogCursor(ctx, userID, otherSite.ID); err != nil || cursor.WatermarkTS != 0 || cursor.LastError != "" {
				t.Fatalf("foreign cursor=%+v err=%v", cursor, err)
			}
			_ = st.FinishSyncRun(ctx, userID, runIDs[otherID], "error", "intruder")
			writes := []func(store.Store) error{
				func(s store.Store) error {
					return s.InsertSnapshot(ctx, userID, &model.Snapshot{SiteID: otherSite.ID, TS: "intruder"})
				},
				func(s store.Store) error {
					_, err := s.StartSyncRun(ctx, userID, "intruder", &otherSite.ID)
					return err
				},
				func(s store.Store) error { return s.UpdateLastLogTS(ctx, userID, otherSite.ID, 999) },
				func(s store.Store) error {
					return s.SaveLogCursor(ctx, userID, &model.LogCursor{SiteID: otherSite.ID, WatermarkTS: 999})
				},
				func(s store.Store) error { return s.ResetLogCursor(ctx, userID, otherSite.ID) },
				func(s store.Store) error {
					_, err := s.InsertUsage(ctx, userID, otherSite.ID, []model.UsageRecord{{ExtID: "intruder", Day: "2026-12-10", Cost: 999}})
					return err
				},
				func(s store.Store) error { return s.ReplaceModels(ctx, userID, otherSite.ID, nil) },
			}
			for _, write := range writes {
				if err := write(st); err == nil {
					t.Fatal("foreign-site write accepted")
				}
				if err := st.WithTx(ctx, write); err == nil {
					t.Fatal("foreign-site transaction accepted")
				}
			}
		}
	}
	for userID, site := range sites {
		cursor, err := st.GetLogCursor(ctx, userID, site.ID)
		if err != nil || cursor.WatermarkTS != 200 || cursor.HeadTS != 300 || cursor.LastError != "own error" {
			t.Fatalf("cursor changed=%+v err=%v", cursor, err)
		}
		if err := st.ResetLogCursor(ctx, userID, site.ID); err != nil {
			t.Fatal(err)
		}
		cursor, err = st.GetLogCursor(ctx, userID, site.ID)
		if err != nil || cursor.WatermarkTS != 0 || cursor.LastError != "" {
			t.Fatalf("reset cursor=%+v err=%v", cursor, err)
		}
	}
	if err := st.PruneSnapshots(ctx, 1, "9999"); err != nil {
		t.Fatal(err)
	}
	if err := st.PruneSyncRuns(ctx, 1, "9999"); err != nil {
		t.Fatal(err)
	}
	if err := st.ReplaceModels(ctx, 1, sites[1].ID, nil); err != nil {
		t.Fatal(err)
	}
	for userID, site := range sites {
		wantCount := 1
		if userID == 1 {
			wantCount = 0
		}
		if snaps, err := st.LatestSnapshots(ctx, userID); err != nil || len(snaps) != wantCount {
			t.Fatalf("pruned snapshots=%+v err=%v", snaps, err)
		}
		runs, err := st.ListSyncRuns(ctx, userID, 10)
		if err != nil || len(runs) != 2*wantCount {
			t.Fatalf("pruned runs=%+v err=%v", runs, err)
		}
		if userID != 1 && (runs[1].Status != "success" || runs[1].Message != "own run") {
			t.Fatalf("foreign finish changed run=%+v", runs[1])
		}
		if models, err := st.ListModels(ctx, userID); err != nil || len(models) != wantCount || (wantCount > 0 && models[0].SiteID != site.ID) {
			t.Fatalf("replaced models=%+v err=%v", models, err)
		}
	}
}
