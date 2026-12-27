package storage

import (
	"database/sql"
	"time"
)

// StoredIntegration represents an app launcher API integration persisted in SQLite.
// SecretEnc is encrypted at rest using AES-256-GCM (internal/crypto.Vault).
type StoredIntegration struct {
	AppID     string    `json:"app_id"`
	Preset    string    `json:"preset"`
	URL       string    `json:"url"`
	Username  string    `json:"username,omitempty"`
	SecretEnc string    `json:"secret_enc,omitempty"`
	Extra     string    `json:"extra,omitempty"`
	Enabled   bool      `json:"enabled"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (db *DB) ListIntegrations() ([]StoredIntegration, error) {
	rows, err := db.conn.Query(`
		SELECT app_id, preset, url, username, secret_enc, extra, enabled, updated_at
		FROM app_integrations ORDER BY app_id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []StoredIntegration
	for rows.Next() {
		var it StoredIntegration
		var enabled int
		if err := rows.Scan(&it.AppID, &it.Preset, &it.URL, &it.Username, &it.SecretEnc, &it.Extra, &enabled, &it.UpdatedAt); err != nil {
			return nil, err
		}
		it.Enabled = enabled == 1
		list = append(list, it)
	}
	if list == nil {
		list = []StoredIntegration{}
	}
	return list, rows.Err()
}

func (db *DB) GetIntegration(appID string) (*StoredIntegration, error) {
	var it StoredIntegration
	var enabled int
	err := db.conn.QueryRow(`
		SELECT app_id, preset, url, username, secret_enc, extra, enabled, updated_at
		FROM app_integrations WHERE app_id = ?
	`, appID).Scan(&it.AppID, &it.Preset, &it.URL, &it.Username, &it.SecretEnc, &it.Extra, &enabled, &it.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	it.Enabled = enabled == 1
	return &it, nil
}

func (db *DB) UpsertIntegration(it StoredIntegration) error {
	enabled := 0
	if it.Enabled {
		enabled = 1
	}
	_, err := db.conn.Exec(`
		INSERT INTO app_integrations (app_id, preset, url, username, secret_enc, extra, enabled, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(app_id) DO UPDATE SET
			preset = excluded.preset,
			url = excluded.url,
			username = excluded.username,
			secret_enc = excluded.secret_enc,
			extra = excluded.extra,
			enabled = excluded.enabled,
			updated_at = CURRENT_TIMESTAMP
	`, it.AppID, it.Preset, it.URL, it.Username, it.SecretEnc, it.Extra, enabled)
	return err
}

func (db *DB) DeleteIntegration(appID string) error {
	_, err := db.conn.Exec(`DELETE FROM app_integrations WHERE app_id = ?`, appID)
	return err
}
