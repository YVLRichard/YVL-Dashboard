package storage

import (
	"database/sql"
	"errors"
	"time"

	"pulseglass/internal/models"
)

func (db *DB) UpsertNode(n *models.Node, agentTokenHash string) error {
	isLocal := 0
	if n.IsLocal {
		isLocal = 1
	}
	now := time.Now().UTC()
	_, err := db.conn.Exec(`
		INSERT INTO nodes (id, name, hostname, ip_lan, ip_wan, os, kernel, is_local, agent_token_hash, status, last_seen)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, ''), ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			name = COALESCE(NULLIF(nodes.name, ''), excluded.name),
			hostname = excluded.hostname,
			ip_lan = excluded.ip_lan,
			ip_wan = COALESCE(NULLIF(excluded.ip_wan, ''), nodes.ip_wan),
			os = excluded.os,
			kernel = excluded.kernel,
			status = excluded.status,
			last_seen = excluded.last_seen
	`, n.ID, n.Name, n.Hostname, n.IPLAN, n.IPWAN, n.OS, n.Kernel, isLocal, agentTokenHash, n.Status, now)
	return err
}

func (db *DB) RenameNode(id, name string) (bool, error) {
	res, err := db.conn.Exec(`UPDATE nodes SET name = ? WHERE id = ?`, name, id)
	if err != nil {
		return false, err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return false, err
	}
	return affected > 0, nil
}

func (db *DB) SetNodeStatus(id, status string) error {
	_, err := db.conn.Exec(`UPDATE nodes SET status = ?, last_seen = CURRENT_TIMESTAMP WHERE id = ?`, status, id)
	return err
}

func (db *DB) ListNodes() ([]models.Node, error) {
	rows, err := db.conn.Query(`
		SELECT id, name, hostname, ip_lan, ip_wan, os, kernel, is_local, status, last_seen, created_at
		FROM nodes ORDER BY is_local DESC, created_at ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var nodes []models.Node
	for rows.Next() {
		var n models.Node
		var isLocal int
		var lastSeen sql.NullTime
		if err := rows.Scan(&n.ID, &n.Name, &n.Hostname, &n.IPLAN, &n.IPWAN, &n.OS, &n.Kernel, &isLocal, &n.Status, &lastSeen, &n.CreatedAt); err != nil {
			return nil, err
		}
		n.IsLocal = isLocal == 1
		if lastSeen.Valid {
			t := lastSeen.Time
			n.LastSeen = &t
		}
		nodes = append(nodes, n)
	}
	if nodes == nil {
		nodes = []models.Node{}
	}
	return nodes, rows.Err()
}

func (db *DB) DeleteNode(id string) error {
	_, err := db.conn.Exec(`DELETE FROM nodes WHERE id = ? AND is_local = 0`, id)
	return err
}

func (db *DB) CreateEnrollmentToken(id, name, tokenHash string, expiresAt time.Time) error {
	_, err := db.conn.Exec(
		`INSERT INTO enrollment_tokens (id, name, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
		id, name, tokenHash, expiresAt.UTC(),
	)
	return err
}

func (db *DB) ListEnrollmentTokens() ([]models.EnrollmentToken, error) {
	rows, err := db.conn.Query(`
		SELECT id, name, used, expires_at, created_at
		FROM enrollment_tokens ORDER BY created_at DESC LIMIT 50
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tokens []models.EnrollmentToken
	for rows.Next() {
		var t models.EnrollmentToken
		var used int
		if err := rows.Scan(&t.ID, &t.Name, &used, &t.ExpiresAt, &t.CreatedAt); err != nil {
			return nil, err
		}
		t.Used = used == 1
		tokens = append(tokens, t)
	}
	if tokens == nil {
		tokens = []models.EnrollmentToken{}
	}
	return tokens, rows.Err()
}

func (db *DB) DeleteEnrollmentToken(id string) error {
	_, err := db.conn.Exec(`DELETE FROM enrollment_tokens WHERE id = ?`, id)
	return err
}

func (db *DB) ValidateAgentToken(tokenHash string) (string, string, bool, error) {
	var nodeID, nodeName string
	err := db.conn.QueryRow(
		`SELECT id, name FROM nodes WHERE agent_token_hash = ?`, tokenHash,
	).Scan(&nodeID, &nodeName)
	if err == nil {
		return nodeID, nodeName, true, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", "", false, err
	}

	tx, err := db.conn.Begin()
	if err != nil {
		return "", "", false, err
	}
	defer func() { _ = tx.Rollback() }()

	var tokenID, tokName string
	var expiresAt time.Time
	err = tx.QueryRow(
		`SELECT id, name, expires_at FROM enrollment_tokens WHERE token_hash = ? AND used = 0`, tokenHash,
	).Scan(&tokenID, &tokName, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", false, nil
	}
	if err != nil {
		return "", "", false, err
	}
	if time.Now().UTC().After(expiresAt) {
		return "", "", false, nil
	}

	res, err := tx.Exec(`UPDATE enrollment_tokens SET used = 1 WHERE id = ? AND used = 0`, tokenID)
	if err != nil {
		return "", "", false, err
	}
	affected, err := res.RowsAffected()
	if err != nil || affected != 1 {
		return "", "", false, err
	}

	newNodeID := "agent-" + tokenID[:8]
	now := time.Now().UTC()
	if _, err := tx.Exec(`
		INSERT INTO nodes (id, name, hostname, ip_lan, ip_wan, os, kernel, is_local, agent_token_hash, status, last_seen)
		VALUES (?, ?, '', '', '', '', '', 0, ?, 'online', ?)
		ON CONFLICT(id) DO UPDATE SET
			name = COALESCE(NULLIF(excluded.name, ''), nodes.name),
			agent_token_hash = excluded.agent_token_hash,
			status = excluded.status,
			last_seen = excluded.last_seen
	`, newNodeID, tokName, tokenHash, now); err != nil {
		return "", "", false, err
	}

	if err := tx.Commit(); err != nil {
		return "", "", false, err
	}
	return newNodeID, tokName, true, nil
}
