-- Documentation-only schema export for the multi-user roadmap.
-- Runtime migrations remain in internal/store/migrate/sqlite; do not load this file.
-- Business rows default to the initial owner (user_id = 1). P1 adds isolation.
-- Existing keys, uniqueness constraints, foreign keys and indexes are retained.

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sites (
    owner_id INTEGER NOT NULL DEFAULT 1,
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT '',
    remark TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    base_url TEXT NOT NULL,
    domain TEXT NOT NULL DEFAULT '',
    adapter TEXT NOT NULL DEFAULT 'auto',
    account TEXT NOT NULL,
    password_enc TEXT NOT NULL DEFAULT '',
    currency_rate REAL NOT NULL DEFAULT 1.0,
    quota_per_unit REAL NOT NULL DEFAULT 500000,
    session_enc TEXT NOT NULL DEFAULT '',
    access_token TEXT NOT NULL DEFAULT '',
    token_type TEXT NOT NULL DEFAULT 'Bearer',
    use_proxy INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    last_error TEXT NOT NULL DEFAULT '',
    checkin_enabled INTEGER NOT NULL DEFAULT 0,
    checked_in_today INTEGER NOT NULL DEFAULT 0,
    last_checkin_date TEXT NOT NULL DEFAULT '',
    last_login_at TEXT,
    last_sync_at TEXT,
    last_log_ts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    meta_json TEXT NOT NULL DEFAULT '{}',
    UNIQUE(base_url, account)
);
CREATE INDEX IF NOT EXISTS idx_sites_owner ON sites(owner_id);

CREATE TABLE IF NOT EXISTS user_settings (
    user_id INTEGER PRIMARY KEY,
    json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
    user_id INTEGER NOT NULL DEFAULT 1,
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    ts TEXT NOT NULL,
    balance REAL NOT NULL DEFAULT 0,
    balance_cny REAL NOT NULL DEFAULT 0,
    quota REAL NOT NULL DEFAULT 0,
    used_quota REAL NOT NULL DEFAULT 0,
    today_used REAL NOT NULL DEFAULT 0,
    today_used_cny REAL NOT NULL DEFAULT 0,
    week_used REAL NOT NULL DEFAULT 0,
    week_used_cny REAL NOT NULL DEFAULT 0,
    total_used REAL NOT NULL DEFAULT 0,
    total_used_cny REAL NOT NULL DEFAULT 0,
    request_count INTEGER NOT NULL DEFAULT 0,
    checkin_enabled INTEGER NOT NULL DEFAULT 0,
    checked_in_today INTEGER NOT NULL DEFAULT 0,
    raw_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_snapshots_site_ts ON snapshots(site_id, ts);
CREATE INDEX IF NOT EXISTS idx_snapshots_site_id ON snapshots(site_id, id);
CREATE TABLE IF NOT EXISTS usage_records (
    user_id INTEGER NOT NULL DEFAULT 1,
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    ext_id TEXT NOT NULL,
    ts INTEGER NOT NULL,
    day TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    quota REAL NOT NULL DEFAULT 0,
    cost REAL NOT NULL DEFAULT 0,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    token_name TEXT NOT NULL DEFAULT '',
    request_id TEXT NOT NULL DEFAULT '',
    raw_json TEXT NOT NULL DEFAULT '{}',
    UNIQUE(site_id, ext_id)
);
CREATE INDEX IF NOT EXISTS idx_usage_site_ts ON usage_records(site_id, ts);
CREATE INDEX IF NOT EXISTS idx_usage_site_day ON usage_records(site_id, day);
CREATE INDEX IF NOT EXISTS idx_usage_ts ON usage_records(ts);
CREATE INDEX IF NOT EXISTS idx_usage_site_req ON usage_records(site_id, request_id);
CREATE INDEX IF NOT EXISTS idx_usage_day ON usage_records(day);
CREATE INDEX IF NOT EXISTS idx_usage_model ON usage_records(model);
CREATE TABLE IF NOT EXISTS log_cursors (
    user_id INTEGER NOT NULL DEFAULT 1,
    site_id INTEGER PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
    watermark_ts INTEGER NOT NULL DEFAULT 0,
    head_ts INTEGER NOT NULL DEFAULT 0,
    backfill_done INTEGER NOT NULL DEFAULT 0,
    pending_slices_json TEXT NOT NULL DEFAULT '[]',
    cooldown_until INTEGER NOT NULL DEFAULT 0,
    consecutive_429 INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS daily_stats (
    user_id INTEGER NOT NULL DEFAULT 1,
    site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    cost REAL NOT NULL DEFAULT 0,
    cost_std REAL NOT NULL DEFAULT 0,
    requests INTEGER NOT NULL DEFAULT 0,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'logs',
    PRIMARY KEY (site_id, day)
);
CREATE INDEX IF NOT EXISTS idx_daily_day ON daily_stats(day);
CREATE TABLE IF NOT EXISTS models (
    user_id INTEGER NOT NULL DEFAULT 1,
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    model_name TEXT NOT NULL,
    base_name TEXT NOT NULL DEFAULT '',
    tag TEXT NOT NULL DEFAULT '',
    quota_type INTEGER NOT NULL DEFAULT 0,
    input_price REAL NOT NULL DEFAULT 0,
    output_price REAL NOT NULL DEFAULT 0,
    per_call_price REAL NOT NULL DEFAULT 0,
    ratio REAL NOT NULL DEFAULT 0,
    completion_ratio REAL NOT NULL DEFAULT 1,
    group_ratio REAL NOT NULL DEFAULT 1,
    raw_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    UNIQUE(site_id, model_name)
);
CREATE INDEX IF NOT EXISTS idx_models_base ON models(base_name);
CREATE TABLE IF NOT EXISTS sync_runs (
    user_id INTEGER NOT NULL DEFAULT 1,
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id INTEGER,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    finished_at TEXT,
    detail_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_runs_site ON sync_runs(site_id);
CREATE TABLE IF NOT EXISTS settings (
    user_id BIGINT NOT NULL DEFAULT 1,
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profile_days (
    user_id BIGINT NOT NULL DEFAULT 1,
    day TEXT PRIMARY KEY,
    cost REAL NOT NULL DEFAULT 0,
    expected REAL NOT NULL DEFAULT 0,
    ratio REAL NOT NULL DEFAULT 0,
    weekday INTEGER NOT NULL DEFAULT 1,
    accepted INTEGER NOT NULL DEFAULT 0,
    evaluated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_notify_binding (
 user_id INTEGER NOT NULL DEFAULT 1, channel TEXT NOT NULL CHECK(channel IN ('email','qq')),
 address TEXT NOT NULL DEFAULT '', verify_code TEXT NOT NULL DEFAULT '',
 verified_at INTEGER, created_at INTEGER NOT NULL, group_id TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(user_id,channel), UNIQUE(channel,address,group_id)
);
CREATE TABLE IF NOT EXISTS notify_challenge (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, channel TEXT NOT NULL,
 address TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, group_id TEXT NOT NULL DEFAULT '',
 expires_at INTEGER NOT NULL, used_at INTEGER, revoked_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notify_attempt_limit (
 user_id INTEGER NOT NULL DEFAULT 1,
 actor TEXT NOT NULL, window INTEGER NOT NULL, attempts INTEGER NOT NULL,
 PRIMARY KEY(user_id,actor)
);
CREATE TABLE IF NOT EXISTS notify_event (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 1, day TEXT NOT NULL,
 level TEXT NOT NULL, category TEXT NOT NULL, site_id INTEGER NOT NULL DEFAULT 0,
 payload TEXT NOT NULL, status TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL, quota_day TEXT NOT NULL,
 UNIQUE(user_id,day,level,category,site_id)
);
CREATE INDEX IF NOT EXISTS idx_notify_quota ON notify_event(user_id,quota_day,status);
CREATE TABLE IF NOT EXISTS notify_delivery (
 user_id INTEGER NOT NULL DEFAULT 1,
 id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES notify_event(id),
 channel TEXT NOT NULL, address TEXT NOT NULL, group_id TEXT NOT NULL DEFAULT '',
 binding_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '',
 reply_id TEXT NOT NULL DEFAULT '', reply_seq INTEGER NOT NULL DEFAULT 0,
 UNIQUE(event_id,channel)
);
CREATE INDEX IF NOT EXISTS idx_notify_pending ON notify_delivery(status,next_attempt);
CREATE TABLE IF NOT EXISTS notify_qq_reply (
 user_id INTEGER NOT NULL DEFAULT 1,
 address TEXT NOT NULL, group_id TEXT NOT NULL, msg_id TEXT NOT NULL,
 expires_at INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,address,group_id)
);

-- User-prefixed indexes for subsequent scoped queries.
CREATE INDEX IF NOT EXISTS idx_snapshots_site_ts_user ON snapshots(user_id, site_id, ts);
CREATE INDEX IF NOT EXISTS idx_snapshots_site_id_user ON snapshots(user_id, site_id, id);
CREATE INDEX IF NOT EXISTS idx_snapshots_ts_user ON snapshots(user_id, ts);
CREATE INDEX IF NOT EXISTS idx_usage_site_day_user ON usage_records(user_id, site_id, day);
CREATE INDEX IF NOT EXISTS idx_usage_day_user ON usage_records(user_id, day);
CREATE INDEX IF NOT EXISTS idx_usage_model_user ON usage_records(user_id, model);
CREATE INDEX IF NOT EXISTS idx_daily_day_user ON daily_stats(user_id, day);
CREATE INDEX IF NOT EXISTS idx_daily_site_day_user ON daily_stats(user_id, site_id, day);
CREATE INDEX IF NOT EXISTS idx_models_base_user ON models(user_id, base_name);
CREATE INDEX IF NOT EXISTS idx_models_site_user ON models(user_id, site_id, model_name);
CREATE INDEX IF NOT EXISTS idx_sync_runs_started_user ON sync_runs(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_runs_site_user ON sync_runs(user_id, site_id);
CREATE INDEX IF NOT EXISTS idx_sync_runs_id_user ON sync_runs(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_notify_pending_user ON notify_delivery(user_id, status,next_attempt);
CREATE INDEX IF NOT EXISTS idx_sites_user ON sites(owner_id, base_url, account);
CREATE INDEX IF NOT EXISTS idx_log_cursors_user ON log_cursors(user_id, site_id);
CREATE INDEX IF NOT EXISTS idx_settings_user ON settings(user_id, key);
CREATE INDEX IF NOT EXISTS idx_profile_days_user ON profile_days(user_id, day);
CREATE INDEX IF NOT EXISTS idx_user_notify_binding_user ON user_notify_binding(user_id, channel);
CREATE INDEX IF NOT EXISTS idx_notify_challenge_user ON notify_challenge(user_id, channel, expires_at);
CREATE INDEX IF NOT EXISTS idx_notify_attempt_limit_user ON notify_attempt_limit(user_id, actor);
CREATE INDEX IF NOT EXISTS idx_notify_qq_reply_user ON notify_qq_reply(user_id, address, group_id);

CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);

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
