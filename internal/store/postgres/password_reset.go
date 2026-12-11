package postgres

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"relayhub/internal/store"
)

// resetEmailUser accepts only an unambiguous, verified email identity.
func resetEmailUser(ctx context.Context, tx *sql.Tx, email string) (int64, string, error) {
	var id int64
	var hash string
	err := tx.QueryRowContext(ctx, `SELECT id,password_hash FROM users WHERE enabled=1 AND id IN (
 SELECT user_id FROM user_registration_email WHERE email=$1
 UNION SELECT user_id FROM user_notify_binding WHERE channel='email' AND lower(address)=$2 AND verified_at IS NOT NULL
 ) AND (SELECT count(DISTINCT user_id) FROM (
 SELECT user_id FROM user_registration_email WHERE email=$3
 UNION SELECT user_id FROM user_notify_binding WHERE channel='email' AND lower(address)=$4 AND verified_at IS NOT NULL
 ) AS identities)=1`, email, email, email, email).Scan(&id, &hash)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, "", nil
	}
	return id, hash, err
}

func (s *Store) CreatePasswordResetChallenge(ctx context.Context, id, email, code, ip string, now time.Time) (bool, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	for _, rate := range []struct {
		actor string
		limit int
	}{
		{"reset:issue:ip:" + ip, 3}, {"reset:issue:email:" + email, 1}, {"reset:issue:global", 100},
	} {
		if err = checkNotifyRate(ctx, tx.Tx, 0, rate.actor, now, rate.limit); err != nil {
			if commitErr := tx.Commit(); commitErr != nil {
				return false, commitErr
			}
			return false, err
		}
	}
	userID, hash, err := resetEmailUser(ctx, tx.Tx, email)
	if err != nil {
		return false, err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM password_reset_challenge WHERE email=$1 OR expires_at<=$2`, email, now.Unix()); err != nil {
		return false, err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM notify_attempt_limit WHERE user_id=0 AND actor LIKE 'reset:%' AND "window"<$1`, now.Unix()/60-60); err != nil {
		return false, err
	}
	if userID != 0 {
		if _, err = tx.ExecContext(ctx, `INSERT INTO password_reset_challenge(id,user_id,email,code_hash,password_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6)`, id, userID, email, codeHash(code), hash, now.Add(10*time.Minute).Unix()); err != nil {
			return false, err
		}
	}
	return userID != 0, tx.Commit()
}

func (s *Store) ResetUserPassword(ctx context.Context, id, email, code, passwordHash, ip string, now time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	reject := func(e error) error {
		if err := tx.Commit(); err != nil {
			return err
		}
		return e
	}
	for _, rate := range []struct {
		actor string
		limit int
	}{
		{"reset:verify:ip:" + ip, 5}, {"reset:verify:global", 100},
	} {
		if err = checkNotifyRate(ctx, tx.Tx, 0, rate.actor, now, rate.limit); err != nil {
			return reject(err)
		}
	}
	var userID, expires int64
	var storedEmail, hash, oldHash string
	var attempts int
	err = tx.QueryRowContext(ctx, `SELECT user_id,email,code_hash,password_hash,expires_at,attempts FROM password_reset_challenge WHERE id=$1`, id).Scan(&userID, &storedEmail, &hash, &oldHash, &expires, &attempts)
	if errors.Is(err, sql.ErrNoRows) {
		return reject(store.ErrRegistrationCode)
	}
	if err != nil {
		return err
	}
	if expires <= now.Unix() || attempts >= 5 {
		return reject(store.ErrRegistrationCode)
	}
	if storedEmail != email || hash != codeHash(code) {
		if _, err = tx.ExecContext(ctx, `UPDATE password_reset_challenge SET attempts=attempts+1 WHERE id=$1`, id); err != nil {
			return err
		}
		return reject(store.ErrRegistrationCode)
	}
	currentID, currentHash, err := resetEmailUser(ctx, tx.Tx, email)
	if err != nil {
		return err
	}
	if currentID != userID || currentHash != oldHash {
		return reject(store.ErrRegistrationCode)
	}
	child := *s
	child.tx = tx.Tx
	if err = child.UpdateUserPassword(ctx, userID, passwordHash); err != nil {
		return err
	}
	// Consume every reset code for this user, together with password/session updates.
	if _, err = tx.ExecContext(ctx, `DELETE FROM password_reset_challenge WHERE user_id=$1`, userID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) RevokePasswordResetChallenge(ctx context.Context, id string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `DELETE FROM password_reset_challenge WHERE id=$1`, id)
	return err
}
