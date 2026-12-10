// Package postgres implements store.Store using database/sql and pgx stdlib.
package postgres

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
	"relayhub/internal/store"
	"relayhub/internal/store/schema"
)

type Store struct {
	db              *sql.DB
	tx              *sql.Tx
	rawConn         *sql.Conn
	queryTimeout    time.Duration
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
	return context.WithTimeout(ctx, s.timeout())
}

// transactionLock preserves SQLite's serialized read/check/write semantics for
// transactional batches across processes. Readers and independent single writes
// remain concurrent. Scope the lock to the current database and schema.
const transactionLock = `SELECT pg_advisory_xact_lock(hashtextextended(current_database() || ':' || current_schema(), 0))`

func Open(ctx context.Context, options Options) (*Store, error) {
	if strings.TrimSpace(options.DSN) == "" {
		return nil, errors.New("postgres DSN is required")
	}
	s := &Store{queryTimeout: options.QueryTimeout}
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	db, err := sql.Open("pgx", options.DSN)
	if err != nil {
		return nil, err
	}
	s.db = db
	ready := false
	defer func() {
		if !ready {
			_ = db.Close()
			if s.passwordTempDir != "" {
				_ = os.RemoveAll(s.passwordTempDir)
			}
		}
	}()
	db.SetMaxOpenConns(16)
	db.SetMaxIdleConns(4)
	db.SetConnMaxLifetime(30 * time.Minute)
	if err := db.PingContext(ctx); err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	tx, err := s.beginTx(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, schema.Postgres); err != nil {
		return nil, fmt.Errorf("initialize postgres schema: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	if err := s.ensureOwner(ctx); err != nil {
		return nil, err
	}
	// Path only locates the initial password file, alongside the SQLite database
	// path supplied by the CLI. Callers without a data path get a temporary file.
	var passwordDir string
	if options.Path == "" || options.Path == ":memory:" {
		passwordDir, err = os.MkdirTemp("", "relayhub-pg-auth-*")
		s.passwordTempDir = passwordDir
	} else {
		passwordDir = filepath.Dir(options.Path)
		err = os.MkdirAll(passwordDir, 0o755)
	}
	if err != nil {
		return nil, err
	}
	if err := s.initializeOwnerPassword(ctx, passwordDir); err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	ready = true
	return s, nil
}

func (s *Store) Close(ctx context.Context) error {
	if s.tx != nil {
		return errors.New("cannot close a transaction-scoped store")
	}
	if s.passwordTempDir != "" {
		defer os.RemoveAll(s.passwordTempDir)
	}
	return s.db.Close()
}

func init() {
	store.Register("postgres", func(ctx context.Context, options store.Options) (store.Store, error) { return Open(ctx, options) })
}

var _ store.Store = (*Store)(nil)
