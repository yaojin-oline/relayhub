package sqlite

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
		_, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO users(id,username,password_hash,role,created_at) VALUES(?,?,?,?,?)`,
			1, "admin", "!", "owner", NowISO())
		if err != nil {
			return fmt.Errorf("初始化 owner: %w", err)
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
	res, err := s.executor().ExecContext(ctx, `INSERT INTO users(username,password_hash,role,created_at) VALUES(?,?,?,?)`,
		username, passwordHash, role, NowISO())
	if err != nil {
		return 0, fmt.Errorf("创建用户: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, fmt.Errorf("读取用户 ID: %w", err)
	}
	return id, nil
}

func (s *Store) GetUserByUsername(ctx context.Context, username string) (*model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return scanUser(s.executor().QueryRowContext(ctx, `SELECT id,username,password_hash,role,created_at FROM users WHERE username=?`, username))
}

func (s *Store) GetUser(ctx context.Context, id int64) (*model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return scanUser(s.executor().QueryRowContext(ctx, `SELECT id,username,password_hash,role,created_at FROM users WHERE id=?`, id))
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
