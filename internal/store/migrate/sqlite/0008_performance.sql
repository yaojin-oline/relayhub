-- Composite indexes for scoped filters and stable pagination.
CREATE INDEX IF NOT EXISTS idx_sites_owner_id ON sites(owner_id, id);
CREATE INDEX IF NOT EXISTS idx_sites_owner_status ON sites(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_usage_user_order ON usage_records(user_id, ts DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_usage_user_site_order ON usage_records(user_id, site_id, ts DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_usage_user_fingerprint ON usage_records(user_id, site_id, request_id, ts, model, quota, prompt_tokens, completion_tokens) WHERE request_id<>'';
CREATE INDEX IF NOT EXISTS idx_notify_user_dedupe ON notify_event(user_id, level, category, site_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notify_user_channel_status ON notify_delivery(user_id, channel, status);
-- Global delivery dispatch deliberately spans users (idx_notify_pending).
CREATE INDEX IF NOT EXISTS idx_models_user_name ON models(user_id, model_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry_value ON auth_sessions(julianday(expires_at));
DROP INDEX IF EXISTS idx_usage_ts_user;
DROP INDEX IF EXISTS idx_usage_site_ts_user;
DROP INDEX IF EXISTS idx_usage_site_req_user;
