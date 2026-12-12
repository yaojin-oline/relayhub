package sqlite

import "context"

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"relayhub/internal/model"
)

func TestGetLogCursorRejectsCorruptSlices(t *testing.T) {
	st := testStore(t)
	site := testSite(t, st, "cursor")
	if err := st.SaveLogCursor(context.Background(), 1, &model.LogCursor{SiteID: site.ID, WatermarkTS: 123}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.db.ExecContext(context.Background(), `UPDATE log_cursors SET pending_slices_json='[{broken' WHERE site_id=?`, site.ID); err != nil {
		t.Fatal(err)
	}
	_, err := st.GetLogCursor(context.Background(), 1, site.ID)
	var syntaxErr *json.SyntaxError
	if !errors.As(err, &syntaxErr) || !strings.Contains(err.Error(), "日志游标") {
		t.Fatalf("corrupt cursor accepted: %v", err)
	}
}

func testStore(t *testing.T) *Store {
	t.Helper()
	st, err := Open(context.Background(), Options{Path: filepath.Join(t.TempDir(), "test.db")})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close(context.Background()) })
	return st
}

func TestModelSquareIntervalDefaultsForStoredSettings(t *testing.T) {
	st := testStore(t)
	for _, tc := range []struct {
		raw  string
		want int
	}{
		{`{"sync_interval_minutes":17}`, 5},
		{`{"model_square_interval_minutes":0}`, 5},
		{`{"model_square_interval_minutes":-1}`, 5},
		{`{"model_square_interval_minutes":1441}`, 1440},
		{`{"model_square_interval_minutes":9}`, 9},
	} {
		if _, err := st.db.ExecContext(context.Background(), `INSERT INTO user_settings(user_id,json) VALUES(1,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json`, tc.raw); err != nil {
			t.Fatal(err)
		}
		settings, err := st.GetSettings(context.Background(), 1)
		if err != nil || settings.ModelSquareIntervalMinutes != tc.want {
			t.Fatalf("raw=%s interval=%d err=%v", tc.raw, settings.ModelSquareIntervalMinutes, err)
		}
	}
}

func testSite(t *testing.T, st *Store, account string) *model.Site {
	t.Helper()
	site := &model.Site{BaseURL: "https://example.com", Account: account, CurrencyRate: 1, QuotaPerUnit: 500000, Status: "active"}
	if _, err := st.CreateSite(context.Background(), 1, site); err != nil {
		t.Fatal(err)
	}
	return site
}

func TestOpenEscapesDatabasePath(t *testing.T) {
	filename := "db ?mode=ro#中转站.sqlite"
	if runtime.GOOS == "windows" {
		filename = "db #中转站.sqlite" // '?' is not a valid Windows filename.
	}
	path := filepath.Join(t.TempDir(), filename)
	st, err := Open(context.Background(), Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	if err := st.SetKV(context.Background(), "test", "persisted"); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(context.Background()); err != nil {
		t.Fatal(err)
	}
	st, err = Open(context.Background(), Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(context.Background())
	if got, _ := st.GetKV(context.Background(), "test"); got != "persisted" {
		t.Fatalf("wrong database reopened: %q", got)
	}
}

func TestDeleteSiteRollsBackAllChanges(t *testing.T) {
	st := testStore(t)
	site := testSite(t, st, "alice")
	if _, err := st.StartSyncRun(context.Background(), 1, "sync", &site.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.db.ExecContext(context.Background(), `CREATE TRIGGER refuse_delete BEFORE DELETE ON sites BEGIN SELECT RAISE(ABORT, 'blocked'); END`); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteSite(context.Background(), 1, site.ID); err == nil {
		t.Fatal("expected deletion to fail")
	}
	runs, err := st.ListSyncRuns(context.Background(), 1, 10)
	if err != nil || len(runs) != 1 {
		t.Fatalf("partial deletion: %+v %v", runs, err)
	}
	if _, err := st.db.ExecContext(context.Background(), `DROP TRIGGER refuse_delete`); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteSite(context.Background(), 1, site.ID); err != nil {
		t.Fatal(err)
	}
	runs, err = st.ListSyncRuns(context.Background(), 1, 10)
	if err != nil || len(runs) != 0 {
		t.Fatalf("sync runs not deleted: %+v %v", runs, err)
	}
}

func TestUsageAggregationUsesSiteDayIndex(t *testing.T) {
	st := testStore(t)
	rows, err := st.db.QueryContext(context.Background(), `EXPLAIN QUERY PLAN SELECT SUM(cost) FROM usage_records WHERE user_id=? AND site_id=? AND day=?`, 1, 1, "2026-12-09")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var plan string
	for rows.Next() {
		var id, parent, unused int
		var detail string
		if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
			t.Fatal(err)
		}
		plan += detail
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(plan, "idx_usage_site_day_user") {
		t.Fatalf("aggregation lacks compound index: %s", plan)
	}
}

func TestDomainOfHandlesIPv6AndPorts(t *testing.T) {
	for raw, want := range map[string]string{"https://[::1]:8787/base": "::1", "https://EXAMPLE.com:8443/base": "example.com", "example.com:8787": "example.com"} {
		if got := DomainOf(raw); got != want {
			t.Errorf("DomainOf(%q)=%q, want %q", raw, got, want)
		}
	}
}

func TestScopedQueriesUseIndexes(t *testing.T) {
	st := testStore(t)
	for _, tc := range []struct {
		name, query, index string
		ordered            bool
	}{
		{"logs", `SELECT id FROM usage_records WHERE user_id=1 ORDER BY ts DESC,id DESC LIMIT 50`, "idx_usage_user_order", true},
		{"site_logs", `SELECT id FROM usage_records WHERE user_id=1 AND site_id=1 ORDER BY ts DESC,id DESC LIMIT 50`, "idx_usage_user_site_order", true},
		{"fingerprint", `SELECT 1 FROM usage_records WHERE user_id=1 AND site_id=1 AND request_id<>'' AND request_id='req' AND ts=1 AND model='gpt' AND quota=1 AND prompt_tokens=1 AND completion_tokens=1`, "idx_usage_user_fingerprint", false},
		{"notification_dedupe", `SELECT count(*) FROM notify_event WHERE user_id=1 AND level='warning' AND category='quota' AND site_id=1 AND created_at>1`, "idx_notify_user_dedupe", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rows, err := st.reader().QueryContext(context.Background(), "EXPLAIN QUERY PLAN "+tc.query)
			if err != nil {
				t.Fatal(err)
			}
			defer rows.Close()
			var plan string
			for rows.Next() {
				var id, parent, unused int
				var detail string
				if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
					t.Fatal(err)
				}
				plan += detail
			}
			if err := rows.Err(); err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(plan, tc.index) || (tc.ordered && strings.Contains(plan, "TEMP B-TREE")) {
				t.Fatalf("inefficient query plan: %s", plan)
			}
		})
	}
}

func TestProfileThresholdStoredFallbackMatchesDefault(t *testing.T) {
	st := testStore(t)
	for _, raw := range []string{`{}`, `{"profile_threshold":0}`, `{"profile_threshold":-1}`} {
		if err := st.SetKV(context.Background(), "app_settings", raw); err != nil {
			t.Fatal(err)
		}
		settings, err := st.GetSettings(context.Background(), 1)
		if err != nil || settings.ProfileThreshold != model.DefaultSettings().ProfileThreshold {
			t.Fatalf("inconsistent stored default for %s: %+v %v", raw, settings, err)
		}
	}
}
