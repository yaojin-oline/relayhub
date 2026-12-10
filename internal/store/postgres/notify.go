package postgres

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

var ErrBindingCode = store.ErrBindingCode
var ErrBindingRate = store.ErrBindingRate
var ErrBindingConflict = store.ErrBindingConflict

func codeHash(code string) string { h := sha256.Sum256([]byte(code)); return hex.EncodeToString(h[:]) }

// checkNotifyRate runs under the same write transaction as code verification.
func checkNotifyRate(ctx context.Context, tx *sql.Tx, userID int64, actor string, now time.Time, limit int) error {
	window := now.Unix() / 60
	var old int64
	var n int
	err := tx.QueryRowContext(ctx, `SELECT "window",attempts FROM notify_attempt_limit WHERE user_id=$1 AND actor=$2`, userID, actor).Scan(&old, &n)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if old != window {
		n = 0
	}
	if n >= limit {
		return ErrBindingRate
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO notify_attempt_limit(user_id,actor,"window",attempts) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,actor) DO UPDATE SET "window"=excluded."window",attempts=excluded.attempts`, userID, actor, window, n+1)
	return err
}

func (s *Store) CreateNotifyChallenge(ctx context.Context, id string, userID int64, channel, address, code string, now time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = checkNotifyRate(ctx, tx.Tx, userID, "issue:"+channel, now, 3); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE notify_challenge SET revoked_at=$1 WHERE user_id=$2 AND channel=$3 AND used_at IS NULL AND revoked_at IS NULL`, now.Unix(), userID, channel); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO notify_challenge(id,user_id,channel,address,code_hash,expires_at,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, id, userID, channel, address, codeHash(code), now.Add(10*time.Minute).Unix(), now.Unix()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) RevokeNotifyChallenge(ctx context.Context, userID int64, channel string, now time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE notify_challenge SET revoked_at=$1 WHERE user_id=$2 AND channel=$3 AND revoked_at IS NULL`, now.Unix(), userID, channel)
	return err
}

// VerifyNotifyCode never persists plaintext codes. Exact repeated submissions by
// the same recipient are idempotent; they cannot move a consumed code elsewhere.
func (s *Store) VerifyNotifyCode(ctx context.Context, channel, id, code, address, group, actor string, userID int64, now time.Time) (int64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	commitErr := func(e error) (int64, error) {
		if err := tx.Commit(); err != nil {
			return 0, err
		}
		return 0, e
	}
	// Gateway messages have no authenticated app user (userID=0). Resolve the
	// owner from the unique code instead of choosing another user's latest code.
	if channel == "qq" && userID == 0 {
		err = tx.QueryRowContext(ctx, `SELECT user_id FROM notify_challenge WHERE channel='qq' AND code_hash=$1`, codeHash(code)).Scan(&userID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return 0, err
		}
	}
	if err = checkNotifyRate(ctx, tx.Tx, userID, "verify:"+actor, now, 5); err != nil {
		return commitErr(err)
	}
	if err = checkNotifyRate(ctx, tx.Tx, 0, "verify:global", now, 100); err != nil {
		return commitErr(err)
	}
	var cid, storedAddress, hash string
	var uid, expires int64
	var used, revoked sql.NullInt64
	var attempts int
	query := `SELECT id,user_id,address,code_hash,expires_at,used_at,revoked_at,attempts FROM notify_challenge WHERE channel=$1 AND user_id=$2 AND code_hash=$3 FOR UPDATE`
	args := []any{channel, userID, codeHash(code)}
	if channel == "email" {
		query = `SELECT id,user_id,address,code_hash,expires_at,used_at,revoked_at,attempts FROM notify_challenge WHERE channel=$1 AND id=$2 AND user_id=$3 FOR UPDATE`
		args = []any{channel, id, userID}
	}
	err = tx.QueryRowContext(ctx, query, args...).Scan(&cid, &uid, &storedAddress, &hash, &expires, &used, &revoked, &attempts)
	if errors.Is(err, sql.ErrNoRows) {
		return commitErr(ErrBindingCode)
	}
	if err != nil {
		return 0, err
	}
	if revoked.Valid || expires <= now.Unix() || attempts >= 5 {
		return commitErr(ErrBindingCode)
	}
	if hash != codeHash(code) {
		_, err = tx.ExecContext(ctx, `UPDATE notify_challenge SET attempts=attempts+1 WHERE id=$1`, cid)
		if err != nil {
			return 0, err
		}
		return commitErr(ErrBindingCode)
	}
	if channel == "email" {
		address = storedAddress
		group = ""
	}
	if used.Valid {
		var existing int64
		err = tx.QueryRowContext(ctx, `SELECT user_id FROM user_notify_binding WHERE user_id=$1 AND channel=$2 AND address=$3 AND group_id=$4 AND verify_code=$5 AND verified_at IS NOT NULL`, uid, channel, address, group, hash).Scan(&existing)
		if err != nil {
			return commitErr(ErrBindingCode)
		}
		if err = tx.Commit(); err != nil {
			return 0, err
		}
		return existing, nil
	}
	var other int64
	err = tx.QueryRowContext(ctx, `SELECT user_id FROM user_notify_binding WHERE channel=$1 AND address=$2 AND group_id=$3`, channel, address, group).Scan(&other)
	if err == nil && other != uid {
		return commitErr(ErrBindingConflict)
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO user_notify_binding(user_id,channel,address,verify_code,verified_at,created_at,group_id) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,channel) DO UPDATE SET address=excluded.address,verify_code=excluded.verify_code,verified_at=excluded.verified_at,group_id=excluded.group_id`, uid, channel, address, codeHash(code), now.Unix(), now.Unix(), group)
	if err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE notify_challenge SET used_at=$1 WHERE id=$2`, now.Unix(), cid); err != nil {
		return 0, err
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return uid, nil
}

func (s *Store) NotifyBindings(ctx context.Context, userID int64) ([]model.NotifyBinding, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT user_id,channel,address,verified_at,created_at FROM user_notify_binding WHERE user_id=$1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.NotifyBinding{}
	for rows.Next() {
		var b model.NotifyBinding
		if err = rows.Scan(&b.UserID, &b.Channel, &b.Address, &b.VerifiedAt, &b.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) UnbindNotify(ctx context.Context, userID int64, channel string, now time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, q := range []string{
		`DELETE FROM user_notify_binding WHERE user_id=$1 AND channel=$2`,
		`UPDATE notify_challenge SET revoked_at=1 WHERE user_id=$1 AND channel=$2`,
		`UPDATE notify_delivery SET status='skipped',reason='unbound' WHERE user_id=$1 AND channel=$2 AND status='pending'`,
	} {
		if _, err = tx.ExecContext(ctx, q, userID, channel); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// ReserveNotification atomically performs idempotency, dedupe-window and daily
// quota checks, then snapshots verified destinations into durable deliveries.
func (s *Store) ReserveNotification(ctx context.Context, userID int64, n model.Notification, cfg model.Settings, now time.Time) (string, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if n.SiteID != 0 {
		if err := requireSiteOwner(ctx, tx, userID, n.SiteID); err != nil {
			return "", err
		}
	}
	var exists int
	if err = tx.QueryRowContext(ctx, `SELECT count(*) FROM notify_event WHERE user_id=$1 AND day=$2 AND level=$3 AND category=$4 AND site_id=$5`, userID, n.Event.Day, n.Event.Level, n.Event.Category, n.SiteID).Scan(&exists); err != nil {
		return "", err
	}
	if exists > 0 {
		return "duplicate", nil
	}
	status, reason := "queued", ""
	if err = tx.QueryRowContext(ctx, `SELECT count(*) FROM notify_event WHERE user_id=$1 AND level=$2 AND category=$3 AND site_id=$4 AND status IN ('queued','pending','sent','failed') AND created_at>$5`, userID, n.Event.Level, n.Event.Category, n.SiteID, now.Add(-time.Duration(cfg.NotifyDedupeMinutes)*time.Minute).Unix()).Scan(&exists); err != nil {
		return "", err
	}
	if exists > 0 {
		status, reason = "skipped", "dedupe_window"
	}
	if err = tx.QueryRowContext(ctx, `SELECT count(*) FROM notify_event WHERE user_id=$1 AND quota_day=$2 AND status IN ('queued','pending','sent','failed')`, userID, model.LocalDay(now)).Scan(&exists); err != nil {
		return "", err
	}
	if exists >= cfg.NotifyDailyLimit {
		status, reason = "skipped", "daily_limit"
	}
	rows, err := tx.QueryContext(ctx, `SELECT channel,address,group_id,verified_at FROM user_notify_binding WHERE user_id=$1 AND verified_at IS NOT NULL`, userID)
	if err != nil {
		return "", err
	}
	type dest struct {
		channel, address, group string
		at                      int64
	}
	var destinations []dest
	for rows.Next() {
		var d dest
		if err = rows.Scan(&d.channel, &d.address, &d.group, &d.at); err != nil {
			rows.Close()
			return "", err
		}
		if d.channel == "email" && cfg.SMTPEnabled || d.channel == "qq" && cfg.QQBotEnabled {
			destinations = append(destinations, d)
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return "", err
	}
	if len(destinations) == 0 && reason == "" {
		status, reason = "skipped", "unbound"
	}
	raw, err := json.Marshal(n.Event)
	if err != nil {
		return "", err
	}
	var eventID int64
	err = tx.QueryRowContext(ctx, `INSERT INTO notify_event(user_id,day,level,category,site_id,payload,status,reason,created_at,quota_day) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, userID, n.Event.Day, n.Event.Level, n.Event.Category, n.SiteID, string(raw), status, reason, now.Unix(), model.LocalDay(now)).Scan(&eventID)
	if err != nil {
		return "", err
	}
	if status == "queued" {
		for _, d := range destinations {
			if _, err = tx.ExecContext(ctx, `INSERT INTO notify_delivery(user_id,event_id,channel,address,group_id,binding_at) VALUES($1,$2,$3,$4,$5,$6)`, userID, eventID, d.channel, d.address, d.group, d.at); err != nil {
				return "", err
			}
		}
	}
	if err = tx.Commit(); err != nil {
		return "", err
	}
	if reason != "" {
		return reason, nil
	}
	return status, nil
}

type NotifyDelivery = store.NotifyDelivery

// DueNotifications intentionally scans all users so the background worker can
// deliver every due notification. Each result carries its persisted UserID.
func (s *Store) DueNotifications(ctx context.Context, now time.Time) ([]NotifyDelivery, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT d.user_id,d.id,e.id,e.user_id,e.site_id,e.payload,d.channel,d.address,d.group_id,d.attempts,d.reply_id,d.reply_seq FROM notify_delivery d JOIN notify_event e ON e.id=d.event_id AND e.user_id=d.user_id WHERE d.status='pending' AND d.next_attempt<=$1 ORDER BY d.id LIMIT 64`, now.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []NotifyDelivery
	for rows.Next() {
		var d NotifyDelivery
		var raw string
		if err = rows.Scan(&d.UserID, &d.ID, &d.Notification.ID, &d.Notification.UserID, &d.Notification.SiteID, &raw, &d.Channel, &d.Address, &d.GroupID, &d.Attempts, &d.ReplyID, &d.ReplySeq); err != nil {
			return nil, err
		}
		if err = json.Unmarshal([]byte(raw), &d.Notification.Event); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Store) DeliveryStillBound(ctx context.Context, userID int64, d NotifyDelivery) (bool, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	var n int
	err := s.executor().QueryRowContext(ctx, `SELECT count(*) FROM user_notify_binding b JOIN notify_delivery d ON d.channel=b.channel AND d.address=b.address AND d.group_id=b.group_id AND d.binding_at=b.verified_at JOIN notify_event e ON e.id=d.event_id AND e.user_id=b.user_id AND e.user_id=d.user_id WHERE d.id=$1 AND d.user_id=$2`, d.ID, userID).Scan(&n)
	return n > 0, err
}

func (s *Store) FinishNotification(ctx context.Context, userID, id int64, status, reason string, attempts int, next time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE notify_delivery SET status=$1,reason=$2,attempts=$3,next_attempt=$4 WHERE id=$5 AND user_id=$6 AND status='pending' AND EXISTS(SELECT 1 FROM notify_event e WHERE e.id=notify_delivery.event_id AND e.user_id=notify_delivery.user_id)`, status, reason, attempts, next.Unix(), id, userID)
	return err
}

func (s *Store) RememberQQReply(ctx context.Context, userID int64, address, group, msgID string, expires time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `INSERT INTO notify_qq_reply(user_id,address,group_id,msg_id,expires_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,address,group_id) DO UPDATE SET msg_id=excluded.msg_id,expires_at=excluded.expires_at,seq=0 WHERE excluded.msg_id!=notify_qq_reply.msg_id`, userID, address, group, msgID, expires.Unix())
	return err
}

var ErrQQReplyUnavailable = store.ErrQQReplyUnavailable

// ReserveQQReply keeps a delivery's msg_id+msg_seq stable across HTTP retries.
func (s *Store) ReserveQQReply(ctx context.Context, userID int64, d *NotifyDelivery, now time.Time) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Check the durable delivery before reading or consuming any reply quota.
	// Reload its reservation so retries with a stale in-memory copy stay stable.
	var replyID string
	var replySeq int
	err = tx.QueryRowContext(ctx, `SELECT d.reply_id,d.reply_seq FROM notify_delivery d
		JOIN notify_event e ON e.id=d.event_id AND e.user_id=d.user_id
		JOIN user_notify_binding b ON b.user_id=d.user_id AND b.channel=d.channel AND b.address=d.address AND b.group_id=d.group_id AND b.verified_at=d.binding_at
		WHERE d.id=$1 AND d.user_id=$2 AND d.channel='qq' AND d.address=$3 AND d.group_id=$4 AND d.status='pending' FOR UPDATE OF d`, d.ID, userID, d.Address, d.GroupID).Scan(&replyID, &replySeq)
	if err != nil {
		return err
	}
	var msg string
	var expires int64
	var seq int
	err = tx.QueryRowContext(ctx, `SELECT msg_id,expires_at,seq FROM notify_qq_reply WHERE user_id=$1 AND address=$2 AND group_id=$3 FOR UPDATE`, userID, d.Address, d.GroupID).Scan(&msg, &expires, &seq)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrQQReplyUnavailable
	}
	if err != nil {
		return err
	}
	if expires <= now.Unix() {
		return ErrQQReplyUnavailable
	}
	if replyID == msg && replySeq > 0 {
		d.ReplyID, d.ReplySeq = replyID, replySeq
		return nil
	}
	if seq >= 4 {
		return ErrQQReplyUnavailable
	}
	seq++
	if _, err = tx.ExecContext(ctx, `UPDATE notify_qq_reply SET seq=$1 WHERE user_id=$2 AND address=$3 AND group_id=$4`, seq, userID, d.Address, d.GroupID); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE notify_delivery SET reply_id=$1,reply_seq=$2 WHERE id=$3 AND user_id=$4`, msg, seq, d.ID, userID); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	d.ReplyID = msg
	d.ReplySeq = seq
	return nil
}
