ALTER TABLE snapshots ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE usage_records ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE daily_stats ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sync_runs ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE log_cursors ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE models ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;

-- Existing site history follows the site's owner; runs without a site remain
-- assigned to the initial owner. Site IDs and their existing keys are global.
UPDATE snapshots SET user_id=COALESCE((SELECT owner_id FROM sites WHERE id=snapshots.site_id),1);
UPDATE usage_records SET user_id=COALESCE((SELECT owner_id FROM sites WHERE id=usage_records.site_id),1);
UPDATE daily_stats SET user_id=COALESCE((SELECT owner_id FROM sites WHERE id=daily_stats.site_id),1);
UPDATE sync_runs SET user_id=COALESCE((SELECT owner_id FROM sites WHERE id=sync_runs.site_id),1);
UPDATE log_cursors SET user_id=COALESCE((SELECT owner_id FROM sites WHERE id=log_cursors.site_id),1);
UPDATE models SET user_id=COALESCE((SELECT owner_id FROM sites WHERE id=models.site_id),1);

CREATE INDEX idx_snapshots_site_ts_user ON snapshots(user_id, site_id, ts);
CREATE INDEX idx_snapshots_site_id_user ON snapshots(user_id, site_id, id);
CREATE INDEX idx_snapshots_ts_user ON snapshots(user_id, ts);
CREATE INDEX idx_usage_site_ts_user ON usage_records(user_id, site_id, ts);
CREATE INDEX idx_usage_site_day_user ON usage_records(user_id, site_id, day);
CREATE INDEX idx_usage_ts_user ON usage_records(user_id, ts);
CREATE INDEX idx_usage_site_req_user ON usage_records(user_id, site_id, request_id);
CREATE INDEX idx_usage_day_user ON usage_records(user_id, day);
CREATE INDEX idx_usage_model_user ON usage_records(user_id, model);
CREATE INDEX idx_daily_day_user ON daily_stats(user_id, day);
CREATE INDEX idx_daily_site_day_user ON daily_stats(user_id, site_id, day);
CREATE INDEX idx_models_base_user ON models(user_id, base_name);
CREATE INDEX idx_models_site_user ON models(user_id, site_id, model_name);
CREATE INDEX idx_sync_runs_started_user ON sync_runs(user_id, started_at DESC);
CREATE INDEX idx_sync_runs_site_user ON sync_runs(user_id, site_id);
CREATE INDEX idx_sync_runs_id_user ON sync_runs(user_id, id DESC);
CREATE INDEX idx_log_cursors_user ON log_cursors(user_id, site_id);
