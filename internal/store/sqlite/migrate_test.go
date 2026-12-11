package sqlite

import (
	"context"
	"database/sql"
	"io/fs"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"relayhub/internal/store/migrate"
)

func schemaRows(t *testing.T, db *sql.DB) [][4]string {
	t.Helper()
	rows, err := db.QueryContext(context.Background(), `SELECT type,name,tbl_name,COALESCE(sql,'') FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' AND tbl_name NOT IN ('users','auth_sessions','user_settings','user_notify_binding','notify_challenge','notify_attempt_limit','notify_event','notify_delivery','notify_qq_reply','registration_challenge','user_registration_email','password_reset_challenge') AND NOT (type='index' AND (sql LIKE '%user_id%' OR sql LIKE '%owner_id%')) ORDER BY type,name`)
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
		// Notification table changes are covered by TestNotificationUsersMigration.
		// Ignore the intentional ownership columns and scoped indexes when comparing legacy schema.
		r[3] = strings.ReplaceAll(r[3], ", owner_id INTEGER NOT NULL DEFAULT 1", "")
		r[3] = strings.ReplaceAll(r[3], ", user_id INTEGER NOT NULL DEFAULT 1", "")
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
	if cipher != "v1:unchanged" || count != 1 || version != 11 {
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

func TestUsageHistoryMigrationFollowsSiteOwner(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "version5.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, name := range []string{"0001_baseline.sql", "0002_legacy_columns.sql", "0003_users.sql", "0004_auth_sessions.sql", "0005_user_settings_sites.sql"} {
		script, err := migrate.Files.ReadFile("sqlite/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, string(script)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.ExecContext(ctx, `CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT);
		INSERT INTO schema_migrations(version) VALUES(1),(2),(3),(4),(5);
		INSERT INTO sites(id,owner_id,base_url,account,created_at,updated_at) VALUES(17,2,'https://example.com','member','then','then');
		INSERT INTO snapshots(site_id,ts) VALUES(17,'then');
		INSERT INTO usage_records(site_id,ext_id,ts,day,cost) VALUES(17,'legacy',123,'2026-12-09',5);
		INSERT INTO daily_stats(site_id,day,cost,requests) VALUES(17,'2026-12-09',5,1);
		INSERT INTO models(site_id,model_name,updated_at) VALUES(17,'member-model','then');
		INSERT INTO log_cursors(site_id,watermark_ts) VALUES(17,123);
		INSERT INTO sync_runs(site_id,kind,status,started_at) VALUES(17,'sync','success','then'),(NULL,'all','success','then')`); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	st, err := Open(ctx, Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	for _, table := range []string{"snapshots", "usage_records", "daily_stats", "models", "log_cursors", "sync_runs"} {
		var userID int64
		if err := st.db.QueryRowContext(ctx, `SELECT user_id FROM `+table+` WHERE site_id=17`).Scan(&userID); err != nil || userID != 2 {
			t.Fatalf("%s migrated user=%d err=%v", table, userID, err)
		}
	}
	if daily, err := st.DailyTotals(ctx, 1, "2026-12-01", "2026-12-31"); err != nil || len(daily) != 0 {
		t.Fatalf("owner inherited member usage: %+v err=%v", daily, err)
	}
	if daily, err := st.DailyTotals(ctx, 2, "2026-12-01", "2026-12-31"); err != nil || len(daily) != 1 || daily[0].Cost != 5 {
		t.Fatalf("member lost migrated usage: %+v err=%v", daily, err)
	}
	if runs, err := st.ListSyncRuns(ctx, 1, 10); err != nil || len(runs) != 1 || runs[0].SiteID != nil {
		t.Fatalf("global legacy run=%+v err=%v", runs, err)
	}
	if cursor, err := st.GetLogCursor(ctx, 2, 17); err != nil || cursor.WatermarkTS != 123 {
		t.Fatalf("migrated cursor=%+v err=%v", cursor, err)
	}
}

func TestNotificationUsersMigration(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "version6.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	names, err := fs.Glob(migrate.Files, "sqlite/*.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range names {
		if name >= "sqlite/0007_" {
			continue
		}
		script, err := migrate.Files.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, string(script)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.ExecContext(ctx, `CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,applied_at TEXT);
 INSERT INTO schema_migrations(version) VALUES(1),(2),(3),(4),(5),(6);
 INSERT INTO user_notify_binding(user_id,channel,address,verify_code,verified_at,created_at) VALUES(2,'qq','member-open','hash',123,120);
 INSERT INTO notify_challenge(id,user_id,channel,address,code_hash,expires_at,created_at) VALUES('challenge',2,'qq','','hash',9999999999,120);
 INSERT INTO notify_event(id,user_id,day,level,category,payload,status,created_at,quota_day) VALUES(17,2,'2026-12-10','warning','spike','{}','queued',120,'2026-12-10');
 INSERT INTO notify_delivery(id,event_id,channel,address,binding_at,attempts,next_attempt,reply_id,reply_seq) VALUES(19,17,'qq','member-open',123,2,456,'reply',3);
 INSERT INTO notify_qq_reply(address,group_id,msg_id,expires_at,seq) VALUES('member-open','','reply',9999999999,3),('legacy-open','','legacy-reply',9999999999,1);
 INSERT INTO notify_attempt_limit(actor,window,attempts) VALUES('verify:actor',123,4);`); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	st, err := Open(ctx, Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"user_notify_binding", "notify_challenge", "notify_event", "notify_delivery", "notify_qq_reply", "notify_attempt_limit"} {
		rows, err := st.db.QueryContext(ctx, `PRAGMA table_info(`+table+`)`)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for rows.Next() {
			var cid, notnull, pk int
			var name, kind string
			var def sql.NullString
			if err := rows.Scan(&cid, &name, &kind, &notnull, &def, &pk); err != nil {
				t.Fatal(err)
			}
			if name == "user_id" {
				found = true
				if kind != "INTEGER" || notnull != 1 || !def.Valid || def.String != "1" {
					t.Fatalf("%s user_id type=%s notnull=%d default=%v", table, kind, notnull, def)
				}
			}
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		rows.Close()
		if !found {
			t.Fatalf("%s lacks user_id", table)
		}
	}
	deliveries, err := st.DueNotifications(ctx, time.Unix(999, 0))
	if err != nil || len(deliveries) != 1 || deliveries[0].ID != 19 || deliveries[0].Notification.ID != 17 || deliveries[0].UserID != 2 || deliveries[0].Attempts != 2 || deliveries[0].ReplyID != "reply" || deliveries[0].ReplySeq != 3 {
		t.Fatalf("migrated deliveries=%+v err=%v", deliveries, err)
	}
	if bound, err := st.DeliveryStillBound(ctx, 2, deliveries[0]); err != nil || !bound {
		t.Fatalf("migrated binding=%v err=%v", bound, err)
	}
	for _, tc := range []struct {
		table, filter string
		uid           int64
	}{{"notify_qq_reply", "address='member-open'", 2}, {"notify_qq_reply", "address='legacy-open'", 1}, {"notify_attempt_limit", "actor='verify:actor'", 1}, {"notify_challenge", "id='challenge'", 2}} {
		var uid int64
		if err := st.db.QueryRowContext(ctx, `SELECT user_id FROM `+tc.table+` WHERE `+tc.filter).Scan(&uid); err != nil || uid != tc.uid {
			t.Fatalf("%s user=%d err=%v", tc.table, uid, err)
		}
	}
	var seq, attempts int
	if err := st.db.QueryRowContext(ctx, `SELECT seq FROM notify_qq_reply WHERE user_id=2 AND address='member-open'`).Scan(&seq); err != nil || seq != 3 {
		t.Fatalf("reply seq=%d err=%v", seq, err)
	}
	if err := st.db.QueryRowContext(ctx, `SELECT attempts FROM notify_attempt_limit WHERE user_id=1 AND actor='verify:actor'`).Scan(&attempts); err != nil || attempts != 4 {
		t.Fatalf("attempts=%d err=%v", attempts, err)
	}
	rows, err := st.db.QueryContext(ctx, `PRAGMA foreign_key_check`)
	if err != nil {
		t.Fatal(err)
	}
	if rows.Next() {
		t.Fatal("migration broke foreign key")
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	rows.Close()
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(ctx, Options{Path: path})
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close(ctx)
	deliveries, err = reopened.DueNotifications(ctx, time.Unix(999, 0))
	if err != nil || len(deliveries) != 1 || deliveries[0].UserID != 2 {
		t.Fatalf("reopened deliveries=%+v err=%v", deliveries, err)
	}
}
