package storage

import (
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"pulseglass/internal/models"
)

func (db *DB) GetRawSetting(key string) (string, error) {
	var val string
	err := db.conn.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&val)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return val, err
}

func (db *DB) SetRawSetting(key, val string) error {
	_, err := db.conn.Exec(`
		INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
	`, key, val)
	return err
}

func (db *DB) SaveMaintenanceConfig(cfg models.MaintenanceConfig) error {
	if cfg.SSHPort <= 0 {
		cfg.SSHPort = 22
	}
	_, err := db.conn.Exec(`
		INSERT INTO maintenance_configs (node_id, ssh_host, ssh_port, ssh_user, ssh_host_key, updated_at)
		VALUES (?, ?, ?, ?, '', CURRENT_TIMESTAMP)
		ON CONFLICT(node_id) DO UPDATE SET
			ssh_host = excluded.ssh_host,
			ssh_port = excluded.ssh_port,
			ssh_user = excluded.ssh_user,
			ssh_host_key = CASE
				WHEN maintenance_configs.ssh_host != excluded.ssh_host OR maintenance_configs.ssh_port != excluded.ssh_port
				THEN ''
				ELSE maintenance_configs.ssh_host_key
			END,
			updated_at = CURRENT_TIMESTAMP
	`, cfg.NodeID, cfg.SSHHost, cfg.SSHPort, cfg.SSHUser)
	return err
}

func (db *DB) SaveMaintenanceHostKey(nodeID, fingerprint string) error {
	_, err := db.conn.Exec(`
		UPDATE maintenance_configs SET ssh_host_key = ?, updated_at = CURRENT_TIMESTAMP WHERE node_id = ?
	`, fingerprint, nodeID)
	return err
}

func (db *DB) GetMaintenanceConfig(nodeID string) (*models.MaintenanceConfig, error) {
	var c models.MaintenanceConfig
	err := db.conn.QueryRow(`
		SELECT node_id, ssh_host, ssh_port, ssh_user, COALESCE(ssh_host_key, '') FROM maintenance_configs WHERE node_id = ?
	`, nodeID).Scan(&c.NodeID, &c.SSHHost, &c.SSHPort, &c.SSHUser, &c.SSHHostKey)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (db *DB) ListMaintenanceConfigs() (map[string]models.MaintenanceConfig, error) {
	rows, err := db.conn.Query(`SELECT node_id, ssh_host, ssh_port, ssh_user, COALESCE(ssh_host_key, '') FROM maintenance_configs`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make(map[string]models.MaintenanceConfig)
	for rows.Next() {
		var c models.MaintenanceConfig
		if err := rows.Scan(&c.NodeID, &c.SSHHost, &c.SSHPort, &c.SSHUser, &c.SSHHostKey); err != nil {
			return nil, err
		}
		res[c.NodeID] = c
	}
	return res, rows.Err()
}

func (db *DB) SaveMaintenanceStatus(st models.NodeMaintenanceStatus) error {
	pkgsJSON, err := json.Marshal(st.Packages)
	if err != nil {
		pkgsJSON = []byte("[]")
	}
	reboot := 0
	if st.RebootRequired {
		reboot = 1
	}
	now := time.Now().UTC()
	_, err = db.conn.Exec(`
		INSERT INTO maintenance_status (
			node_id, os_info, total_updates, security_updates, reboot_required, reboot_reason, packages_json, last_error, last_checked
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(node_id) DO UPDATE SET
			os_info = excluded.os_info,
			total_updates = excluded.total_updates,
			security_updates = excluded.security_updates,
			reboot_required = excluded.reboot_required,
			reboot_reason = excluded.reboot_reason,
			packages_json = excluded.packages_json,
			last_error = excluded.last_error,
			last_checked = excluded.last_checked
	`, st.NodeID, st.OS, st.TotalUpdates, st.SecurityUpdates, reboot, st.RebootReason, string(pkgsJSON), st.LastError, now)
	return err
}

func (db *DB) ListMaintenanceStatuses() (map[string]models.NodeMaintenanceStatus, error) {
	rows, err := db.conn.Query(`
		SELECT node_id, os_info, total_updates, security_updates, reboot_required, COALESCE(reboot_reason, ''), packages_json, last_error, last_checked
		FROM maintenance_status
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make(map[string]models.NodeMaintenanceStatus)
	for rows.Next() {
		var st models.NodeMaintenanceStatus
		var reboot int
		var pkgsRaw string
		var lastChecked sql.NullTime
		if err := rows.Scan(&st.NodeID, &st.OS, &st.TotalUpdates, &st.SecurityUpdates, &reboot, &st.RebootReason, &pkgsRaw, &st.LastError, &lastChecked); err != nil {
			return nil, err
		}
		st.RebootRequired = reboot == 1
		if lastChecked.Valid {
			t := lastChecked.Time
			st.LastChecked = &t
		}
		_ = json.Unmarshal([]byte(pkgsRaw), &st.Packages)
		if st.Packages == nil {
			st.Packages = []models.PackageUpdate{}
		}
		res[st.NodeID] = st
	}
	return res, rows.Err()
}

func (db *DB) CreateMaintenanceJob(j models.MaintenanceJob) error {
	_, err := db.conn.Exec(`
		INSERT INTO maintenance_jobs (id, node_id, node_name, status, output, started_at)
		VALUES (?, ?, ?, ?, ?, ?)
	`, j.ID, j.NodeID, j.NodeName, j.Status, j.Output, j.StartedAt.UTC())
	return err
}

func (db *DB) FinishMaintenanceJob(id, status, output string) error {
	_, err := db.conn.Exec(`
		UPDATE maintenance_jobs SET status = ?, output = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ?
	`, status, output, id)
	return err
}

func (db *DB) ListMaintenanceJobs(limit int) ([]models.MaintenanceJob, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	rows, err := db.conn.Query(`
		SELECT id, node_id, node_name, status, output, started_at, finished_at
		FROM maintenance_jobs ORDER BY started_at DESC LIMIT ?
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.MaintenanceJob
	for rows.Next() {
		var j models.MaintenanceJob
		var fin sql.NullTime
		if err := rows.Scan(&j.ID, &j.NodeID, &j.NodeName, &j.Status, &j.Output, &j.StartedAt, &fin); err != nil {
			return nil, err
		}
		if fin.Valid {
			t := fin.Time
			j.FinishedAt = &t
		}
		list = append(list, j)
	}
	if list == nil {
		list = []models.MaintenanceJob{}
	}
	return list, rows.Err()
}

func (db *DB) PurgeOldMaintenanceJobs(retentionDays int) error {
	if retentionDays < 1 {
		retentionDays = 30
	}
	cutoff := time.Now().UTC().Add(-time.Duration(retentionDays) * 24 * time.Hour)
	_, err := db.conn.Exec(`DELETE FROM maintenance_jobs WHERE started_at < ?`, cutoff)
	return err
}
