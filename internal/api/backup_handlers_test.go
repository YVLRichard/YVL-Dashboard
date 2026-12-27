package api

import (
	"path/filepath"
	"testing"

	"pulseglass/internal/models"
	"pulseglass/internal/storage"
)

func TestBackupEncryptDecryptRoundtrip(t *testing.T) {
	payload := &storage.BackupPayload{
		Version:     1,
		AppSettings: storage.DefaultAppSettings(),
		Nodes: []storage.BackupNode{
			{ID: "local", Name: "Hub Local", IsLocal: true},
		},
	}
	payload.AppSettings.Title = "MyPulse"

	env, err := encryptBackupEnvelope(payload, "SuperSecretPassphrase123!")
	if err != nil {
		t.Fatalf("encrypt failed: %v", err)
	}
	if env.Format != backupFormatID || env.Cipher != "aes-256-gcm" || env.KDF.Name != "argon2id" {
		t.Fatalf("unexpected envelope metadata: %+v", env)
	}

	// Wrong passphrase must fail
	if _, err := decryptBackupEnvelope(env, "WrongPassphrase123!"); err == nil {
		t.Fatalf("expected error with wrong passphrase")
	}

	// Tampered ciphertext must fail
	tampered := *env
	tampered.Ciphertext = "AAAA" + tampered.Ciphertext[4:]
	if _, err := decryptBackupEnvelope(&tampered, "SuperSecretPassphrase123!"); err == nil {
		t.Fatalf("expected error with tampered ciphertext")
	}

	// Valid decrypt
	out, err := decryptBackupEnvelope(env, "SuperSecretPassphrase123!")
	if err != nil {
		t.Fatalf("decrypt failed: %v", err)
	}
	if out.AppSettings.Title != "MyPulse" || len(out.Nodes) != 1 || out.Nodes[0].Name != "Hub Local" {
		t.Fatalf("unexpected decrypted payload: %+v", out)
	}
}

func TestBackupStorageExportAndRestore(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test.db")
	db, err := storage.Open(dbPath)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()

	// Seed config
	s := storage.DefaultAppSettings()
	s.Title = "ProdGlass"
	s.Theme = "obsidian"
	if err := db.SaveAppSettings(s); err != nil {
		t.Fatalf("save settings: %v", err)
	}
	if err := db.UpsertNode(&models.Node{ID: "local", Name: "MainHost", IsLocal: true, Status: "online"}, ""); err != nil {
		t.Fatalf("upsert local: %v", err)
	}
	if err := db.UpsertNode(&models.Node{ID: "agent-1", Name: "Worker1", IsLocal: false, Status: "online"}, "tokhash1"); err != nil {
		t.Fatalf("upsert agent: %v", err)
	}
	if err := db.CreateService(models.MonitoredService{
		ID: "svc-1", Name: "Web", Type: "http", Target: "https://example.com", IntervalSec: 30, Enabled: true,
	}); err != nil {
		t.Fatalf("create service: %v", err)
	}
	if err := db.CreateNotificationChannel(models.NotificationChannel{
		ID: "ch-1", Name: "Gotify", Type: "gotify", ConfigJSON: `{"url":"http://g","token":"t"}`, Enabled: true,
	}); err != nil {
		t.Fatalf("create channel: %v", err)
	}
	if err := db.CreateAlertRule(models.AlertRule{
		ID: "rule-1", Name: "High CPU", NodeID: "*", Metric: "cpu", Threshold: 90, DurationSec: 60, ChannelID: "ch-1", Enabled: true,
	}); err != nil {
		t.Fatalf("create rule: %v", err)
	}
	if err := db.SaveMaintenanceConfig(models.MaintenanceConfig{
		NodeID: "agent-1", SSHHost: "10.0.0.5", SSHPort: 2222, SSHUser: "admin",
	}); err != nil {
		t.Fatalf("save maint config: %v", err)
	}

	// Export
	exported, err := db.ExportBackupData()
	if err != nil {
		t.Fatalf("export: %v", err)
	}

	// Restore into a fresh DB
	dbPath2 := filepath.Join(t.TempDir(), "restored.db")
	db2, err := storage.Open(dbPath2)
	if err != nil {
		t.Fatalf("open db2: %v", err)
	}
	defer db2.Close()

	summary, err := db2.RestoreBackupData(exported)
	if err != nil {
		t.Fatalf("restore: %v", err)
	}
	if summary.Nodes != 2 || summary.MonitoredServices != 1 || summary.NotificationChannels != 1 || summary.AlertRules != 1 || summary.MaintenanceConfigs != 1 {
		t.Fatalf("unexpected restore summary: %+v", summary)
	}

	gotSettings, err := db2.GetAppSettings()
	if err != nil || gotSettings.Title != "ProdGlass" || gotSettings.Theme != "obsidian" {
		t.Fatalf("restored settings mismatch: %+v, err=%v", gotSettings, err)
	}
	gotMaint, err := db2.GetMaintenanceConfig("agent-1")
	if err != nil || gotMaint == nil || gotMaint.SSHPort != 2222 || gotMaint.SSHUser != "admin" {
		t.Fatalf("restored maint config mismatch: %+v, err=%v", gotMaint, err)
	}
}
