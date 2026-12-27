package storage

import (
	"database/sql"
	"encoding/json"
	"errors"

	"pulseglass/internal/models"
)

const appSettingsKey = "app_settings"

func DefaultAppSettings() models.AppSettings {
	return models.AppSettings{
		Title:               "PulseGlass",
		LogoURL:             "",
		Theme:               "aurora",
		BackgroundMode:             "gradient",
		BackgroundURL:              "",
		BackgroundAnimation:        "none",
		BackgroundAnimationOpacity: 0.75,
		BackgroundAnimationColor:   "",
		BackgroundAnimationSpeed:   1.0,
		BackgroundAnimationDensity: 1.0,
		AccentColor:                "cyan",
		CardBlur:                   18,
		CardOpacity:                0.52,
		TileStyles:                 map[string]models.TileStyle{},
		TempUnit:                   "C",
		NetUnit:                    "bps",
		WeatherCity:                "Paris",
		RefreshSec:                 1,
		RetentionDays:              7,
		HiddenWidgets:              []string{},
		Layout:                     map[string]any{},
		DashboardTabs:              []models.DashboardTab{},
		LauncherApps:               []models.LauncherApp{},
		LauncherCategories:         []models.LauncherCategory{},
		AutoBackupEnabled:          true,
		AutoBackupIntervalHours:    24,
		AutoBackupRetention:        7,
	}
}

func (db *DB) GetAppSettings() (models.AppSettings, error) {
	def := DefaultAppSettings()
	var raw string
	err := db.conn.QueryRow(`SELECT value FROM settings WHERE key = ?`, appSettingsKey).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return def, nil
	}
	if err != nil {
		return def, err
	}
	if err := json.Unmarshal([]byte(raw), &def); err != nil {
		return DefaultAppSettings(), nil
	}
	if def.HiddenWidgets == nil {
		def.HiddenWidgets = []string{}
	}
	if def.Layout == nil {
		def.Layout = map[string]any{}
	}
	if def.LauncherApps == nil {
		def.LauncherApps = []models.LauncherApp{}
	}
	if def.LauncherCategories == nil {
		def.LauncherCategories = []models.LauncherCategory{}
	}
	return def, nil
}

func (db *DB) SaveAppSettings(s models.AppSettings) error {
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	_, err = db.conn.Exec(`
		INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
	`, appSettingsKey, string(raw))
	return err
}
