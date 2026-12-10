package sqlite

import (
	"context"
	"errors"
	"path/filepath"
	"relayhub/internal/store"
	"testing"
	"time"
)

func TestOperationCancellationAndTimeout(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	st := testStore(t)
	if _, err := st.ListSites(ctx, 1); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancellation lost: %v", err)
	}
	// Hold the only connection so the query must wait in database/sql. This
	// verifies the configured bound without relying on SQLite lock timing.
	st.readDB.SetMaxOpenConns(1)
	conn, err := st.readDB.Conn(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	st.queryTimeout = 20 * time.Millisecond
	_, err = st.ListSites(context.Background(), 1)
	conn.Close()
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("timeout lost: %v", err)
	}
	defaultCtx, done := (&Store{}).operationContext(context.Background())
	defer done()
	deadline, ok := defaultCtx.Deadline()
	if !ok || time.Until(deadline) > 10*time.Second || time.Until(deadline) < 9*time.Second {
		t.Fatal("default timeout is not 10s")
	}
	if _, err := Open(ctx, Options{Path: filepath.Join(t.TempDir(), "cancelled.db")}); !errors.Is(err, context.Canceled) {
		t.Fatalf("open ignores cancellation: %v", err)
	}
}

func TestLongQueryInterrupted(t *testing.T) {
	st := testStore(t)
	st.queryTimeout = 20 * time.Millisecond
	ctx, cancel := st.operationContext(context.Background())
	defer cancel()
	started := time.Now()
	var sum int64
	err := st.reader().QueryRowContext(ctx, `WITH RECURSIVE numbers(x) AS (
		VALUES(0) UNION ALL SELECT x+1 FROM numbers WHERE x<1000000000
	) SELECT sum(x) FROM numbers`).Scan(&sum)
	if ctx.Err() != context.DeadlineExceeded || err == nil || time.Since(started) > time.Second {
		t.Fatalf("long query not interrupted: %v, context=%v, elapsed=%v", err, ctx.Err(), time.Since(started))
	}
	if _, err := st.ListSites(context.Background(), 1); err != nil {
		t.Fatal(err)
	}
}

func TestReadersContinueDuringWrite(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	if st.db.Stats().MaxOpenConnections != 1 || st.readDB.Stats().MaxOpenConnections != 4 {
		t.Fatal("incorrect pool bounds")
	}
	if err := st.WithTx(ctx, func(tx store.Store) error {
		if err := tx.SetKV(ctx, "pending", "value"); err != nil {
			return err
		}
		// This read uses the WAL reader pool while the writer is held.
		_, err := st.ListSites(ctx, 1)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.readDB.ExecContext(ctx, `DELETE FROM sites`); err == nil {
		t.Fatal("read pool accepted a write")
	}
}
