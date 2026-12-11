-- Registration challenges have no user until verification succeeds.
CREATE TABLE IF NOT EXISTS registration_challenge (
 id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_registration_email ON registration_challenge(email);
-- Keep registration identity even when the notification binding is removed.
CREATE TABLE IF NOT EXISTS user_registration_email (
 email TEXT PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
);
