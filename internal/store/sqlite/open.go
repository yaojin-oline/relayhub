package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"log"
	_ "modernc.org/sqlite"
	"net/url"
	"os"
	"path/filepath"
	"relayhub/internal/store"
	"relayhub/internal/store/migrate"
	"strings"
	"time"
)

type Store struct {
	db              *sql.DB
	readDB          *sql.DB
	tx              *sql.Tx
	queryTimeout    time.Duration
	maintenance     *maintenance
	passwordTempDir string
}

type Options = store.Options

func (s *Store) timeout() time.Duration {
	if s.queryTimeout > 0 {
		return s.queryTimeout
	}
	return 10 * time.Second
}
func (s *Store) operationContext(ctx context.Context) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithTimeout(ctx, s.timeout())
	state := s.maintenance
	if state == nil {
		return ctx, cancel
	}
	state.gate.RLock()
	state.lastActivity.Store(time.Now().UnixNano())
	return ctx, func() { cancel(); state.lastActivity.Store(time.Now().UnixNano()); state.gate.RUnlock() }
}

func Open(ctx context.Context, options Options) (*Store, error) {
	ctx, cancel := context.WithTimeout(ctx, (&Store{queryTimeout: options.QueryTimeout}).timeout())
	defer cancel()
	path := options.Path
	dsn := path
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, err
		}
		absPath, err := filepath.Abs(path)
		if err != nil {
			return nil, err
		}
		// OmitHost also keeps Windows drive letters in the path (file:C:/...),
		// rather than interpreting the drive as a URI authority.
		uri := url.URL{Scheme: "file", Path: filepath.ToSlash(absPath), OmitHost: true}
		dsn = uri.String()
	}
	// All explicit transactions in this store write. Acquiring the write lock
	// at BEGIN avoids deferred read-to-write upgrades failing with SQLITE_BUSY;
	// WAL readers can continue while another writer waits for busy_timeout.
	dsn +=
		"?_pragma=busy_timeout(30000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)&_txlock=immediate"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	ready := false
	defer func() {
		if !ready {
			_ = db.Close()
		}
	}()
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	db.SetConnMaxLifetime(time.Hour)
	if path == ":memory:" {
		// Each :memory: connection owns a separate database; retain one connection.
		db.SetMaxOpenConns(1)
		db.SetConnMaxLifetime(0)
	}
	if err := db.PingContext(ctx); err != nil {
		return nil, err
	}
	if err := migrate.Apply(ctx, db, func(ctx context.Context, tx *sql.Tx, version int) error {
		if version == 5 {
			var exists int
			if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM sqlite_master WHERE type='table' AND name='settings'`).Scan(&exists); err != nil {
				return err
			}
			if exists > 0 {
				_, err := tx.ExecContext(ctx, `INSERT INTO user_settings(user_id,json) SELECT 1,value FROM settings WHERE key='app_settings'`)
				return err
			}
			return nil
		}
		if version != 2 {
			return nil
		}
		if err := ensureColumn(ctx, tx, "sites", "use_proxy", "INTEGER NOT NULL DEFAULT 0"); err != nil {
			return err
		}
		for _, col := range []struct{ name, decl string }{{"verify_code", "TEXT NOT NULL DEFAULT ''"}, {"group_id", "TEXT NOT NULL DEFAULT ''"}} {
			if err := ensureColumn(ctx, tx, "user_notify_binding", col.name, col.decl); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		return nil, err
	}
	s := &Store{db: db, queryTimeout: options.QueryTimeout}
	if err := s.ensureOwner(ctx); err != nil {
		return nil, err
	}
	passwordDir := filepath.Dir(path)
	if path == ":memory:" {
		passwordDir, err = os.MkdirTemp("", "relayhub-auth-*")
		if err != nil {
			return nil, err
		}
		s.passwordTempDir = passwordDir
		defer func() {
			if !ready {
				_ = os.RemoveAll(passwordDir)
			}
		}()
	}
	if err := s.initializeOwnerPassword(ctx, passwordDir); err != nil {
		return nil, err
	}
	// External readers can temporarily prevent truncation; retry in maintenance.
	if err := s.checkpoint(ctx); err != nil {
		log.Printf("[store] startup WAL checkpoint: %v", err)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if path != ":memory:" {
		readDB, err := sql.Open("sqlite", dsn+"&_pragma=query_only(1)")
		if err != nil {
			return nil, err
		}
		s.readDB = readDB
		defer func() {
			if !ready {
				_ = readDB.Close()
			}
		}()
		// WAL permits readers to proceed while the single writer commits.
		readDB.SetMaxOpenConns(4)
		readDB.SetMaxIdleConns(4)
		readDB.SetConnMaxLifetime(time.Hour)
		if err := readDB.PingContext(ctx); err != nil {
			return nil, err
		}
	}
	s.startMaintenance(ctx, options)
	ready = true
	return s, nil
}

// ensureColumn adds a column to an existing table when it is missing. SQLite
// has no "ADD COLUMN IF NOT EXISTS", so the schema is inspected first.
func ensureColumn(ctx context.Context, db *sql.Tx, table, column, decl string) error {
	rows, err := db.QueryContext(ctx, "PRAGMA table_info("+table+")")
	if err != nil {
		return err
	}
	defer rows.Close()
	found := false
	for rows.Next() {
		var cid, notnull, pk int
		var name, ctype string
		var dflt any
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return err
		}
		if strings.EqualFold(name, column) {
			found = true
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if found {
		return nil
	}
	_, err = db.ExecContext(ctx, "ALTER TABLE "+table+" ADD COLUMN "+column+" "+decl)
	return err
}

func (s *Store) Close(ctx context.Context) error {
	if s.tx != nil {
		return errors.New("cannot close a transaction-scoped store")
	}
	if s.passwordTempDir != "" {
		defer os.RemoveAll(s.passwordTempDir)
	}
	if s.maintenance == nil {
		return errors.Join(s.closeReaders(), s.db.Close())
	}
	state := s.maintenance
	state.closeOnce.Do(func() { state.cancel(); <-state.done; state.closeErr = errors.Join(s.closeReaders(), s.db.Close()) })
	return state.closeErr
}

func (s *Store) closeReaders() error {
	if s.readDB != nil {
		return s.readDB.Close()
	}
	return nil
}

func init() {
	store.Register("sqlite", func(ctx context.Context, options store.Options) (store.Store, error) { return Open(ctx, options) })
}

var _ store.Store = (*Store)(nil)
