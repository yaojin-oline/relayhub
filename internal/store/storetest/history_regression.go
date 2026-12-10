package storetest

import (
	"context"
	"fmt"
	"math"
	"relayhub/internal/model"
	"relayhub/internal/store"
	"sync"
	"testing"
)

func testLatestSnapshotsAndStableLogPagination(t *testing.T, open Opener) {
	st := open(t)
	site := testSite(t, st, "one")
	other := testSite(t, st, "two")
	for _, snap := range []model.Snapshot{
		{SiteID: site.ID, TS: "2026-12-09T00:00:00Z", Balance: 1},
		{SiteID: other.ID, TS: "2026-12-09T00:00:00Z", Balance: 99},
		{SiteID: site.ID, TS: "2026-12-09T00:00:00Z", Balance: 2},
	} {
		if err := st.InsertSnapshot(context.Background(), 1, &snap); err != nil {
			t.Fatal(err)
		}
	}
	latest, err := st.LatestSnapshot(context.Background(), 1, site.ID)
	if err != nil || latest == nil || latest.Balance != 2 {
		t.Fatalf("bad latest snapshot: %+v %v", latest, err)
	}
	all, err := st.LatestSnapshots(context.Background(), 1)
	if err != nil || len(all) != 2 || all[site.ID].ID != latest.ID {
		t.Fatalf("snapshot queries disagree: %+v %v", all, err)
	}
	missing, err := st.LatestSnapshot(context.Background(), 1, 999)
	if err != nil || missing != nil {
		t.Fatalf("missing site snapshot: %+v %v", missing, err)
	}
	records := []model.UsageRecord{}
	for i := range 4 {
		records = append(records, model.UsageRecord{ExtID: fmt.Sprint(i), TS: 100, Day: "2026-12-09", Cost: 1, RawJSON: "{}"})
	}
	if _, err := st.InsertUsage(context.Background(), 1, site.ID, records); err != nil {
		t.Fatal(err)
	}
	var ids []int64
	for p := 1; p <= 2; p++ {
		logs, total, err := st.Logs(context.Background(), 1, model.LogFilter{Page: p, Size: 2})
		if err != nil || total != 4 || len(logs) != 2 {
			t.Fatalf("bad logs: %+v %d %v", logs, total, err)
		}
		for _, log := range logs {
			ids = append(ids, log.ID)
		}
	}
	for i, id := range ids {
		if id != int64(4-i) {
			t.Fatalf("unstable page ordering: %v", ids)
		}
	}
	logs, total, err := st.Logs(context.Background(), 1, model.LogFilter{Page: math.MaxInt, Size: 2})
	if err != nil || total != 4 || len(logs) != 0 {
		t.Fatalf("huge page wrapped offset: %+v %d %v", logs, total, err)
	}
}

func testConcurrentUsageInserts(t *testing.T, open Opener) {
	st := open(t)
	const workers = 4
	sites := make([]*model.Site, workers)
	for i := range sites {
		sites[i] = testSite(t, st, fmt.Sprint(i))
	}
	start := make(chan struct{})
	errors := make(chan error, workers)
	var wg sync.WaitGroup
	for _, site := range sites {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			for i := range 20 {
				record := model.UsageRecord{ExtID: fmt.Sprint(i), RequestID: fmt.Sprint(i), Day: "2026-12-09", Cost: 1, RawJSON: "{}"}
				if _, err := st.InsertUsage(context.Background(), 1, site.ID, []model.UsageRecord{record}); err != nil {
					errors <- err
					return
				}
			}
		}()
	}
	close(start)
	wg.Wait()
	close(errors)
	for err := range errors {
		t.Errorf("concurrent insert failed: %v", err)
	}
	cost, err := st.SumCost(context.Background(), 1, "2026-12-09", "2026-12-09")
	if err != nil || cost != workers*20 {
		t.Fatalf("incomplete concurrent inserts: cost=%v err=%v", cost, err)
	}
}

func testUsageBatchDeduplication(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	site := testSite(t, st, "batch")
	seed := model.UsageRecord{ExtID: "seed", RequestID: "existing", TS: 1, Day: "2026-12-09", Cost: 2}
	if n, err := st.InsertUsage(ctx, 1, site.ID, []model.UsageRecord{seed}); err != nil || n != 1 {
		t.Fatalf("seed=%d %v", n, err)
	}
	records := make([]model.UsageRecord, 4001)
	for i := range records {
		records[i] = model.UsageRecord{ExtID: fmt.Sprint(i), RequestID: fmt.Sprint(i), TS: int64(i), Day: "2026-12-10", Cost: 1}
	}
	duplicate := seed
	duplicate.ExtID = "different-external-id"
	duplicate.Day = "2026-12-10"
	records = append(records, records[0], duplicate)
	duplicate = records[0]
	duplicate.ExtID = "same-fingerprint"
	records = append(records, duplicate)
	// Multiple COPY/INSERT calls in the same transaction must reuse staging safely.
	if err := st.WithTx(ctx, func(tx store.Store) error {
		n, err := tx.InsertUsage(ctx, 1, site.ID, records)
		if err != nil || n != 4001 {
			return fmt.Errorf("batch=%d: %w", n, err)
		}
		n, err = tx.InsertUsage(ctx, 1, site.ID, records)
		if err != nil || n != 0 {
			return fmt.Errorf("replay=%d: %w", n, err)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	cost, err := st.SumCost(ctx, 1, "2026-12-09", "2026-12-10")
	if err != nil || cost != 4003 {
		t.Fatalf("cost=%v err=%v", cost, err)
	}
}
