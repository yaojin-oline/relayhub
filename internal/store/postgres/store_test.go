package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"relayhub/internal/model"
	"relayhub/internal/secure"
	"relayhub/internal/store"
	"relayhub/internal/store/storetest"
)

// Each test owns an isolated schema; the configured database is never cleared.
func testOptions(t *testing.T) Options {
	t.Helper()
	dsn := os.Getenv("RELAYHUB_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set RELAYHUB_TEST_POSTGRES_DSN to run PostgreSQL integration tests")
	}
	cfg, err := pgx.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	db := stdlib.OpenDB(*cfg)
	t.Cleanup(func() { _ = db.Close() })
	var suffix [12]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		t.Fatal(err)
	}
	name := "relayhub_test_" + hex.EncodeToString(suffix[:])
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := db.ExecContext(ctx, "CREATE SCHEMA "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if _, err := db.ExecContext(ctx, "DROP SCHEMA "+name+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	cfg.RuntimeParams["search_path"] = name
	registered := stdlib.RegisterConnConfig(cfg)
	t.Cleanup(func() { stdlib.UnregisterConnConfig(registered) })
	return Options{Driver: "postgres", DSN: registered, Path: filepath.Join(t.TempDir(), "relayhub.db")}
}

func testStore(t *testing.T) *Store {
	t.Helper()
	st, err := store.Open(context.Background(), testOptions(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close(context.Background()) })
	return st.(*Store)
}

func TestStoreContract(t *testing.T) {
	if os.Getenv("RELAYHUB_TEST_POSTGRES_DSN") == "" {
		t.Skip("set RELAYHUB_TEST_POSTGRES_DSN to run PostgreSQL integration tests")
	}
	storetest.Run(t, func(t *testing.T) store.Store { return testStore(t) })
}

func TestOpenRequiresDSN(t *testing.T) {
	if _, err := store.Open(context.Background(), Options{Driver: "postgres"}); err == nil {
		t.Fatal("missing DSN accepted")
	}
}

func TestOpenSchemaAndPasswordReopen(t *testing.T) {
	ctx := context.Background()
	opts := testOptions(t)
	st, err := Open(ctx, opts)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close(ctx) })
	owner, err := st.GetUser(ctx, 1)
	if err != nil || owner == nil {
		t.Fatalf("owner=%+v err=%v", owner, err)
	}
	passwordPath := filepath.Join(filepath.Dir(opts.Path), "initial_password.txt")
	password, err := os.ReadFile(passwordPath)
	if err != nil || !secure.CheckPassword(owner.PasswordHash, string(password)) {
		t.Fatal("invalid initial password", err)
	}
	var timestampColumns int
	err = st.db.QueryRowContext(ctx, `SELECT count(*) FROM information_schema.columns
		WHERE table_schema=current_schema() AND data_type LIKE 'timestamp%'`).Scan(&timestampColumns)
	if err != nil || timestampColumns != 0 {
		t.Fatalf("timestamp columns=%d err=%v", timestampColumns, err)
	}
	if err := st.SetKV(ctx, "persisted", "yes"); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(ctx); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(passwordPath); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(ctx, opts)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close(ctx)
	got, err := reopened.GetUser(ctx, 1)
	if err != nil || got == nil || *got != *owner {
		t.Fatalf("owner changed=%+v err=%v", got, err)
	}
	if value, ok := reopened.GetKV(ctx, "persisted"); !ok || value != "yes" {
		t.Fatal("data lost on reopen")
	}
	if _, err := os.Stat(passwordPath); !os.IsNotExist(err) {
		t.Fatal("password file recreated", err)
	}
	uid, err := reopened.CreateUser(ctx, "after-reopen", "hash", "member")
	if err != nil || uid <= 1 {
		t.Fatalf("identity sequence=%d err=%v", uid, err)
	}
}

func TestConcurrentOpen(t *testing.T) {
	opts := testOptions(t)
	const workers = 4
	results := make(chan *Store, workers)
	errs := make(chan error, workers)
	var wg sync.WaitGroup
	for range workers {
		wg.Go(func() {
			st, err := Open(context.Background(), opts)
			if err != nil {
				errs <- err
				return
			}
			results <- st
		})
	}
	wg.Wait()
	close(results)
	close(errs)
	for err := range errs {
		t.Error(err)
	}
	for st := range results {
		if n, err := st.CountUsers(context.Background()); err != nil || n != 1 {
			t.Errorf("owners=%d err=%v", n, err)
		}
		_ = st.Close(context.Background())
	}
}

func TestOperationCancellationAndTimeout(t *testing.T) {
	st := testStore(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := st.ListSites(ctx, 1); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancellation lost: %v", err)
	}
	st.db.SetMaxOpenConns(1)
	conn, err := st.db.Conn(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	st.queryTimeout = 20 * time.Millisecond
	_, err = st.ListSites(context.Background(), 1)
	_ = conn.Close()
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("timeout lost: %v", err)
	}
	defaultCtx, done := (&Store{}).operationContext(context.Background())
	defer done()
	deadline, ok := defaultCtx.Deadline()
	if !ok || time.Until(deadline) > 10*time.Second || time.Until(deadline) < 9*time.Second {
		t.Fatal("default timeout is not 10s")
	}
	if _, err := Open(ctx, testOptions(t)); !errors.Is(err, context.Canceled) {
		t.Fatalf("open ignores cancellation: %v", err)
	}
}

func TestNotificationDeliveryFailureRollsBackEvent(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	if _, err := st.db.ExecContext(ctx, `INSERT INTO user_notify_binding(user_id,channel,address,verified_at,created_at)
		VALUES(1,'email','a@example.com',1,1);
		ALTER TABLE notify_delivery ADD CONSTRAINT refuse_delivery CHECK (false)`); err != nil {
		t.Fatal(err)
	}
	// Keep the same failure/rollback assertion as SQLite's trigger test.
	cfg := model.DefaultSettings()
	cfg.SMTPEnabled = true
	cfg.NotifyDailyLimit = 100
	n := model.Notification{Event: model.ProfileEvent{Day: "2026-12-10", Level: "warning", Category: "quota"}}
	if _, err := st.ReserveNotification(ctx, 1, n, cfg, time.Now()); err == nil {
		t.Fatal("expected delivery failure")
	}
	var count int
	if err := st.db.QueryRowContext(ctx, `SELECT count(*) FROM notify_event`).Scan(&count); err != nil || count != 0 {
		t.Fatalf("partial event=%d err=%v", count, err)
	}
	if _, err := st.db.ExecContext(ctx, `ALTER TABLE notify_delivery DROP CONSTRAINT refuse_delivery`); err != nil {
		t.Fatal(err)
	}
}

func TestLongQueryInterrupted(t *testing.T) {
	st := testStore(t)
	st.queryTimeout = 20 * time.Millisecond
	ctx, cancel := st.operationContext(context.Background())
	defer cancel()
	started := time.Now()
	_, err := st.db.ExecContext(ctx, `SELECT pg_sleep(30)`)
	if ctx.Err() != context.DeadlineExceeded || err == nil || time.Since(started) > time.Second {
		t.Fatalf("long query not interrupted: %v, context=%v, elapsed=%v", err, ctx.Err(), time.Since(started))
	}
	if _, err := st.ListSites(context.Background(), 1); err != nil {
		t.Fatal(err)
	}
}
