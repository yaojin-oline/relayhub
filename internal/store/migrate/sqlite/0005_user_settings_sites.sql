ALTER TABLE sites ADD COLUMN owner_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX idx_sites_owner ON sites(owner_id);

CREATE TABLE user_settings (
    user_id INTEGER PRIMARY KEY,
    json TEXT NOT NULL
);
