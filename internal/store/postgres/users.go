package postgres

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"relayhub/internal/model"
)

// ensureOwner runs on every Open, including databases upgraded before this run.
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
		if _, err := tx.ExecContext(ctx, `INSERT INTO users(id,username,password_hash,role,enabled,created_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, 1, "admin", "!", "owner", 1, NowISO()); err != nil {
			return fmt.Errorf("初始化 owner: %w", err)
		}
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
	err := s.executor().QueryRowContext(ctx, `INSERT INTO users(username,password_hash,role,enabled,created_at) VALUES($1,$2,$3,$4,$5) RETURNING id`, username, passwordHash, role, 1, NowISO()).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("创建用户: %w", err)
	}
	return id, nil
}

func (s *Store) ListUsers(ctx context.Context) ([]model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT id,username,password_hash,role,enabled,created_at,must_change_password FROM users ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("读取用户列表: %w", err)
	}
	defer rows.Close()
	users := make([]model.User, 0)
	for rows.Next() {
		var u model.User
		var enabled int
		if err := rows.Scan(&u.ID, &u.Username, &u.PasswordHash, &u.Role, &enabled, &u.CreatedAt, &u.MustChangePassword); err != nil {
			return nil, fmt.Errorf("读取用户列表: %w", err)
		}
		u.Enabled = enabled != 0
		users = append(users, u)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("读取用户列表: %w", err)
	}
	return users, nil
}

func (s *Store) UpdateUser(ctx context.Context, id int64, username, role string, enabled bool) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	if role != "owner" && role != "member" {
		return fmt.Errorf("更新用户: 无效角色 %q", role)
	}
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE users SET username=$1,role=$2,enabled=$3 WHERE id=$4`, username, role, userBoolInt(enabled), id)
	if err != nil {
		return fmt.Errorf("更新用户: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	if !enabled {
		if _, err := tx.ExecContext(ctx, `DELETE FROM auth_sessions WHERE user_id=$1`, id); err != nil {
			return fmt.Errorf("撤销用户会话: %w", err)
		}
	}
	return tx.Commit()
}

func (s *Store) UpdateUserPassword(ctx context.Context, id int64, passwordHash string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE users SET password_hash=$1,must_change_password=0 WHERE id=$2`, passwordHash, id)
	if err != nil {
		return fmt.Errorf("更新用户密码: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM auth_sessions WHERE user_id=$1`, id); err != nil {
		return fmt.Errorf("撤销用户会话: %w", err)
	}
	return tx.Commit()
}

func (s *Store) DeleteUser(ctx context.Context, id int64) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Remove tenant-owned rows with no site foreign key before deleting its sites.
	for _, table := range []string{"auth_sessions", "settings", "user_settings", "profile_days", "sync_runs", "notify_delivery", "notify_event", "notify_qq_reply", "notify_attempt_limit", "notify_challenge", "user_notify_binding", "user_registration_email", "password_reset_challenge"} {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+table+` WHERE user_id=$1`, id); err != nil {
			return fmt.Errorf("清理用户数据: %w", err)
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM sites WHERE owner_id=$1`, id); err != nil {
		return fmt.Errorf("删除用户站点: %w", err)
	}
	res, err := tx.ExecContext(ctx, `DELETE FROM users WHERE id=$1`, id)
	if err != nil {
		return fmt.Errorf("删除用户: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	return tx.Commit()
}
func userBoolInt(v bool) int {
	if v {
		return 1
	}
	return 0
}
func (s *Store) GetUserByUsername(ctx context.Context, username string) (*model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return scanUser(s.executor().QueryRowContext(ctx, `SELECT id,username,password_hash,role,enabled,created_at,must_change_password FROM users WHERE username=$1`, username))
}
func (s *Store) GetUser(ctx context.Context, id int64) (*model.User, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return scanUser(s.executor().QueryRowContext(ctx, `SELECT id,username,password_hash,role,enabled,created_at,must_change_password FROM users WHERE id=$1`, id))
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

type userRowScanner interface{ Scan(...any) error }

func scanUser(row userRowScanner) (*model.User, error) {
	var user model.User
	var enabled int
	err := row.Scan(&user.ID, &user.Username, &user.PasswordHash, &user.Role, &enabled, &user.CreatedAt, &user.MustChangePassword)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取用户: %w", err)
	}
	user.Enabled = enabled != 0
	return &user, nil
}
