package storage

import (
	"time"

	"pulseglass/internal/models"
)

func (db *DB) InsertMetricPoint(nodeID string, p models.MetricHistoryPoint) error {
	_, err := db.conn.Exec(`
		INSERT INTO metric_history (
			node_id, timestamp, cpu_percent, ram_percent, ram_used_bytes, ram_total_bytes,
			temp_celsius, load_1, net_rx_bps, net_tx_bps, ping_gw_ms, ping_dns_ms, ping_jitter_ms, disk_max_percent
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, nodeID, p.Timestamp, p.CPUPercent, p.RAMPercent, p.RAMUsedBytes, p.RAMTotalBytes,
		p.TempCelsius, p.Load1, p.NetRxBps, p.NetTxBps, p.PingGwMs, p.PingDNSMs, p.PingJitterMs, p.DiskMaxPercent)
	return err
}

func (db *DB) GetMetricHistory(nodeID string, rangeStr string) ([]models.MetricHistoryPoint, error) {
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
			(timestamp / ?) * ? AS ts_bucket,
			AVG(cpu_percent),
			AVG(ram_percent),
			CAST(AVG(ram_used_bytes) AS INTEGER),
			CAST(MAX(ram_total_bytes) AS INTEGER),
			AVG(temp_celsius),
			AVG(load_1),
			AVG(net_rx_bps),
			AVG(net_tx_bps),
			AVG(ping_gw_ms),
			AVG(ping_dns_ms),
			AVG(ping_jitter_ms),
			MAX(disk_max_percent)
		FROM metric_history
		WHERE node_id = ? AND timestamp >= ?
		GROUP BY ts_bucket
		ORDER BY ts_bucket ASC
	`, bucket, bucket, nodeID, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var pts []models.MetricHistoryPoint
	for rows.Next() {
		var p models.MetricHistoryPoint
		if err := rows.Scan(
			&p.Timestamp, &p.CPUPercent, &p.RAMPercent, &p.RAMUsedBytes, &p.RAMTotalBytes,
			&p.TempCelsius, &p.Load1, &p.NetRxBps, &p.NetTxBps,
			&p.PingGwMs, &p.PingDNSMs, &p.PingJitterMs, &p.DiskMaxPercent,
		); err != nil {
			return nil, err
		}
		pts = append(pts, p)
	}
	if pts == nil {
		pts = []models.MetricHistoryPoint{}
	}
	return pts, rows.Err()
}

func (db *DB) PurgeOldMetrics(retentionDays int) error {
	if retentionDays < 1 {
		retentionDays = 7
	}
	cutoff := time.Now().Add(-time.Duration(retentionDays) * 24 * time.Hour).Unix()
	_, err := db.conn.Exec(`DELETE FROM metric_history WHERE timestamp < ?`, cutoff)
	return err
}
