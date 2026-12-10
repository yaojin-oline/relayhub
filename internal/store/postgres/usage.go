package postgres

import "context"

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"relayhub/internal/model"
	"relayhub/internal/store"
	"strings"
)

func (s *Store) UpdateLastLogTS(ctx context.Context, userID int64, id int64, ts int64) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := requireSiteOwner(ctx, tx, userID, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE sites SET last_log_ts=$1 WHERE id=$2 AND owner_id=$3`, ts, id, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO log_cursors(user_id,site_id,watermark_ts,head_ts,backfill_done,pending_slices_json,updated_at)
		VALUES($1,$2,$3,$4,1,'[]',$5)
		ON CONFLICT(site_id) DO UPDATE SET watermark_ts=excluded.watermark_ts, updated_at=excluded.updated_at WHERE log_cursors.user_id=excluded.user_id`,
		userID, id, ts, ts, NowISO()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) GetLogCursor(ctx context.Context, userID int64, siteID int64) (*model.LogCursor, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	c := &model.LogCursor{SiteID: siteID}
	var backfillDone int
	var slicesJSON string
	err := s.executor().QueryRowContext(ctx, `SELECT watermark_ts,head_ts,backfill_done,pending_slices_json,cooldown_until,consecutive_429,last_error,updated_at
		FROM log_cursors WHERE user_id=$1 AND site_id=$2`, userID, siteID).Scan(
		&c.WatermarkTS, &c.HeadTS, &backfillDone, &slicesJSON,
		&c.CooldownUntil, &c.Consecutive429, &c.LastError, &c.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		var legacyTS int64
		err := s.executor().QueryRowContext(ctx, `SELECT last_log_ts FROM sites WHERE id=$1 AND owner_id=$2`, siteID, userID).Scan(&legacyTS)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, fmt.Errorf("读取站点 %d 的日志水位线: %w", siteID, err)
		}
		if legacyTS > 0 {
			c.WatermarkTS = legacyTS
			c.HeadTS = legacyTS
			c.BackfillDone = true
		}
		return c, nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取站点 %d 的日志游标: %w", siteID, err)
	}
	c.BackfillDone = backfillDone != 0
	if strings.TrimSpace(slicesJSON) != "" {
		if err := json.Unmarshal([]byte(slicesJSON), &c.PendingSlices); err != nil {
			return nil, fmt.Errorf("解析站点 %d 的日志游标: %w", siteID, err)
		}
	}
	return c, nil
}

func (s *Store) SaveLogCursor(ctx context.Context, userID int64, c *model.LogCursor) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	if c == nil {
		return nil
	}
	slices := c.PendingSlices
	if slices == nil {
		slices = []model.LogSlice{}
	}
	b, err := json.Marshal(slices)
	if err != nil {
		return err
	}
	c.UpdatedAt = NowISO()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := requireSiteOwner(ctx, tx, userID, c.SiteID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO log_cursors(user_id,site_id,watermark_ts,head_ts,backfill_done,pending_slices_json,cooldown_until,consecutive_429,last_error,updated_at)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
		ON CONFLICT(site_id) DO UPDATE SET
			watermark_ts=excluded.watermark_ts,
			head_ts=excluded.head_ts,
			backfill_done=excluded.backfill_done,
			pending_slices_json=excluded.pending_slices_json,
			cooldown_until=excluded.cooldown_until,
			consecutive_429=excluded.consecutive_429,
			last_error=excluded.last_error,
			updated_at=excluded.updated_at WHERE log_cursors.user_id=excluded.user_id`,
		userID, c.SiteID, c.WatermarkTS, c.HeadTS, boolInt(c.BackfillDone), string(b),
		c.CooldownUntil, c.Consecutive429, truncate(c.LastError, 500), c.UpdatedAt); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE sites SET last_log_ts=$1 WHERE id=$2 AND owner_id=$3`, c.WatermarkTS, c.SiteID, userID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) ResetLogCursor(ctx context.Context, userID int64, siteID int64) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return s.SaveLogCursor(ctx, userID, &model.LogCursor{SiteID: siteID})
}

func (s *Store) InsertUsage(ctx context.Context, userID int64, siteID int64, records []model.UsageRecord) (int, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	if len(records) == 0 {
		return 0, nil
	}
	tx, err := s.beginTx(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if err := requireSiteOwner(ctx, tx, userID, siteID); err != nil {
		return 0, err
	}
	// COPY cannot ignore conflicts. Stage on the transaction's pinned connection,
	// then merge with the same external-ID and request-fingerprint rules as SQLite.
	if _, err := tx.ExecContext(ctx, `CREATE TEMP TABLE IF NOT EXISTS usage_incoming (
		LIKE usage_records INCLUDING DEFAULTS INCLUDING IDENTITY) ON COMMIT DROP;
		TRUNCATE pg_temp.usage_incoming`); err != nil {
		return 0, err
	}
	records = store.UniqueUsage(records)
	err = tx.conn.Raw(func(raw any) error {
		conn := raw.(*stdlib.Conn).Conn()
		_, err := conn.CopyFrom(ctx, pgx.Identifier{"pg_temp", "usage_incoming"},
			[]string{"user_id", "site_id", "ext_id", "ts", "day", "model", "quota", "cost", "prompt_tokens", "completion_tokens", "token_name", "request_id", "raw_json"},
			pgx.CopyFromSlice(len(records), func(i int) ([]any, error) {
				r := records[i]
				return []any{userID, siteID, r.ExtID, r.TS, r.Day, r.Model, r.Quota, r.Cost,
					r.PromptTokens, r.CompletionTokens, r.TokenName, r.RequestID, r.RawJSON}, nil
			}))
		return err
	})
	if err != nil {
		return 0, err
	}
	rows, err := tx.QueryContext(ctx, `INSERT INTO usage_records(
		user_id,site_id,ext_id,ts,day,model,quota,cost,prompt_tokens,completion_tokens,token_name,request_id,raw_json)
		SELECT user_id,site_id,ext_id,ts,day,model,quota,cost,prompt_tokens,completion_tokens,token_name,request_id,raw_json
		FROM pg_temp.usage_incoming i WHERE i.request_id='' OR NOT EXISTS (
			SELECT 1 FROM usage_records u WHERE u.user_id=i.user_id AND u.site_id=i.site_id
			AND u.request_id<>'' AND u.request_id=i.request_id AND u.ts=i.ts AND u.model=i.model AND u.quota=i.quota
			AND u.prompt_tokens=i.prompt_tokens AND u.completion_tokens=i.completion_tokens)
		ORDER BY i.id ON CONFLICT(site_id,ext_id) DO NOTHING RETURNING day`)
	if err != nil {
		return 0, err
	}
	inserted := 0
	affectedDays := map[string]bool{}
	for rows.Next() {
		var day string
		if err := rows.Scan(&day); err != nil {
			rows.Close()
			return 0, err
		}
		inserted++
		affectedDays[day] = true
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return 0, err
	}
	for day := range affectedDays {
		if _, err := tx.ExecContext(ctx, `DELETE FROM daily_stats WHERE user_id=$1 AND site_id=$2 AND day=$3`, userID, siteID, day); err != nil {
			return 0, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO daily_stats(user_id,site_id,day,cost,cost_std,requests,
			prompt_tokens,completion_tokens,source)
			SELECT user_id,site_id,day,COALESCE(SUM(cost),0),COALESCE(SUM(cost),0),COUNT(*),
			COALESCE(SUM(prompt_tokens),0),COALESCE(SUM(completion_tokens),0),'logs'
			FROM usage_records WHERE user_id=$1 AND site_id=$2 AND day=$3 GROUP BY user_id,site_id,day`, userID, siteID, day); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return inserted, nil
}

func (s *Store) DailyTotals(ctx context.Context, userID int64, fromDay, toDay string) ([]model.DailyTotal, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT day,COALESCE(SUM(cost),0),COALESCE(SUM(requests),0),
		COALESCE(SUM(prompt_tokens),0),COALESCE(SUM(completion_tokens),0)
		FROM daily_stats WHERE user_id=$1 AND day>=$2 AND day<=$3 GROUP BY day ORDER BY day`, userID, fromDay, toDay)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.DailyTotal
	for rows.Next() {
		var d model.DailyTotal
		if err := rows.Scan(&d.Day, &d.Cost, &d.Requests, &d.PromptTokens, &d.CompletionTokens); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Store) DailyBySite(ctx context.Context, userID int64, fromDay, toDay string) ([]model.SiteDaily, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT site_id,day,COALESCE(SUM(cost),0),COALESCE(SUM(requests),0),
		COALESCE(SUM(prompt_tokens),0),COALESCE(SUM(completion_tokens),0)
		FROM daily_stats WHERE user_id=$1 AND day>=$2 AND day<=$3 GROUP BY site_id,day ORDER BY day`, userID, fromDay, toDay)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.SiteDaily
	for rows.Next() {
		var d model.SiteDaily
		if err := rows.Scan(&d.SiteID, &d.Day, &d.Cost, &d.Requests, &d.PromptTokens, &d.CompletionTokens); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Store) AllDailyTotals(ctx context.Context, userID int64) ([]model.DailyTotal, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return s.DailyTotals(ctx, userID, "0000-01-01", "9999-12-31")
}

func (s *Store) SumCost(ctx context.Context, userID int64, fromDay, toDay string) (float64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	var v float64
	err := s.executor().QueryRowContext(ctx, `SELECT COALESCE(SUM(cost),0) FROM daily_stats WHERE user_id=$1 AND day>=$2 AND day<=$3`,
		userID, fromDay, toDay).Scan(&v)
	return v, err
}

func (s *Store) TopModels(ctx context.Context, userID int64, fromDay, toDay string, limit int) ([]model.ModelUsage, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT model,COALESCE(SUM(cost),0) AS c,COUNT(*),
		COALESCE(SUM(prompt_tokens+completion_tokens),0)
		FROM usage_records WHERE user_id=$1 AND day>=$2 AND day<=$3 AND model<>''
		GROUP BY model ORDER BY c DESC LIMIT $4`, userID, fromDay, toDay, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.ModelUsage
	for rows.Next() {
		var m model.ModelUsage
		if err := rows.Scan(&m.Model, &m.Cost, &m.Requests, &m.Tokens); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Store) TopSites(ctx context.Context, userID int64, fromDay, toDay string, limit int) ([]model.SiteUsage, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT site_id,COALESCE(SUM(cost),0) AS c,COALESCE(SUM(requests),0)
		FROM daily_stats WHERE user_id=$1 AND day>=$2 AND day<=$3 GROUP BY site_id ORDER BY c DESC LIMIT $4`,
		userID, fromDay, toDay, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.SiteUsage
	for rows.Next() {
		var u model.SiteUsage
		if err := rows.Scan(&u.SiteID, &u.Cost, &u.Requests); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

func (s *Store) FirstUsageDay(ctx context.Context, userID int64) (string, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	var day string
	err := s.executor().QueryRowContext(ctx, `SELECT COALESCE(MIN(day),'') FROM daily_stats WHERE user_id=$1`, userID).Scan(&day)
	return day, err
}

func (s *Store) Logs(ctx context.Context, userID int64, filter model.LogFilter) ([]model.LogEntry, int, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	where := []string{"u.user_id=$1"}
	args := []any{userID}
	if filter.SiteID > 0 {
		where = append(where, fmt.Sprintf("u.site_id=$%d", len(args)+1))
		args = append(args, filter.SiteID)
	}
	if filter.Model != "" {
		where = append(where, fmt.Sprintf("u.model ILIKE $%d", len(args)+1))
		args = append(args, "%"+filter.Model+"%")
	}
	if filter.From != "" {
		where = append(where, fmt.Sprintf("u.day>=$%d", len(args)+1))
		args = append(args, filter.From)
	}
	if filter.To != "" {
		where = append(where, fmt.Sprintf("u.day<=$%d", len(args)+1))
		args = append(args, filter.To)
	}
	whereSQL := strings.Join(where, " AND ")
	var total int
	if err := s.executor().QueryRowContext(ctx, `SELECT COUNT(*) FROM usage_records u WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.Size < 1 || filter.Size > 200 {
		filter.Size = 50
	}
	// Clamp to an empty page before calculating an offset that could overflow.
	if total == 0 || filter.Page > (total-1)/filter.Size+1 {
		return nil, total, nil
	}
	query := `SELECT u.id,u.site_id,s.name,s.avatar,u.ts,u.day,u.model,u.cost,
		u.prompt_tokens,u.completion_tokens,u.token_name,u.request_id
		FROM usage_records u JOIN sites s ON s.id=u.site_id
		WHERE ` + whereSQL + fmt.Sprintf(` ORDER BY u.ts DESC, u.id DESC LIMIT $%d OFFSET $%d`, len(args)+1, len(args)+2)
	args = append(args, filter.Size, (filter.Page-1)*filter.Size)
	rows, err := s.executor().QueryContext(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var out []model.LogEntry
	for rows.Next() {
		var e model.LogEntry
		if err := rows.Scan(&e.ID, &e.SiteID, &e.SiteName, &e.SiteAvatar, &e.TS, &e.Day,
			&e.Model, &e.Cost, &e.PromptTokens, &e.CompletionTokens, &e.TokenName,
			&e.RequestID); err != nil {
			return nil, 0, err
		}
		out = append(out, e)
	}
	return out, total, rows.Err()
}

func (s *Store) DistinctLogModels(ctx context.Context, userID int64) ([]string, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT DISTINCT model FROM usage_records WHERE user_id=$1 AND model<>'' ORDER BY model`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var m string
		if err := rows.Scan(&m); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}
