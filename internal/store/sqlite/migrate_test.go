package sqlite

import (
	"context"
	"database/sql"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"relayhub/internal/store/migrate"
)

func schemaRows(t *testing.T, db *sql.DB) [][4]string {
	t.Helper()
	rows, err := db.QueryContext(context.Background(), `SELECT type,name,tbl_name,COALESCE(sql,'') FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' AND tbl_name NOT IN ('users','auth_sessions','user_settings') AND name <> 'idx_sites_owner' ORDER BY type,name`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out [][4]string
	for rows.Next() {
		var r [4]string
		if err := rows.Scan(&r[0], &r[1], &r[2], &r[3]); err != nil {
			t.Fatal(err)
		}
		// Ignore the intentional owner column when comparing legacy schema.
		r[3] = strings.ReplaceAll(r[3], ", owner_id INTEGER NOT NULL DEFAULT 1", "")
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestLegacyMigrationPreservesSchemaAndData(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	baseline, err := migrate.Files.ReadFile("sqlite/0001_baseline.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, string(baseline)); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO sites(id,base_url,account,password_enc,created_at,updated_at) VALUES(17,'https://example.com','legacy','v1:unchanged','then','then'); INSERT INTO usage_records(site_id,ext_id,ts,day) VALUES(17,'legacy',123,'2026-12-09')`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO settings(key,value) VALUES('app_settings','{"sync_concurrency":7}'),('legacy_kv','unchanged')`); err != nil {
		t.Fatal(err)
	}
	before := schemaRows(t, db)
	db.Close()
	st, err := Open(context.Background(), Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(context.Background())
	if owner, err := st.GetUser(ctx, 1); err != nil || owner == nil || owner.Role != "owner" {
		t.Fatalf("legacy database missing owner: %+v err=%v", owner, err)
	}
	if got := schemaRows(t, st.db); !reflect.DeepEqual(before, got) {
		t.Fatal("legacy schema changed")
	}
	var cipher string
	var count, version int
	if err := st.db.QueryRowContext(ctx, `SELECT password_enc FROM sites WHERE id=17`).Scan(&cipher); err != nil {
		t.Fatal(err)
	}
	if err := st.db.QueryRowContext(ctx, `SELECT count(*) FROM usage_records WHERE site_id=17`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if err := st.db.QueryRowContext(ctx, `SELECT max(version) FROM schema_migrations`).Scan(&version); err != nil {
		t.Fatal(err)
	}
	if cipher != "v1:unchanged" || count != 1 || version != 5 {
		t.Fatalf("data changed: count=%d version=%d", count, version)
	}
	if site, err := st.GetSite(ctx, 1, 17); err != nil || site == nil || site.Account != "legacy" {
		t.Fatalf("legacy site not assigned to owner: %+v err=%v", site, err)
	}
	if _, err := st.GetSite(ctx, 2, 17); err == nil {
		t.Fatal("legacy site visible to another user")
	}
	settings, err := st.GetSettings(ctx, 1)
	if err != nil || settings.SyncConcurrency != 7 {
		t.Fatalf("legacy settings not migrated: %+v err=%v", settings, err)
	}
	if raw, ok := st.GetKV(ctx, "app_settings"); !ok || raw != `{"sync_concurrency":7}` {
		t.Fatal("legacy settings table changed")
	}
	if raw, ok := st.GetKV(ctx, "legacy_kv"); !ok || raw != "unchanged" {
		t.Fatal("legacy KV changed")
	}
	settings.SyncConcurrency = 9
	if err := st.SaveSettings(ctx, 1, settings); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(ctx, Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close(ctx)
	settings, err = reopened.GetSettings(ctx, 1)
	if err != nil || settings.SyncConcurrency != 9 {
		t.Fatalf("reopen imported stale legacy settings: %+v err=%v", settings, err)
	}
}

func TestMigrationRollback(t *testing.T) {
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "rollback.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	sentinel := context.Canceled
	err = migrate.Apply(context.Background(), db, func(context.Context, *sql.Tx, int) error { return sentinel })
	if err == nil {
		t.Fatal("expected migration failure")
	}
	var count int
	if err := db.QueryRowContext(context.Background(), `SELECT count(*) FROM sqlite_master WHERE name IN ('sites','schema_migrations')`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatal("failed migration left partial schema")
	}
}
