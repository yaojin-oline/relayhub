package storetest

import (
	"context"
	"errors"
	"testing"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

func testWithTxRollbackAndNestedMethods(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	site := testSite(t, st, "atomic")
	failure := errors.New("second step failed")
	err := st.WithTx(ctx, func(tx store.Store) error {
		if err := tx.UpdateSiteAfterLogin(ctx, 1, site.ID, "newapi", "new name", "", 1); err != nil {
			return err
		}
		if err := tx.InsertSnapshot(ctx, 1, &model.Snapshot{SiteID: site.ID, TS: store.NowISO()}); err != nil {
			return err
		}
		return failure
	})
	if !errors.Is(err, failure) {
		t.Fatal(err)
	}
	got, err := st.GetSite(ctx, 1, site.ID)
	if err != nil {
		t.Fatal(err)
	}
	snap, err := st.LatestSnapshot(ctx, 1, site.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != "" || got.LastLoginAt != "" || snap != nil {
		t.Fatal("partial login persisted")
	}
	records := []model.UsageRecord{{ExtID: "atomic", Day: "2026-12-09", Cost: 2}}
	err = st.WithTx(ctx, func(tx store.Store) error {
		if _, err := tx.InsertUsage(ctx, 1, site.ID, records); err != nil {
			return err
		}
		if err := tx.SaveLogCursor(ctx, 1, &model.LogCursor{SiteID: site.ID, WatermarkTS: 123}); err != nil {
			return err
		}
		if _, err := tx.StartSyncRun(ctx, 1, "sync", &site.ID); err != nil {
			return err
		}
		return failure
	})
	if !errors.Is(err, failure) {
		t.Fatal(err)
	}
	counts, err := st.DebugCounts(ctx)
	if err != nil {
		t.Fatal(err)
	}
	total, err := st.SumCost(ctx, 1, "2026-12-09", "2026-12-09")
	if err != nil {
		t.Fatal(err)
	}
	cursor, err := st.GetLogCursor(ctx, 1, site.ID)
	if err != nil {
		t.Fatal(err)
	}
	if counts["usage_records"] != 0 || counts["sync_runs"] != 0 || total != 0 || cursor.WatermarkTS != 0 {
		t.Fatal("partial batch persisted")
	}
	if err := st.WithTx(ctx, func(tx store.Store) error {
		if _, err := tx.InsertUsage(ctx, 1, site.ID, records); err != nil {
			return err
		}
		return tx.WithTx(ctx, func(inner store.Store) error { return inner.SetKV(ctx, "nested", "committed") })
	}); err != nil {
		t.Fatal(err)
	}
	if got, ok := st.GetKV(ctx, "nested"); !ok || got != "committed" {
		t.Fatal("nested transaction lost")
	}
}

func testWithTxPanicRollback(t *testing.T, open Opener) {
	st := open(t)
	ctx := context.Background()
	func() {
		defer func() {
			if recover() == nil {
				t.Error("panic swallowed")
			}
		}()
		_ = st.WithTx(ctx, func(tx store.Store) error {
			if err := tx.SetKV(ctx, "panic", "dirty"); err != nil {
				t.Fatal(err)
			}
			panic("boom")
		})
	}()
	if _, ok := st.GetKV(ctx, "panic"); ok {
		t.Fatal("panic committed")
	}
}
