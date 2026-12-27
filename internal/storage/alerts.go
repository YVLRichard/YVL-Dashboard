package storage

import (
	"database/sql"
	"time"

	"pulseglass/internal/models"
)

func (db *DB) ListNotificationChannels() ([]models.NotificationChannel, error) {
	rows, err := db.conn.Query(`
		SELECT id, name, type, config_json, enabled, created_at
		FROM notification_channels ORDER BY created_at ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.NotificationChannel
	for rows.Next() {
		var c models.NotificationChannel
		var enabled int
		if err := rows.Scan(&c.ID, &c.Name, &c.Type, &c.ConfigJSON, &enabled, &c.CreatedAt); err != nil {
			return nil, err
		}
		c.Enabled = enabled == 1
		list = append(list, c)
	}
	if list == nil {
		list = []models.NotificationChannel{}
	}
	return list, rows.Err()
}

func (db *DB) GetNotificationChannel(id string) (*models.NotificationChannel, error) {
	var c models.NotificationChannel
	var enabled int
	err := db.conn.QueryRow(`
		SELECT id, name, type, config_json, enabled, created_at
		FROM notification_channels WHERE id = ?
	`, id).Scan(&c.ID, &c.Name, &c.Type, &c.ConfigJSON, &enabled, &c.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	c.Enabled = enabled == 1
	return &c, nil
}

func (db *DB) CreateNotificationChannel(c models.NotificationChannel) error {
	enabled := 0
	if c.Enabled {
		enabled = 1
	}
	_, err := db.conn.Exec(`
		INSERT INTO notification_channels (id, name, type, config_json, enabled)
		VALUES (?, ?, ?, ?, ?)
	`, c.ID, c.Name, c.Type, c.ConfigJSON, enabled)
	return err
}

func (db *DB) DeleteNotificationChannel(id string) error {
	_, err := db.conn.Exec(`DELETE FROM notification_channels WHERE id = ?`, id)
	return err
}

func (db *DB) ListAlertRules() ([]models.AlertRule, error) {
	rows, err := db.conn.Query(`
		SELECT id, name, node_id, metric, threshold, duration_sec, channel_id, enabled, last_triggered, created_at
		FROM alert_rules ORDER BY created_at ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.AlertRule
	for rows.Next() {
		var r models.AlertRule
		var enabled int
		var lastTrig sql.NullTime
		if err := rows.Scan(&r.ID, &r.Name, &r.NodeID, &r.Metric, &r.Threshold, &r.DurationSec, &r.ChannelID, &enabled, &lastTrig, &r.CreatedAt); err != nil {
			return nil, err
		}
		r.Enabled = enabled == 1
		if lastTrig.Valid {
			t := lastTrig.Time
			r.LastTriggered = &t
		}
		list = append(list, r)
	}
	if list == nil {
		list = []models.AlertRule{}
	}
	return list, rows.Err()
}

func (db *DB) CreateAlertRule(r models.AlertRule) error {
	enabled := 0
	if r.Enabled {
		enabled = 1
	}
	_, err := db.conn.Exec(`
		INSERT INTO alert_rules (id, name, node_id, metric, threshold, duration_sec, channel_id, enabled)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`, r.ID, r.Name, r.NodeID, r.Metric, r.Threshold, r.DurationSec, r.ChannelID, enabled)
	return err
}

func (db *DB) DeleteAlertRule(id string) error {
	_, err := db.conn.Exec(`DELETE FROM alert_rules WHERE id = ?`, id)
	return err
}

func (db *DB) MarkAlertRuleTriggered(id string, at time.Time) error {
	_, err := db.conn.Exec(`UPDATE alert_rules SET last_triggered = ? WHERE id = ?`, at.UTC(), id)
	return err
}

func (db *DB) InsertAlertEvent(ruleID, nodeID, severity, message string) error {
	_, err := db.conn.Exec(`
		INSERT INTO alert_events (rule_id, node_id, severity, message)
		VALUES (?, ?, ?, ?)
	`, ruleID, nodeID, severity, message)
	return err
}

func (db *DB) ListAlertEvents(limit int) ([]models.AlertEvent, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := db.conn.Query(`
		SELECT id, COALESCE(rule_id, ''), node_id, severity, message, triggered_at
		FROM alert_events ORDER BY triggered_at DESC LIMIT ?
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.AlertEvent
	for rows.Next() {
		var e models.AlertEvent
		if err := rows.Scan(&e.ID, &e.RuleID, &e.NodeID, &e.Severity, &e.Message, &e.TriggeredAt); err != nil {
			return nil, err
		}
		list = append(list, e)
	}
	if list == nil {
		list = []models.AlertEvent{}
	}
	return list, rows.Err()
}

func (db *DB) PurgeOldAlertEvents(retentionDays int) error {
	if retentionDays < 1 {
		retentionDays = 30
	}
	cutoff := time.Now().UTC().Add(-time.Duration(retentionDays) * 24 * time.Hour)
	_, err := db.conn.Exec(`DELETE FROM alert_events WHERE triggered_at < ?`, cutoff)
	return err
}
