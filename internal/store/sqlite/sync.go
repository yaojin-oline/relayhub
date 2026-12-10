package sqlite

import "context"

import (
	"database/sql"
	"relayhub/internal/model"
)

func (s *Store) PruneSyncRuns(ctx context.Context, userID int64, beforeISO string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `DELETE FROM sync_runs WHERE user_id=? AND started_at < ?`, userID, beforeISO)
	return err
}

func (s *Store) StartSyncRun(ctx context.Context, userID int64, kind string, siteID *int64) (int64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	// Failed operations can reference a missing site. Preserve those diagnostics,
	// while rejecting a site that exists and belongs to another user.
	res, err := s.executor().ExecContext(ctx, `INSERT INTO sync_runs(user_id,site_id,kind,status,started_at)
		SELECT ?,?,?,'running',? WHERE NOT EXISTS(SELECT 1 FROM sites WHERE id=? AND owner_id<>?)`,
		userID, siteID, kind, NowISO(), siteID, userID)
	if err != nil {
		return 0, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return 0, err
	} else if n == 0 {
		return 0, sql.ErrNoRows
	}
	return res.LastInsertId()
}

func (s *Store) FinishSyncRun(ctx context.Context, userID int64, id int64, status, message string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sync_runs SET status=?,message=?,finished_at=? WHERE user_id=? AND id=?`,
		status, truncate(message, 2000), NowISO(), userID, id)
	return err
}

func (s *Store) ListSyncRuns(ctx context.Context, userID int64, limit int) ([]model.SyncRun, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := s.executor().QueryContext(ctx, `SELECT id,site_id,kind,status,message,started_at,COALESCE(finished_at,'')
		FROM sync_runs WHERE user_id=? ORDER BY id DESC LIMIT ?`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.SyncRun
	for rows.Next() {
		var r model.SyncRun
		var siteID sql.NullInt64
		if err := rows.Scan(&r.ID, &siteID, &r.Kind, &r.Status, &r.Message, &r.StartedAt, &r.FinishedAt); err != nil {
			return nil, err
		}
		if siteID.Valid {
			v := siteID.Int64
			r.SiteID = &v
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
