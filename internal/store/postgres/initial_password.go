package postgres

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"math/big"
	"os"
	"path/filepath"

	"relayhub/internal/secure"
)

// Serialize the sentinel check and password initialization across openers. Write
// the password file before committing so a file error leaves initialization retryable.
func (s *Store) initializeOwnerPassword(ctx context.Context, dataDir string) error {
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var hash string
	err = tx.QueryRowContext(ctx, `SELECT password_hash FROM users WHERE id=1`).Scan(&hash)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err == nil && hash != "!" {
		// Upgrade existing installations whose generated password is still in use.
		password, readErr := os.ReadFile(filepath.Join(dataDir, "initial_password.txt"))
		if readErr == nil && secure.CheckPassword(hash, string(password)) {
			if _, err := tx.ExecContext(ctx, `UPDATE users SET must_change_password=1 WHERE id=1`); err != nil {
				return err
			}
			return tx.Commit()
		}
		if readErr != nil && !os.IsNotExist(readErr) {
			return readErr
		}
		return nil
	}
	if err != nil {
		return err
	}
	const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	password := make([]byte, 16)
	for i := range password {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return err
		}
		password[i] = alphabet[n.Int64()]
	}
	hash, err = secure.HashPassword(string(password))
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(dataDir, ".initial_password-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if _, err := file.Write(password); err != nil {
		file.Close()
		return err
	}
	if err := file.Chmod(0o644); err != nil {
		file.Close()
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	path := filepath.Join(dataDir, "initial_password.txt")
	if err := os.Rename(file.Name(), path); err != nil {
		return fmt.Errorf("保存初始密码文件: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE users SET password_hash=$1,must_change_password=1 WHERE id=1 AND password_hash='!'`, hash); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	log.Printf("[auth] 初始管理员密码已写入: %s", path)
	return nil
}
