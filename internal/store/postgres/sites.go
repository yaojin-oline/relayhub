package postgres

import "context"

import (
	"database/sql"
	"errors"
	"fmt"
	"relayhub/internal/model"
	"relayhub/internal/store"
	"sort"
)

var NowISO = store.NowISO

func (s *Store) CreateSite(ctx context.Context, userID int64, site *model.Site) (int64, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	now := NowISO()
	if site.CreatedAt == "" {
		site.CreatedAt = now
	}
	site.UpdatedAt = now
	var id int64
	err := s.executor().QueryRowContext(ctx, `INSERT INTO sites(
		owner_id,name,remark,avatar,base_url,domain,adapter,account,password_enc,currency_rate,
		quota_per_unit,session_enc,access_token,token_type,use_proxy,status,last_error,checkin_enabled,
		checked_in_today,last_checkin_date,created_at,updated_at,meta_json)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,CAST($9 AS TEXT),$10,$11,CAST($12 AS TEXT),CAST($13 AS TEXT),$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
		userID, site.Name, site.Remark, site.Avatar, site.BaseURL, site.Domain, site.Adapter,
		site.Account, credentialText(site.PasswordEnc), site.CurrencyRate, site.QuotaPerUnit,
		credentialText(site.SessionEnc), credentialText(site.AccessToken), site.TokenType, boolInt(site.UseProxy), site.Status, site.LastError,
		boolInt(site.CheckinEnabled), boolInt(site.CheckedInToday), site.LastCheckinDay,
		site.CreatedAt, site.UpdatedAt, site.MetaJSON).Scan(&id)
	if err != nil {
		return 0, err
	}
	site.ID = id
	return id, nil
}

func (s *Store) UpdateSite(ctx context.Context, userID int64, site *model.Site) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	site.UpdatedAt = NowISO()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET name=$1,remark=$2,avatar=$3,base_url=$4,domain=$5,
		adapter=$6,account=$7,password_enc=CAST($8 AS TEXT),currency_rate=$9,quota_per_unit=$10,use_proxy=$11,status=$12,
		last_error=$13,session_enc=CAST($14 AS TEXT),access_token=CAST($15 AS TEXT),token_type=$16,last_log_ts=$17,
		updated_at=$18,meta_json=$19 WHERE id=$20 AND owner_id=$21`,
		site.Name, site.Remark, site.Avatar, site.BaseURL, site.Domain, site.Adapter,
		site.Account, credentialText(site.PasswordEnc), site.CurrencyRate, site.QuotaPerUnit, boolInt(site.UseProxy),
		site.Status, site.LastError, credentialText(site.SessionEnc), credentialText(site.AccessToken), site.TokenType,
		site.LastLogTS, site.UpdatedAt, site.MetaJSON, site.ID, userID)
	return err
}

// UpdateSitePublicMeta stores branding (name / avatar / quota unit) discovered
// without any credentials, so a site that was never logged in still shows its
// real name and icon instead of being dropped.
func (s *Store) UpdateSitePublicMeta(ctx context.Context, userID int64, id int64, name, avatar string, quotaPerUnit float64) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET
		name=CASE WHEN $1<>'' THEN $2 ELSE name END,
		avatar=CASE WHEN $3<>'' THEN $4 ELSE avatar END,
		quota_per_unit=CASE WHEN $5>0 THEN $6 ELSE quota_per_unit END,
		updated_at=$7 WHERE id=$8 AND owner_id=$9`,
		name, name, avatar, avatar, quotaPerUnit, quotaPerUnit, NowISO(), id, userID)
	return err
}

func (s *Store) UpdateSiteAdapter(ctx context.Context, userID int64, id int64, adapter string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET adapter=$1, updated_at=$2 WHERE id=$3 AND owner_id=$4`, adapter, NowISO(), id, userID)
	return err
}

func (s *Store) UpdateSitePassword(ctx context.Context, userID int64, id int64, passwordEnc []byte) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET password_enc=CAST($1 AS TEXT), updated_at=$2 WHERE id=$3 AND owner_id=$4`,
		credentialText(passwordEnc), NowISO(), id, userID)
	return err
}

func (s *Store) SaveSession(ctx context.Context, userID int64, id int64, sessionEnc []byte, tokenType string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	// Access tokens live inside the encrypted session blob. Keep the legacy
	// access_token column empty instead of storing a plaintext copy.
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET session_enc=CAST($1 AS TEXT), access_token='', token_type=$2, updated_at=$3 WHERE id=$4 AND owner_id=$5`,
		credentialText(sessionEnc), tokenType, NowISO(), id, userID)
	return err
}

func (s *Store) UpdateSiteAfterLogin(ctx context.Context, userID int64, id int64, adapter, name, avatar string, quotaPerUnit float64) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET adapter=$1, name=CASE WHEN $2<>'' THEN $3 ELSE name END,
		avatar=CASE WHEN $4<>'' THEN $5 ELSE avatar END,
		quota_per_unit=CASE WHEN $6>0 THEN $7 ELSE quota_per_unit END,
		last_login_at=$8, status='active', last_error='', updated_at=$9 WHERE id=$10 AND owner_id=$11`,
		adapter, name, name, avatar, avatar, quotaPerUnit, quotaPerUnit,
		NowISO(), NowISO(), id, userID)
	return err
}

func (s *Store) UpdateSiteSyncState(ctx context.Context, userID int64, id int64, status, lastError string, checkinEnabled, checkedIn bool, lastCheckinDay string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET status=$1, last_error=$2, checkin_enabled=$3,
		checked_in_today=$4, last_checkin_date=$5, last_sync_at=$6, updated_at=$7 WHERE id=$8 AND owner_id=$9`,
		status, lastError, boolInt(checkinEnabled), boolInt(checkedIn), lastCheckinDay,
		NowISO(), NowISO(), id, userID)
	return err
}

// UpdateSiteLastError leaves account status, log sync watermarks and checkin state intact.
func (s *Store) UpdateSiteLastError(ctx context.Context, userID int64, id int64, lastError string) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	_, err := s.executor().ExecContext(ctx, `UPDATE sites SET last_error=$1, updated_at=$2 WHERE id=$3 AND owner_id=$4`, lastError, NowISO(), id, userID)
	return err
}

func (s *Store) GetSite(ctx context.Context, userID int64, id int64) (*model.Site, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	row := s.executor().QueryRowContext(ctx, siteSelect+` WHERE id=$1 AND owner_id=$2`, id, userID)
	return scanSite(row)
}

func (s *Store) ListSites(ctx context.Context, userID int64) ([]model.Site, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, siteSelect+` WHERE owner_id=$1 ORDER BY id ASC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.Site
	for rows.Next() {
		site, err := scanSite(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *site)
	}
	return out, rows.Err()
}

func (s *Store) DeleteSite(ctx context.Context, userID int64, id int64) error {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	tx, err := s.beginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM sync_runs WHERE user_id=$1 AND site_id IN (SELECT id FROM sites WHERE id=$2 AND owner_id=$3)`, userID, id, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM sites WHERE id=$1 AND owner_id=$2`, id, userID); err != nil {
		return err
	}
	return tx.Commit()
}

const siteSelect = `SELECT id,name,remark,avatar,base_url,domain,adapter,account,
	password_enc,currency_rate,quota_per_unit,session_enc,access_token,token_type,
	use_proxy,status,last_error,checkin_enabled,checked_in_today,last_checkin_date,
	COALESCE(last_login_at,''),COALESCE(last_sync_at,''),last_log_ts,created_at,updated_at,meta_json
	FROM sites`

type rowScanner interface {
	Scan(dest ...any) error
}

// Check ownership using the writer's transaction so a foreign site ID cannot
// create history or alter its existing cursor, models or usage summaries.
func requireSiteOwner(ctx context.Context, db executor, userID, siteID int64) error {
	var id int64
	return db.QueryRowContext(ctx, `SELECT id FROM sites WHERE owner_id=$1 AND id=$2`, userID, siteID).Scan(&id)
}

func scanSite(row rowScanner) (*model.Site, error) {
	var site model.Site
	var passwordEnc, sessionEnc, accessToken []byte
	var checkinEnabled, checkedIn, useProxy int
	err := row.Scan(&site.ID, &site.Name, &site.Remark, &site.Avatar, &site.BaseURL,
		&site.Domain, &site.Adapter, &site.Account, &passwordEnc, &site.CurrencyRate,
		&site.QuotaPerUnit, &sessionEnc, &accessToken, &site.TokenType,
		&useProxy, &site.Status, &site.LastError, &checkinEnabled, &checkedIn, &site.LastCheckinDay,
		&site.LastLoginAt, &site.LastSyncAt, &site.LastLogTS, &site.CreatedAt,
		&site.UpdatedAt, &site.MetaJSON)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, sql.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	site.PasswordEnc, site.SessionEnc, site.AccessToken = passwordEnc, sessionEnc, accessToken
	site.CheckinEnabled = checkinEnabled != 0
	site.CheckedInToday = checkedIn != 0
	site.UseProxy = useProxy != 0
	return &site, nil
}

func (s *Store) SiteCountByStatus(ctx context.Context, userID int64) (map[string]int, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	rows, err := s.executor().QueryContext(ctx, `SELECT status,COUNT(*) FROM sites WHERE owner_id=$1 GROUP BY status`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var status string
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			return nil, err
		}
		out[status] = n
	}
	return out, rows.Err()
}

func (s *Store) BackupSites(ctx context.Context, userID int64) ([]map[string]any, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	sites, err := s.ListSites(ctx, userID)
	if err != nil {
		return nil, err
	}
	sort.Slice(sites, func(i, j int) bool { return sites[i].ID < sites[j].ID })
	out := make([]map[string]any, 0, len(sites))
	for _, site := range sites {
		out = append(out, map[string]any{
			"id": site.ID, "name": site.Name, "remark": site.Remark, "base_url": site.BaseURL,
			"adapter": site.Adapter, "account": site.Account, "currency_rate": site.CurrencyRate,
			"status": site.Status, "last_sync_at": site.LastSyncAt,
		})
	}
	return out, nil
}

func boolInt(v bool) int {
	if v {
		return 1
	}
	return 0
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}

var DomainOf = store.DomainOf

func (s *Store) DebugCounts(ctx context.Context) (map[string]int, error) {
	ctx, cancel := s.operationContext(ctx)
	defer cancel()
	out := map[string]int{}
	for _, table := range []string{"sites", "snapshots", "usage_records", "models", "sync_runs"} {
		var n int
		if err := s.executor().QueryRowContext(ctx, fmt.Sprintf(`SELECT COUNT(*) FROM %s`, table)).Scan(&n); err != nil {
			return nil, err
		}
		out[table] = n
	}
	return out, nil
}

// Credentials retain the existing v1 ASCII wire format in PostgreSQL TEXT.
func credentialText(b []byte) string { return string(b) }
