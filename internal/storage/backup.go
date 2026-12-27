package storage

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"pulseglass/internal/models"
)

type BackupNode struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Hostname       string `json:"hostname"`
	IPLAN          string `json:"ip_lan"`
	IPWAN          string `json:"ip_wan"`
	OS             string `json:"os"`
	Kernel         string `json:"kernel"`
	IsLocal        bool   `json:"is_local"`
	AgentTokenHash string `json:"agent_token_hash,omitempty"`
}

type BackupMaintenanceConfig struct {
	NodeID     string `json:"node_id"`
	SSHHost    string `json:"ssh_host"`
	SSHPort    int    `json:"ssh_port"`
	SSHUser    string `json:"ssh_user"`
	SSHHostKey string `json:"ssh_host_key,omitempty"`
}

type BackupSSHKey struct {
	PrivateSeedB64 string `json:"private_seed_b64"`
	PublicKey      string `json:"public_key"`
}

type BackupPayload struct {
	Version              int                         `json:"version"`
	ExportedAt           time.Time                   `json:"exported_at"`
	AppSettings          models.AppSettings          `json:"app_settings"`
	Nodes                []BackupNode                `json:"nodes"`
	MonitoredServices    []models.MonitoredService   `json:"monitored_services"`
	NotificationChannels []models.NotificationChannel `json:"notification_channels"`
	AlertRules           []models.AlertRule          `json:"alert_rules"`
	MaintenanceConfigs   []BackupMaintenanceConfig   `json:"maintenance_configs"`
	MaintenanceSSHKey    *BackupSSHKey               `json:"maintenance_ssh_key,omitempty"`
}

type BackupRestoreSummary struct {
	Nodes                int  `json:"nodes"`
	MonitoredServices    int  `json:"monitored_services"`
	NotificationChannels int  `json:"notification_channels"`
	AlertRules           int  `json:"alert_rules"`
	MaintenanceConfigs   int  `json:"maintenance_configs"`
	SSHKeyRestored       bool `json:"ssh_key_restored"`
}

func (db *DB) ExportBackupData() (*BackupPayload, error) {
	settings, err := db.GetAppSettings()
	if err != nil {
		return nil, fmt.Errorf("export settings: %w", err)
	}

	nodes, err := db.listBackupNodes()
	if err != nil {
		return nil, fmt.Errorf("export nodes: %w", err)
	}

	services, err := db.ListServices()
	if err != nil {
		return nil, fmt.Errorf("export services: %w", err)
	}

	channels, err := db.ListNotificationChannels()
	if err != nil {
		return nil, fmt.Errorf("export channels: %w", err)
	}

	rules, err := db.ListAlertRules()
	if err != nil {
		return nil, fmt.Errorf("export alert rules: %w", err)
	}

	maintMap, err := db.ListMaintenanceConfigs()
	if err != nil {
		return nil, fmt.Errorf("export maintenance configs: %w", err)
	}
	maintList := make([]BackupMaintenanceConfig, 0, len(maintMap))
	for _, c := range maintMap {
		maintList = append(maintList, BackupMaintenanceConfig{
			NodeID:     c.NodeID,
			SSHHost:    c.SSHHost,
			SSHPort:    c.SSHPort,
			SSHUser:    c.SSHUser,
			SSHHostKey: c.SSHHostKey,
		})
	}

	return &BackupPayload{
		Version:              1,
		ExportedAt:           time.Now().UTC(),
		AppSettings:          settings,
		Nodes:                nodes,
		MonitoredServices:    services,
		NotificationChannels: channels,
		AlertRules:           rules,
		MaintenanceConfigs:   maintList,
	}, nil
}

func (db *DB) listBackupNodes() ([]BackupNode, error) {
	rows, err := db.conn.Query(`
		SELECT id, name, hostname, ip_lan, ip_wan, os, kernel, is_local, COALESCE(agent_token_hash, '')
		FROM nodes ORDER BY is_local DESC, created_at ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var nodes []BackupNode
	for rows.Next() {
		var n BackupNode
		var isLocal int
		if err := rows.Scan(&n.ID, &n.Name, &n.Hostname, &n.IPLAN, &n.IPWAN, &n.OS, &n.Kernel, &isLocal, &n.AgentTokenHash); err != nil {
			return nil, err
		}
		n.IsLocal = isLocal == 1
		nodes = append(nodes, n)
	}
	if nodes == nil {
		nodes = []BackupNode{}
	}
	return nodes, rows.Err()
}

func (db *DB) RestoreBackupData(payload *BackupPayload) (*BackupRestoreSummary, error) {
	tx, err := db.conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	summary := &BackupRestoreSummary{}

	// 1. Settings
	rawSettings, err := json.Marshal(payload.AppSettings)
	if err != nil {
		return nil, fmt.Errorf("marshal settings: %w", err)
	}
	if _, err := tx.Exec(`
		INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
	`, appSettingsKey, string(rawSettings)); err != nil {
		return nil, fmt.Errorf("restore settings: %w", err)
	}

	// 2. Nodes (upsert backed-up nodes, remove non-local nodes absent from backup)
	keepNodeIDs := make(map[string]bool, len(payload.Nodes))
	for _, n := range payload.Nodes {
		id := strings.TrimSpace(n.ID)
		name := strings.TrimSpace(n.Name)
		if id == "" || name == "" {
			continue
		}
		isLocal := 0
		if n.IsLocal {
			isLocal = 1
		}
		if _, err := tx.Exec(`
			INSERT INTO nodes (id, name, hostname, ip_lan, ip_wan, os, kernel, is_local, agent_token_hash, status)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, ''), 'offline')
			ON CONFLICT(id) DO UPDATE SET
				name = excluded.name,
				hostname = excluded.hostname,
				ip_lan = excluded.ip_lan,
				ip_wan = excluded.ip_wan,
				os = excluded.os,
				kernel = excluded.kernel,
				is_local = excluded.is_local,
				agent_token_hash = COALESCE(excluded.agent_token_hash, nodes.agent_token_hash)
		`, id, name, n.Hostname, n.IPLAN, n.IPWAN, n.OS, n.Kernel, isLocal, n.AgentTokenHash); err != nil {
			return nil, fmt.Errorf("restore node %s: %w", id, err)
		}
		keepNodeIDs[id] = true
		summary.Nodes++
	}
	if err := deleteUnlistedIDs(tx, "nodes", "is_local = 0", keepNodeIDs); err != nil {
		return nil, fmt.Errorf("prune nodes: %w", err)
	}

	// Collect all existing node IDs in DB (including local) so maintenance_configs FK is guaranteed
	existingNodes := make(map[string]bool)
	rows, err := tx.Query(`SELECT id FROM nodes`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		existingNodes[id] = true
	}
	rows.Close()

	// 3. Monitored services
	keepSvcIDs := make(map[string]bool, len(payload.MonitoredServices))
	for _, s := range payload.MonitoredServices {
		id := strings.TrimSpace(s.ID)
		name := strings.TrimSpace(s.Name)
		target := strings.TrimSpace(s.Target)
		if id == "" || name == "" || target == "" {
			continue
		}
		if s.Type != "http" && s.Type != "tcp" {
			continue
		}
		interval := s.IntervalSec
		if interval < 5 {
			interval = 30
		}
		enabled := 0
		if s.Enabled {
			enabled = 1
		}
		scope := s.Scope
		if scope != "external" {
			scope = "internal"
		}
		if _, err := tx.Exec(`
			INSERT INTO monitored_services (id, name, type, target, scope, interval_sec, enabled)
			VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				name = excluded.name,
				type = excluded.type,
				target = excluded.target,
				scope = excluded.scope,
				interval_sec = excluded.interval_sec,
				enabled = excluded.enabled
		`, id, name, s.Type, target, scope, interval, enabled); err != nil {
			return nil, fmt.Errorf("restore service %s: %w", id, err)
		}
		keepSvcIDs[id] = true
		summary.MonitoredServices++
	}
	if err := deleteUnlistedIDs(tx, "monitored_services", "", keepSvcIDs); err != nil {
		return nil, fmt.Errorf("prune services: %w", err)
	}

	// 4. Notification channels
	keepChanIDs := make(map[string]bool, len(payload.NotificationChannels))
	for _, c := range payload.NotificationChannels {
		id := strings.TrimSpace(c.ID)
		name := strings.TrimSpace(c.Name)
		if id == "" || name == "" {
			continue
		}
		enabled := 0
		if c.Enabled {
			enabled = 1
		}
		if _, err := tx.Exec(`
			INSERT INTO notification_channels (id, name, type, config_json, enabled)
			VALUES (?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				name = excluded.name,
				type = excluded.type,
				config_json = excluded.config_json,
				enabled = excluded.enabled
		`, id, name, c.Type, c.ConfigJSON, enabled); err != nil {
			return nil, fmt.Errorf("restore channel %s: %w", id, err)
		}
		keepChanIDs[id] = true
		summary.NotificationChannels++
	}
	if err := deleteUnlistedIDs(tx, "notification_channels", "", keepChanIDs); err != nil {
		return nil, fmt.Errorf("prune channels: %w", err)
	}

	// 5. Alert rules
	if _, err := tx.Exec(`DELETE FROM alert_rules`); err != nil {
		return nil, fmt.Errorf("clear alert rules: %w", err)
	}
	for _, r := range payload.AlertRules {
		id := strings.TrimSpace(r.ID)
		name := strings.TrimSpace(r.Name)
		if id == "" || name == "" || !keepChanIDs[r.ChannelID] {
			continue
		}
		switch r.Metric {
		case "cpu", "ram", "disk", "temp", "offline":
		default:
			continue
		}
		enabled := 0
		if r.Enabled {
			enabled = 1
		}
		nodeID := strings.TrimSpace(r.NodeID)
		if nodeID == "" {
			nodeID = "*"
		}
		if _, err := tx.Exec(`
			INSERT INTO alert_rules (id, name, node_id, metric, threshold, duration_sec, channel_id, enabled)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		`, id, name, nodeID, r.Metric, r.Threshold, r.DurationSec, r.ChannelID, enabled); err != nil {
			return nil, fmt.Errorf("restore alert rule %s: %w", id, err)
		}
		summary.AlertRules++
	}

	// 6. Maintenance SSH configs
	if _, err := tx.Exec(`DELETE FROM maintenance_configs`); err != nil {
		return nil, fmt.Errorf("clear maintenance configs: %w", err)
	}
	for _, m := range payload.MaintenanceConfigs {
		nodeID := strings.TrimSpace(m.NodeID)
		sshHost := strings.TrimSpace(m.SSHHost)
		sshUser := strings.TrimSpace(m.SSHUser)
		if nodeID == "" || sshHost == "" || sshUser == "" || !existingNodes[nodeID] {
			continue
		}
		port := m.SSHPort
		if port <= 0 || port > 65535 {
			port = 22
		}
		if _, err := tx.Exec(`
			INSERT INTO maintenance_configs (node_id, ssh_host, ssh_port, ssh_user, ssh_host_key, updated_at)
			VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		`, nodeID, sshHost, port, sshUser, m.SSHHostKey); err != nil {
			return nil, fmt.Errorf("restore maintenance config %s: %w", nodeID, err)
		}
		summary.MaintenanceConfigs++
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return summary, nil
}

func deleteUnlistedIDs(tx *sql.Tx, table, extraWhere string, keep map[string]bool) error {
	query := "SELECT id FROM " + table
	if extraWhere != "" {
		query += " WHERE " + extraWhere
	}
	rows, err := tx.Query(query)
	if err != nil {
		return err
	}
	var toDelete []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		if !keep[id] {
			toDelete = append(toDelete, id)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, id := range toDelete {
		if _, err := tx.Exec("DELETE FROM "+table+" WHERE id = ?", id); err != nil {
			return err
		}
	}
	return nil
}
