package storage

import (
	"math"
	"time"

	"pulseglass/internal/models"
)

func (db *DB) ListServices() ([]models.MonitoredService, error) {
	rows, err := db.conn.Query(`
		SELECT id, name, type, target, COALESCE(NULLIF(scope, ''), 'internal'), interval_sec, enabled, created_at
		FROM monitored_services ORDER BY created_at ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []models.MonitoredService
	for rows.Next() {
		var s models.MonitoredService
		var enabled int
		if err := rows.Scan(&s.ID, &s.Name, &s.Type, &s.Target, &s.Scope, &s.IntervalSec, &enabled, &s.CreatedAt); err != nil {
			return nil, err
		}
		if s.Scope != "external" {
			s.Scope = "internal"
		}
		s.Enabled = enabled == 1
		list = append(list, s)
	}
	if list == nil {
		list = []models.MonitoredService{}
	}
	return list, rows.Err()
}

func (db *DB) CreateService(s models.MonitoredService) error {
	enabled := 0
	if s.Enabled {
		enabled = 1
	}
	scope := s.Scope
	if scope != "external" {
		scope = "internal"
	}
	_, err := db.conn.Exec(`
		INSERT INTO monitored_services (id, name, type, target, scope, interval_sec, enabled)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`, s.ID, s.Name, s.Type, s.Target, scope, s.IntervalSec, enabled)
	return err
}

func (db *DB) GetService(id string) (*models.MonitoredService, error) {
	var s models.MonitoredService
	var enabled int
	err := db.conn.QueryRow(`
		SELECT id, name, type, target, COALESCE(NULLIF(scope, ''), 'internal'), interval_sec, enabled, created_at
		FROM monitored_services WHERE id = ?
	`, id).Scan(&s.ID, &s.Name, &s.Type, &s.Target, &s.Scope, &s.IntervalSec, &enabled, &s.CreatedAt)
	if err != nil {
		return nil, err
	}
	if s.Scope != "external" {
		s.Scope = "internal"
	}
	s.Enabled = enabled == 1
	return &s, nil
}

func (db *DB) UpdateService(s models.MonitoredService) error {
	enabled := 0
	if s.Enabled {
		enabled = 1
	}
	scope := s.Scope
	if scope != "external" {
		scope = "internal"
	}
	_, err := db.conn.Exec(`
		UPDATE monitored_services
		SET name = ?, type = ?, target = ?, scope = ?, interval_sec = ?, enabled = ?
		WHERE id = ?
	`, s.Name, s.Type, s.Target, scope, s.IntervalSec, enabled, s.ID)
	return err
}

func (db *DB) UpdateServiceScope(id, scope string) error {
	if scope != "external" {
		scope = "internal"
	}
	_, err := db.conn.Exec(`UPDATE monitored_services SET scope = ? WHERE id = ?`, scope, id)
	return err
}

func (db *DB) DeleteService(id string) error {
	_, err := db.conn.Exec(`DELETE FROM monitored_services WHERE id = ?`, id)
	return err
}

func (db *DB) InsertServiceChecks(statuses []models.ServiceStatus) error {
	if len(statuses) == 0 {
		return nil
	}
	tx, err := db.conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	stmt, err := tx.Prepare(`
		INSERT INTO service_checks (service_id, up, latency_ms, error, checked_at)
		VALUES (?, ?, ?, ?, ?)
	`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, st := range statuses {
		up := 0
		if st.Up {
			up = 1
		}
		if _, err := stmt.Exec(st.ID, up, st.LatencyMs, st.Error, st.CheckedAt); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (db *DB) GetRecentServiceChecks(serviceID string, limit int) ([]models.ServiceCheck, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := db.conn.Query(`
		SELECT id, service_id, up, latency_ms, error, checked_at
		FROM service_checks
		WHERE service_id = ?
		ORDER BY checked_at DESC
		LIMIT ?
	`, serviceID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var rev []models.ServiceCheck
	for rows.Next() {
		var c models.ServiceCheck
		var up int
		if err := rows.Scan(&c.ID, &c.ServiceID, &up, &c.LatencyMs, &c.Error, &c.CheckedAt); err != nil {
			return nil, err
		}
		c.Up = up == 1
		rev = append(rev, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Reverse to chronological order (oldest -> newest)
	out := make([]models.ServiceCheck, len(rev))
	for i := range rev {
		out[i] = rev[len(rev)-1-i]
	}
	return out, nil
}

func (db *DB) GetServiceStats(serviceID string) (uptime24h float64, uptime7d float64, avgLatencyMs float64, err error) {
	now := time.Now().Unix()
	since24h := now - 86400
	since7d := now - 7*86400

	var total24, up24 int
	var avgLat float64
	err = db.conn.QueryRow(`
		SELECT COUNT(*), COALESCE(SUM(up), 0), COALESCE(AVG(CASE WHEN up = 1 THEN latency_ms END), 0)
		FROM service_checks
		WHERE service_id = ? AND checked_at >= ?
	`, serviceID, since24h).Scan(&total24, &up24, &avgLat)
	if err != nil {
		return 0, 0, 0, err
	}

	var total7, up7 int
	err = db.conn.QueryRow(`
		SELECT COUNT(*), COALESCE(SUM(up), 0)
		FROM service_checks
		WHERE service_id = ? AND checked_at >= ?
	`, serviceID, since7d).Scan(&total7, &up7)
	if err != nil {
		return 0, 0, 0, err
	}

	if total24 > 0 {
		uptime24h = math.Round((float64(up24)/float64(total24))*10000) / 100
	}
	if total7 > 0 {
		uptime7d = math.Round((float64(up7)/float64(total7))*10000) / 100
	}
	avgLatencyMs = math.Round(avgLat*10) / 10
	return uptime24h, uptime7d, avgLatencyMs, nil
}

func (db *DB) GetServiceHistory(serviceID string, rangeStr string) ([]models.ServiceCheck, []models.ServiceCheck, error) {
	now := time.Now().Unix()
	var since int64
	var bucket int64
	switch rangeStr {
	case "24h":
		since = now - 86400
		bucket = 300
	case "7d":
		since = now - 7*86400
		bucket = 1800
	default:
		since = now - 3600
		bucket = 15
	}

	rows, err := db.conn.Query(`
		SELECT
			(checked_at / ?) * ? AS ts_bucket,
			MIN(up),
			CAST(AVG(latency_ms) AS INTEGER)
		FROM service_checks
		WHERE service_id = ? AND checked_at >= ?
		GROUP BY ts_bucket
		ORDER BY ts_bucket ASC
	`, bucket, bucket, serviceID, since)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	var points []models.ServiceCheck
	for rows.Next() {
		var c models.ServiceCheck
		var up int
		if err := rows.Scan(&c.CheckedAt, &up, &c.LatencyMs); err != nil {
			return nil, nil, err
		}
		c.Up = up == 1
		points = append(points, c)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	if points == nil {
		points = []models.ServiceCheck{}
	}

	incRows, err := db.conn.Query(`
		SELECT id, service_id, up, latency_ms, error, checked_at
		FROM service_checks
		WHERE service_id = ? AND up = 0
		ORDER BY checked_at DESC
		LIMIT 30
	`, serviceID)
	if err != nil {
		return points, []models.ServiceCheck{}, err
	}
	defer incRows.Close()

	var incidents []models.ServiceCheck
	for incRows.Next() {
		var c models.ServiceCheck
		var up int
		if err := incRows.Scan(&c.ID, &c.ServiceID, &up, &c.LatencyMs, &c.Error, &c.CheckedAt); err != nil {
			return points, nil, err
		}
		c.Up = up == 1
		incidents = append(incidents, c)
	}
	if incidents == nil {
		incidents = []models.ServiceCheck{}
	}
	return points, incidents, incRows.Err()
}

func (db *DB) PurgeOldServiceChecks(retentionDays int) error {
	if retentionDays < 1 {
		retentionDays = 7
	}
	cutoff := time.Now().Add(-time.Duration(retentionDays) * 24 * time.Hour).Unix()
	_, err := db.conn.Exec(`DELETE FROM service_checks WHERE checked_at < ?`, cutoff)
	return err
}
