CREATE TABLE IF NOT EXISTS installs (
  id TEXT PRIMARY KEY, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  version TEXT, os TEXT, arch TEXT,
  site_total INTEGER DEFAULT 0, site_ok INTEGER DEFAULT 0, site_err INTEGER DEFAULT 0,
  adapters_json TEXT DEFAULT '{}', features_json TEXT DEFAULT '{}',
  db_bucket TEXT, sync_ok_bucket TEXT, first_sync_bucket TEXT, uptime_days_bucket TEXT,
  country TEXT, beat_count INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS daily_active (
  day TEXT, install_id TEXT, PRIMARY KEY(day, install_id)
);
CREATE INDEX IF NOT EXISTS daily_active_install ON daily_active(install_id, day);
CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
);
