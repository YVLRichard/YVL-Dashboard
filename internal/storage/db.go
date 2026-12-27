package storage

import (
	"database/sql"
	"fmt"

	_ "modernc.org/sqlite"
)

type DB struct {
	conn *sql.DB
}

func Open(path string) (*DB, error) {
	conn, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	conn.SetMaxOpenConns(1)

	pragmas := []string{
		"PRAGMA journal_mode=WAL;",
		"PRAGMA synchronous=NORMAL;",
		"PRAGMA foreign_keys=ON;",
		"PRAGMA busy_timeout=5000;",
	}
	for _, p := range pragmas {
		if _, err := conn.Exec(p); err != nil {
			_ = conn.Close()
			return nil, fmt.Errorf("exec pragma %s: %w", p, err)
		}
	}

	db := &DB{conn: conn}
	if err := db.migrate(); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("migrate: %w", err)
	}
	return db, nil
}

func (db *DB) Close() error {
	return db.conn.Close()
}

func (db *DB) migrate() error {
	schema := `
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	username TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'admin',
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS nodes (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	hostname TEXT NOT NULL DEFAULT '',
	ip_lan TEXT NOT NULL DEFAULT '',
	ip_wan TEXT NOT NULL DEFAULT '',
	os TEXT NOT NULL DEFAULT '',
	kernel TEXT NOT NULL DEFAULT '',
	is_local INTEGER NOT NULL DEFAULT 0,
	agent_token_hash TEXT,
	status TEXT NOT NULL DEFAULT 'offline',
	last_seen DATETIME,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS enrollment_tokens (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	token_hash TEXT NOT NULL UNIQUE,
	used INTEGER NOT NULL DEFAULT 0,
	expires_at DATETIME NOT NULL,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS metric_history (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	node_id TEXT NOT NULL,
	timestamp INTEGER NOT NULL,
	cpu_percent REAL NOT NULL,
	ram_percent REAL NOT NULL,
	ram_used_bytes INTEGER NOT NULL,
	ram_total_bytes INTEGER NOT NULL,
	temp_celsius REAL NOT NULL DEFAULT 0,
	load_1 REAL NOT NULL DEFAULT 0,
	net_rx_bps REAL NOT NULL DEFAULT 0,
	net_tx_bps REAL NOT NULL DEFAULT 0,
	ping_gw_ms REAL NOT NULL DEFAULT 0,
	ping_dns_ms REAL NOT NULL DEFAULT 0,
	ping_jitter_ms REAL NOT NULL DEFAULT 0,
	disk_max_percent REAL NOT NULL DEFAULT 0,
	FOREIGN KEY (node_id) REFERENCES nodes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_metric_history_node_ts ON metric_history(node_id, timestamp);

CREATE TABLE IF NOT EXISTS settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL,
	updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS monitored_services (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	type TEXT NOT NULL CHECK(type IN ('http', 'tcp')),
	target TEXT NOT NULL,
	scope TEXT NOT NULL DEFAULT 'internal' CHECK(scope IN ('internal', 'external')),
	interval_sec INTEGER NOT NULL DEFAULT 30,
	enabled INTEGER NOT NULL DEFAULT 1,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS service_checks (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	service_id TEXT NOT NULL,
	up INTEGER NOT NULL,
	latency_ms INTEGER NOT NULL DEFAULT 0,
	error TEXT NOT NULL DEFAULT '',
	checked_at INTEGER NOT NULL,
	FOREIGN KEY (service_id) REFERENCES monitored_services(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_service_checks_svc_ts ON service_checks(service_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS notification_channels (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	type TEXT NOT NULL,
	config_json TEXT NOT NULL,
	enabled INTEGER NOT NULL DEFAULT 1,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS alert_rules (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	node_id TEXT NOT NULL DEFAULT '*',
	metric TEXT NOT NULL CHECK(metric IN ('cpu', 'ram', 'disk', 'temp', 'offline')),
	threshold REAL NOT NULL DEFAULT 85,
	duration_sec INTEGER NOT NULL DEFAULT 60,
	channel_id TEXT NOT NULL,
	enabled INTEGER NOT NULL DEFAULT 1,
	last_triggered DATETIME,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (channel_id) REFERENCES notification_channels(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS alert_events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	rule_id TEXT,
	node_id TEXT NOT NULL,
	severity TEXT NOT NULL DEFAULT 'warning',
	message TEXT NOT NULL,
	triggered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_alert_events_ts ON alert_events(triggered_at DESC);

CREATE TABLE IF NOT EXISTS maintenance_configs (
	node_id TEXT PRIMARY KEY,
	ssh_host TEXT NOT NULL,
	ssh_port INTEGER NOT NULL DEFAULT 22,
	ssh_user TEXT NOT NULL,
	ssh_host_key TEXT NOT NULL DEFAULT '',
	updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (node_id) REFERENCES nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS maintenance_status (
	node_id TEXT PRIMARY KEY,
	os_info TEXT NOT NULL DEFAULT '',
	total_updates INTEGER NOT NULL DEFAULT 0,
	security_updates INTEGER NOT NULL DEFAULT 0,
	reboot_required INTEGER NOT NULL DEFAULT 0,
	reboot_reason TEXT NOT NULL DEFAULT '',
	packages_json TEXT NOT NULL DEFAULT '[]',
	last_error TEXT NOT NULL DEFAULT '',
	last_checked DATETIME,
	FOREIGN KEY (node_id) REFERENCES nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS maintenance_jobs (
	id TEXT PRIMARY KEY,
	node_id TEXT NOT NULL,
	node_name TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'running',
	output TEXT NOT NULL DEFAULT '',
	started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	finished_at DATETIME
);
CREATE INDEX IF NOT EXISTS idx_maintenance_jobs_ts ON maintenance_jobs(started_at DESC);

CREATE TABLE IF NOT EXISTS app_integrations (
	app_id TEXT PRIMARY KEY,
	preset TEXT NOT NULL,
	url TEXT NOT NULL DEFAULT '',
	username TEXT NOT NULL DEFAULT '',
	secret_enc TEXT NOT NULL DEFAULT '',
	extra TEXT NOT NULL DEFAULT '',
	enabled INTEGER NOT NULL DEFAULT 1,
	updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`
	_, err := db.conn.Exec(schema)
	if err != nil {
		return err
	}
	// Safe additive migrations for existing databases
	_, _ = db.conn.Exec(`ALTER TABLE maintenance_status ADD COLUMN reboot_reason TEXT NOT NULL DEFAULT ''`)
	_, _ = db.conn.Exec(`ALTER TABLE maintenance_configs ADD COLUMN ssh_host_key TEXT NOT NULL DEFAULT ''`)
	_, _ = db.conn.Exec(`ALTER TABLE monitored_services ADD COLUMN scope TEXT NOT NULL DEFAULT 'internal'`)
	return nil
}

// VacuumInto creates a consistent hot SQLite backup snapshot at destPath (WAL-safe).
func (db *DB) VacuumInto(destPath string) error {
	_, err := db.conn.Exec(`VACUUM INTO ?`, destPath)
	return err
}
