package config

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Config struct {
	Mode              string
	ListenAddr        string
	DataDir           string
	DBPath            string
	JWTSecret         string
	CookieSecure      bool
	TrustProxy        bool
	CollectIntervalMs int
	HistoryRetentionD int

	HubURL     string
	AgentToken string
	NodeName   string

	// SSO / Forward Auth (Authentik, Authelia, Pocket ID)
	SSOEnabled      bool
	SSOUserHeader   string
	SSOGroupsHeader string
	SSOAdminGroup   string
	SSODefaultRole  string

	// Automatic SQLite backups
	AutoBackupEnabled       bool
	AutoBackupIntervalHours int
	AutoBackupRetention     int
}

func Load() *Config {
	loadDotEnv(".env")

	dataDir := getEnv("DATA_DIR", "./data")
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		log.Printf("warning: could not create data dir %s: %v", dataDir, err)
	}

	jwtSecret := os.Getenv("JWT_SECRET")
	if jwtSecret == "" {
		jwtSecret = loadOrGenerateSecret(filepath.Join(dataDir, ".jwt_secret"))
	}

	intervalMs, err := strconv.Atoi(getEnv("COLLECT_INTERVAL_MS", "2000"))
	if err != nil || intervalMs < 500 {
		intervalMs = 2000
	}

	retentionD, err := strconv.Atoi(getEnv("HISTORY_RETENTION_DAYS", "7"))
	if err != nil || retentionD < 1 {
		retentionD = 7
	}

	hostname, _ := os.Hostname()

	backupIntervalH, err := strconv.Atoi(getEnv("AUTO_BACKUP_INTERVAL_HOURS", "24"))
	if err != nil || backupIntervalH < 1 {
		backupIntervalH = 24
	}
	backupRetention, err := strconv.Atoi(getEnv("AUTO_BACKUP_RETENTION", "7"))
	if err != nil || backupRetention < 1 {
		backupRetention = 7
	}
	ssoDefaultRole := strings.ToLower(getEnv("SSO_DEFAULT_ROLE", "viewer"))
	if ssoDefaultRole != "admin" && ssoDefaultRole != "viewer" {
		ssoDefaultRole = "viewer"
	}

	return &Config{
		Mode:                    getEnv("MODE", "hub"),
		ListenAddr:              getEnv("LISTEN_ADDR", ":8080"),
		DataDir:                 dataDir,
		DBPath:                  getEnv("DB_PATH", filepath.Join(dataDir, "pulseglass.db")),
		JWTSecret:               jwtSecret,
		CookieSecure:            strings.EqualFold(getEnv("COOKIE_SECURE", "false"), "true"),
		TrustProxy:              strings.EqualFold(getEnv("TRUST_PROXY", "false"), "true"),
		CollectIntervalMs:       intervalMs,
		HistoryRetentionD:       retentionD,
		HubURL:                  os.Getenv("HUB_URL"),
		AgentToken:              os.Getenv("AGENT_TOKEN"),
		NodeName:                getEnv("NODE_NAME", hostname),
		SSOEnabled:              strings.EqualFold(getEnv("SSO_ENABLED", "false"), "true"),
		SSOUserHeader:           getEnv("SSO_USER_HEADER", ""),
		SSOGroupsHeader:         getEnv("SSO_GROUPS_HEADER", ""),
		SSOAdminGroup:           getEnv("SSO_ADMIN_GROUP", "admin,admins,pulseglass-admin"),
		SSODefaultRole:          ssoDefaultRole,
		AutoBackupEnabled:       !strings.EqualFold(getEnv("AUTO_BACKUP_ENABLED", "true"), "false"),
		AutoBackupIntervalHours: backupIntervalH,
		AutoBackupRetention:     backupRetention,
	}
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func loadOrGenerateSecret(path string) string {
	if b, err := os.ReadFile(path); err == nil {
		s := strings.TrimSpace(string(b))
		if len(s) >= 32 {
			return s
		}
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		log.Fatalf("failed to generate random JWT secret: %v", err)
	}
	secret := hex.EncodeToString(buf)
	_ = os.WriteFile(path, []byte(secret+"\n"), 0o600)
	log.Printf("generated new persistent JWT secret at %s", path)
	return secret
}

func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		if k != "" && os.Getenv(k) == "" {
			_ = os.Setenv(k, v)
		}
	}
}
