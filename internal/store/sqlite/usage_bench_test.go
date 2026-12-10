package sqlite

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"testing"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

// Simulates a small incremental sync after importing history for many sites.
func BenchmarkInsertUsageIncremental(b *testing.B) {
	st, err := Open(context.Background(), Options{Path: filepath.Join(b.TempDir(), "bench.db")})
	if err != nil {
		b.Fatal(err)
	}
	defer st.Close(context.Background())
	var target int64
	for siteNum := 0; siteNum < 30; siteNum++ {
		site := &model.Site{BaseURL: "https://example.com", Account: fmt.Sprint(siteNum), CurrencyRate: 1, Status: "active"}
		if _, err := st.CreateSite(context.Background(), 1, site); err != nil {
			b.Fatal(err)
		}
		target = site.ID
		records := make([]model.UsageRecord, 1000)
		for i := range records {
			records[i] = model.UsageRecord{ExtID: fmt.Sprint(i), TS: int64(i), Day: fmt.Sprintf("2026-11-%02d", i%30+1), Cost: 1, RawJSON: "{}"}
		}
		if _, err := st.InsertUsage(context.Background(), 1, site.ID, records); err != nil {
			b.Fatal(err)
		}
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		records := []model.UsageRecord{{ExtID: fmt.Sprintf("new-%d", i), TS: 10000 + int64(i), Day: "2026-11-01", Cost: 1, RawJSON: "{}"}}
		if _, err := st.InsertUsage(context.Background(), 1, target, records); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkUsageDayAggregation(b *testing.B) {
	st, err := Open(context.Background(), Options{Path: filepath.Join(b.TempDir(), "bench.db")})
	if err != nil {
		b.Fatal(err)
	}
	defer st.Close(context.Background())
	var target int64
	for siteNum := 0; siteNum < 30; siteNum++ {
		site := &model.Site{BaseURL: "https://example.com", Account: fmt.Sprint(siteNum), CurrencyRate: 1, Status: "active"}
		if _, err := st.CreateSite(context.Background(), 1, site); err != nil {
			b.Fatal(err)
		}
		target = site.ID
		records := make([]model.UsageRecord, 1000)
		for i := range records {
			records[i] = model.UsageRecord{ExtID: fmt.Sprint(i), TS: int64(i), Day: fmt.Sprintf("2026-11-%02d", i%30+1), Cost: 1, RawJSON: "{}"}
		}
		if _, err := st.InsertUsage(context.Background(), 1, site.ID, records); err != nil {
			b.Fatal(err)
		}
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var total float64
		if err := st.db.QueryRowContext(context.Background(), `SELECT COALESCE(SUM(cost),0) FROM usage_records WHERE user_id=? AND site_id=? AND day=?`, 1, target, "2026-11-01").Scan(&total); err != nil {
			b.Fatal(err)
		}
		if total != 34 {
			b.Fatalf("unexpected total: %v", total)
		}
	}
}

// Measures sync-sized batches including request-ID deduplication and daily stats.
func BenchmarkInsertUsageBatch(b *testing.B) {
	for _, size := range []int{100, 1000} {
		b.Run(fmt.Sprint(size), func(b *testing.B) {
			ctx := context.Background()
			st, err := Open(ctx, Options{Path: filepath.Join(b.TempDir(), "bench.db")})
			if err != nil {
				b.Fatal(err)
			}
			defer st.Close(ctx)
			site := &model.Site{BaseURL: "https://example.com", Account: "batch", CurrencyRate: 1, Status: "active"}
			if _, err := st.CreateSite(ctx, 1, site); err != nil {
				b.Fatal(err)
			}
			records := make([]model.UsageRecord, size)
			for i := range records {
				records[i] = model.UsageRecord{ExtID: fmt.Sprint(i), RequestID: fmt.Sprint(i), TS: int64(i), Day: "2026-11-01", Cost: 1, RawJSON: "{}"}
			}
			b.ReportAllocs()
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				// A savepoint rollback keeps the data set identical between iterations.
				err := st.WithTx(ctx, func(tx store.Store) error {
					n, err := tx.InsertUsage(ctx, 1, site.ID, records)
					if err != nil {
						b.Fatal(err)
					}
					if n != size {
						b.Fatalf("inserted %d, want %d", n, size)
					}
					return errBenchmarkRollback
				})
				if !errors.Is(err, errBenchmarkRollback) {
					b.Fatal(err)
				}
			}
		})
	}
}

var errBenchmarkRollback = errors.New("benchmark rollback")
