package sqlite

import "context"

import (
	"database/sql"
	"relayhub/internal/model"
)

func (s *Store) InsertSnapshot(ctx context.Context, userID int64, snap *model.Snapshot) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	res, err := s.executor().ExecContext(ctx, `INSERT INTO snapshots(user_id,site_id,ts,balance,balance_cny,quota,used_quota,
		today_used,today_used_cny,week_used,week_used_cny,total_used,total_used_cny,
		request_count,checkin_enabled,checked_in_today,raw_json)
		SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM sites WHERE owner_id=? AND id=?`,
		userID, snap.SiteID, snap.TS, snap.Balance, snap.BalanceCNY, snap.Quota, snap.UsedQuota,
		snap.TodayUsed, snap.TodayUsedCNY, snap.WeekUsed, snap.WeekUsedCNY,
		snap.TotalUsed, snap.TotalUsedCNY, snap.RequestCount,
		boolInt(snap.CheckinEnabled), boolInt(snap.CheckedInToday), snap.RawJSON, userID, snap.SiteID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return sql.ErrNoRows
	}
	snap.ID, _ = res.LastInsertId()
	return nil
}

func (s *Store) LatestSnapshots(ctx context.Context, userID int64) (map[int64]model.Snapshot, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	return s.latestSnapshots(ctx, userID, false, 0)
}

// LatestSnapshot only reads the requested site's newest snapshot.
func (s *Store) LatestSnapshot(ctx context.Context, userID int64, siteID int64) (*model.Snapshot, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	snaps, err := s.latestSnapshots(ctx, userID, true, siteID)
	if err != nil {
		return nil, err
	}
	if snap, ok := snaps[siteID]; ok {
		return &snap, nil
	}
	return nil, nil
}

func (s *Store) latestSnapshots(ctx context.Context, userID int64, single bool, siteID int64) (map[int64]model.Snapshot, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	const columns = `s.id,s.site_id,s.ts,s.balance,s.balance_cny,s.quota,s.used_quota,
		s.today_used,s.today_used_cny,s.week_used,s.week_used_cny,s.total_used,s.total_used_cny,
		s.request_count,s.checkin_enabled,s.checked_in_today,s.raw_json`
	query := `SELECT ` + columns + ` FROM snapshots s
		JOIN sites t ON s.id=(SELECT id FROM snapshots WHERE user_id=? AND site_id=t.id ORDER BY id DESC LIMIT 1)
		WHERE t.owner_id=? AND s.user_id=?`
	args := []any{userID, userID, userID}
	if single {
		query = `SELECT ` + columns + ` FROM snapshots s WHERE s.user_id=? AND s.site_id=? ORDER BY s.id DESC LIMIT 1`
		args = []any{userID, siteID}
	}
	rows, err := s.reader().QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]model.Snapshot{}
	for rows.Next() {
		var snap model.Snapshot
		var checkinEnabled, checkedIn int
		if err := rows.Scan(&snap.ID, &snap.SiteID, &snap.TS, &snap.Balance, &snap.BalanceCNY,
			&snap.Quota, &snap.UsedQuota, &snap.TodayUsed, &snap.TodayUsedCNY,
			&snap.WeekUsed, &snap.WeekUsedCNY, &snap.TotalUsed, &snap.TotalUsedCNY,
			&snap.RequestCount, &checkinEnabled, &checkedIn, &snap.RawJSON); err != nil {
			return nil, err
		}
		snap.CheckinEnabled = checkinEnabled != 0
		snap.CheckedInToday = checkedIn != 0
		out[snap.SiteID] = snap
	}
	return out, rows.Err()
}

func (s *Store) PruneSnapshots(ctx context.Context, userID int64, beforeISO string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `DELETE FROM snapshots WHERE user_id=? AND ts < ?`, userID, beforeISO)
	return err
}
