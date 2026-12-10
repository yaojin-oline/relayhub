package sqlite

import (
	"context"
	"database/sql"
	"errors"
)

func (s *Store) CreateAuthSession(ctx context.Context, id string, userID int64, createdAt, expiresAt, userAgent, ip string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `INSERT INTO auth_sessions(id,user_id,created_at,expires_at,user_agent,ip) VALUES(?,?,?,?,?,?)`, id, userID, createdAt, expiresAt, userAgent, ip)
	return err
}

// Missing and expired sessions both return zero, matching missing user lookups.
func (s *Store) GetAuthSession(ctx context.Context, id string) (int64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	var userID int64
	err := s.executor().QueryRowContext(ctx, `SELECT user_id FROM auth_sessions WHERE id=? AND julianday(expires_at)>julianday('now')`, id).Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	return userID, err
}

func (s *Store) DeleteAuthSession(ctx context.Context, id string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `DELETE FROM auth_sessions WHERE id=?`, id)
	return err
}

func (s *Store) PruneAuthSessions(ctx context.Context, before string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `DELETE FROM auth_sessions WHERE julianday(expires_at)<julianday(?)`, before)
	return err
}
