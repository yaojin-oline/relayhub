package sqlite

import (
	"database/sql"
	"encoding/json"
	"errors"
	"relayhub/internal/model"
)

func (s *Store) GetSettings() (model.Settings, error) {
	settings := model.DefaultSettings()
	var raw string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key='app_settings'`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return settings, s.SaveSettings(settings)
	}
	if err != nil {
		return settings, err
	}
	if err := json.Unmarshal([]byte(raw), &settings); err != nil {
		return settings, err
	}
	if settings.SyncConcurrency <= 0 {
		settings.SyncConcurrency = 4
	}
	if settings.RequestTimeout <= 0 {
		settings.RequestTimeout = 30
	}
	if settings.LogBackfillDays <= 0 {
		settings.LogBackfillDays = 30
	} else if settings.LogBackfillDays > 365 {
		settings.LogBackfillDays = 365
	}
	if settings.LogPageSize <= 0 {
		settings.LogPageSize = 100
	} else if settings.LogPageSize > 1000 {
		settings.LogPageSize = 1000
	}
	if settings.MaxPagesPerSync <= 0 {
		settings.MaxPagesPerSync = 5
	} else if settings.MaxPagesPerSync > 100 {
		settings.MaxPagesPerSync = 100
	}
	if settings.ProfileThreshold <= 0 {
		settings.ProfileThreshold = 1.5
	}
	if settings.ProfileMinSamples <= 0 {
		settings.ProfileMinSamples = 3
	}
	if settings.CaptchaTimeout <= 0 {
		settings.CaptchaTimeout = 120
	}
	if settings.SyncIntervalMinutes <= 0 {
		settings.SyncIntervalMinutes = 5
	}
	settings.ModelSquareIntervalMinutes = settings.ModelSquareInterval()
	settings.NormalizeNotifications()
	return settings, nil
}

func (s *Store) SaveSettings(settings model.Settings) error {
	settings.NormalizeNotifications()
	settings.SMTPPassword = ""
	settings.QQBotSecret = ""
	b, err := json.Marshal(settings)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(
		`INSERT INTO settings(key,value) VALUES('app_settings',?)
		 ON CONFLICT(key) DO UPDATE SET value=excluded.value`, string(b))
	return err
}

func (s *Store) GetKV(key string) (string, bool) {
	var value string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key=?`, key).Scan(&value)
	if err != nil {
		return "", false
	}
	return value, true
}

func (s *Store) SetKV(key, value string) error {
	_, err := s.db.Exec(
		`INSERT INTO settings(key,value) VALUES(?,?)
		 ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, value)
	return err
}
