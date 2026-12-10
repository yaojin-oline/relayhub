package postgres

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"relayhub/internal/model"
)

// ensureOwner runs on every Open, including databases upgraded before this run.
// The write transaction makes the empty check and seed atomic across openers.
func (s *Store) ensureOwner(ctx context.Context) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return fmt.Errorf("初始化 owner: %w", err)
	}
	defer tx.Rollback()
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&count); err != nil {
		return fmt.Errorf("初始化 owner: %w", err)
	}
	if count == 0 {
		_, err := tx.ExecContext(ctx, `INSERT INTO users(id,username,password_hash,role,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
			1, "admin", "!", "owner", NowISO())
		if err != nil {
			return fmt.Errorf("初始化 owner: %w", err)
		}
		// An explicit seed ID does not advance a PostgreSQL identity sequence.
		if _, err := tx.ExecContext(ctx, `SELECT setval(pg_get_serial_sequence('users','id'), (SELECT MAX(id) FROM users))`); err != nil {
			return fmt.Errorf("初始化 owner 序列: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("初始化 owner: %w", err)
	}
	return nil
}

func (s *Store) CreateUser(ctx context.Context, username, passwordHash, role string) (int64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	if role != "owner" && role != "member" {
		return 0, fmt.Errorf("创建用户: 无效角色 %q", role)
	}
	var id int64
	err := s.executor().QueryRowContext(ctx, `INSERT INTO users(username,password_hash,role,created_at) VALUES($1,$2,$3,$4) RETURNING id`,
		username, passwordHash, role, NowISO()).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("创建用户: %w", err)
	}
	return id, nil
}

func (s *Store) GetUserByUsername(ctx context.Context, username string) (*model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return scanUser(s.executor().QueryRowContext(ctx, `SELECT id,username,password_hash,role,created_at FROM users WHERE username=$1`, username))
}

func (s *Store) GetUser(ctx context.Context, id int64) (*model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return scanUser(s.executor().QueryRowContext(ctx, `SELECT id,username,password_hash,role,created_at FROM users WHERE id=$1`, id))
}

func (s *Store) CountUsers(ctx context.Context) (int, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	var count int
	if err := s.executor().QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&count); err != nil {
		return 0, fmt.Errorf("统计用户: %w", err)
	}
	return count, nil
}

func scanUser(row rowScanner) (*model.User, error) {
	var user model.User
	err := row.Scan(&user.ID, &user.Username, &user.PasswordHash, &user.Role, &user.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取用户: %w", err)
	}
	return &user, nil
}
