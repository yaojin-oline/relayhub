package postgres

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"relayhub/internal/store"
)

func registrationEmailTaken(ctx context.Context, tx *sql.Tx, email string) (bool, error) {
	var n int
	err := tx.QueryRowContext(ctx, `SELECT (SELECT count(*) FROM user_registration_email WHERE email=$1) + (SELECT count(*) FROM user_notify_binding WHERE channel='email' AND lower(address)=$2)`, email, email).Scan(&n)
	return n > 0, err
}

func (s *Store) CreateRegistrationChallenge(ctx context.Context, id, email, code, ip string, now time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Separate actors keep anonymous registration apart from notification binding.
	for _, rate := range []struct {
		actor string
		limit int
	}{
		{"register:issue:ip:" + ip, 3}, {"register:issue:email:" + email, 1}, {"register:issue:global", 100},
	} {
		if err = checkNotifyRate(ctx, tx.Tx, 0, rate.actor, now, rate.limit); err != nil {
			if commitErr := tx.Commit(); commitErr != nil {
				return commitErr
			}
			return err
		}
	}
	taken, err := registrationEmailTaken(ctx, tx.Tx, email)
	if err != nil {
		return err
	}
	if taken {
		if err := tx.Commit(); err != nil {
			return err
		}
		return store.ErrRegistrationConflict
	}
	// A resend replaces the prior code. Prune expired anonymous state as we issue.
	if _, err = tx.ExecContext(ctx, `DELETE FROM registration_challenge WHERE email=$1 OR expires_at<=$2`, email, now.Unix()); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM notify_attempt_limit WHERE user_id=0 AND actor LIKE 'register:%' AND "window"<$1`, now.Unix()/60-60); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO registration_challenge(id,email,code_hash,expires_at,created_at) VALUES($1,$2,$3,$4,$5)`, id, email, codeHash(code), now.Add(10*time.Minute).Unix(), now.Unix()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) RevokeRegistrationChallenge(ctx context.Context, id string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `DELETE FROM registration_challenge WHERE id=$1`, id)
	return err
}

// RegisterUser consumes the code, creates a member and records the verified
// email in one transaction. A failure must not leave a partially created user.
func (s *Store) RegisterUser(ctx context.Context, id, email, code, username, passwordHash, ip string, now time.Time) (int64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	reject := func(e error) (int64, error) {
		if err := tx.Commit(); err != nil {
			return 0, err
		}
		return 0, e
	}
	for _, rate := range []struct {
		actor string
		limit int
	}{
		{"register:verify:ip:" + ip, 5}, {"register:verify:global", 100},
	} {
		if err = checkNotifyRate(ctx, tx.Tx, 0, rate.actor, now, rate.limit); err != nil {
			return reject(err)
		}
	}
	var storedEmail, hash string
	var expires int64
	var attempts int
	err = tx.QueryRowContext(ctx, `SELECT email,code_hash,expires_at,attempts FROM registration_challenge WHERE id=$1`, id).Scan(&storedEmail, &hash, &expires, &attempts)
	if errors.Is(err, sql.ErrNoRows) {
		return reject(store.ErrRegistrationCode)
	}
	if err != nil {
		return 0, err
	}
	if expires <= now.Unix() || attempts >= 5 {
		return reject(store.ErrRegistrationCode)
	}
	if storedEmail != email || hash != codeHash(code) {
		if _, err = tx.ExecContext(ctx, `UPDATE registration_challenge SET attempts=attempts+1 WHERE id=$1`, id); err != nil {
			return 0, err
		}
		return reject(store.ErrRegistrationCode)
	}
	taken, err := registrationEmailTaken(ctx, tx.Tx, email)
	if err != nil {
		return 0, err
	}
	var n int
	if err = tx.QueryRowContext(ctx, `SELECT count(*) FROM users WHERE username=$1`, username).Scan(&n); err != nil {
		return 0, err
	}
	if taken || n > 0 {
		return reject(store.ErrRegistrationConflict)
	}
	child := *s
	child.tx = tx.Tx
	userID, err := child.CreateUser(ctx, username, passwordHash, "member")
	if err != nil {
		if lower := strings.ToLower(err.Error()); strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
			return 0, store.ErrRegistrationConflict
		}
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO user_registration_email(email,user_id) VALUES($1,$2)`, email, userID); err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO user_notify_binding(user_id,channel,address,verified_at,created_at) VALUES($1,'email',$2,$3,$4)`, userID, email, now.Unix(), now.Unix()); err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM registration_challenge WHERE id=$1`, id); err != nil {
		return 0, err
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return userID, nil
}
