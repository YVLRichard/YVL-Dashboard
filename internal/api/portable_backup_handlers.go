package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pulseglass/internal/crypto"
	"pulseglass/internal/integrations"
	"pulseglass/internal/storage"
)

const (
	integrationsEnvelopeFormat  = "pulseglass-integrations"
	integrationsEnvelopeVersion = 1
)

type PortableJSONExport struct {
	Format                string                   `json:"format"`
	Version               int                      `json:"version"`
	ExportedAt            time.Time                `json:"exported_at"`
	Payload               storage.BackupPayload    `json:"payload"`
	IntegrationsEncrypted *EncryptedBackupEnvelope `json:"integrations_encrypted,omitempty"`
}

func encryptPortableIntegrations(list []integrations.Config, passphrase string) (*EncryptedBackupEnvelope, error) {
	plaintext, err := json.Marshal(list)
	if err != nil {
		return nil, err
	}
	return crypto.EncryptEnvelope(integrationsEnvelopeFormat, integrationsEnvelopeVersion, plaintext, passphrase)
}

func decryptPortableIntegrations(env *EncryptedBackupEnvelope, passphrase string) ([]integrations.Config, error) {
	pt, err := crypto.DecryptEnvelope(env, integrationsEnvelopeFormat, integrationsEnvelopeVersion, passphrase)
	if err != nil {
		return nil, err
	}
	var list []integrations.Config
	if err := json.Unmarshal(pt, &list); err != nil {
		return nil, fmt.Errorf("contenu d'intégrations déchiffré invalide")
	}
	return list, nil
}

// isSafeBackupFilename strictly permits only alphanumeric, dash, underscore, dot + .db suffix.
func isSafeBackupFilename(name string) bool {
	if len(name) < 4 || len(name) > 128 || !strings.HasSuffix(name, ".db") || strings.Contains(name, "..") {
		return false
	}
	for _, r := range name {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.') {
			return false
		}
	}
	return true
}

// handleExportJSON exports configuration as JSON with secrets stripped from the plain payload
// and an optional portable passphrase-encrypted integrations block.
func (s *Server) handleExportJSON(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IncludeIntegrations bool   `json:"include_integrations"`
		Passphrase          string `json:"passphrase"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "requête invalide")
		return
	}
	payload, err := s.db.ExportBackupData()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "échec de l'export")
		return
	}

	// Never leak raw secrets or agent token hashes in a plaintext JSON export
	for i := range payload.Nodes {
		payload.Nodes[i].AgentTokenHash = ""
	}
	for i := range payload.NotificationChannels {
		plainCfg, _ := s.vault.Decrypt(payload.NotificationChannels[i].ConfigJSON)
		payload.NotificationChannels[i].ConfigJSON = redactChannelConfig(plainCfg)
	}

	out := PortableJSONExport{
		Format:     "pulseglass-json",
		Version:    1,
		ExportedAt: time.Now().UTC(),
		Payload:    *payload,
	}

	if req.IncludeIntegrations {
		if len(req.Passphrase) < backupMinPassLen {
			writeError(w, http.StatusBadRequest, fmt.Sprintf("la phrase de passe doit contenir au moins %d caractères", backupMinPassLen))
			return
		}
		stored, err := s.db.ListIntegrations()
		if err != nil {
			writeError(w, http.StatusInternalServerError, "échec lecture intégrations")
			return
		}
		plain := make([]integrations.Config, 0, len(stored))
		for _, it := range stored {
			sec, _ := s.vault.Decrypt(it.SecretEnc)
			plain = append(plain, integrations.Config{
				AppID:    it.AppID,
				Preset:   it.Preset,
				URL:      it.URL,
				Username: it.Username,
				Secret:   sec,
				Extra:    it.Extra,
				Enabled:  it.Enabled,
			})
		}
		enc, err := encryptPortableIntegrations(plain, req.Passphrase)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "échec chiffrement intégrations")
			return
		}
		out.IntegrationsEncrypted = enc
	}

	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleImportJSON(w http.ResponseWriter, r *http.Request) {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20))
	var req struct {
		Passphrase string             `json:"passphrase"`
		Data       PortableJSONExport `json:"data"`
	}
	if err := dec.Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "fichier JSON invalide")
		return
	}
	if req.Data.Format != "pulseglass-json" {
		writeError(w, http.StatusBadRequest, "format JSON PulseGlass non reconnu")
		return
	}

	// Validate & decrypt portable integrations BEFORE modifying any DB state
	var decryptedIntegrations []integrations.Config
	if req.Data.IntegrationsEncrypted != nil && req.Passphrase != "" {
		list, err := decryptPortableIntegrations(req.Data.IntegrationsEncrypted, req.Passphrase)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		decryptedIntegrations = list
	}

	sanitizeBackupSettings(&req.Data.Payload.AppSettings)

	// Re-encrypt any non-redacted notification channel configs before storing
	for i := range req.Data.Payload.NotificationChannels {
		cfg := req.Data.Payload.NotificationChannels[i].ConfigJSON
		if cfg != "" && !crypto.IsEncrypted(cfg) {
			if enc, err := s.vault.Encrypt(cfg); err == nil {
				req.Data.Payload.NotificationChannels[i].ConfigJSON = enc
			}
		}
	}

	summary, err := s.db.RestoreBackupData(&req.Data.Payload)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "échec restauration configuration")
		return
	}

	integrationsRestored := 0
	for _, cfg := range decryptedIntegrations {
		if cfg.AppID == "" || !integrations.IsValidPreset(cfg.Preset) {
			continue
		}
		if cfg.URL != "" && !isSafeIntegrationURL(cfg.URL) {
			continue
		}
		enc, err := s.vault.Encrypt(cfg.Secret)
		if err != nil {
			continue
		}
		if err := s.db.UpsertIntegration(storage.StoredIntegration{
			AppID:     cfg.AppID,
			Preset:    cfg.Preset,
			URL:       strings.TrimSpace(cfg.URL),
			Username:  strings.TrimSpace(cfg.Username),
			SecretEnc: enc,
			Extra:     strings.TrimSpace(cfg.Extra),
			Enabled:   cfg.Enabled,
		}); err == nil {
			s.integrations.Invalidate(cfg.AppID)
			integrationsRestored++
		}
	}

	s.hub.SetInterval(time.Duration(req.Data.Payload.AppSettings.RefreshSec * float64(time.Second)))
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                    true,
		"summary":               summary,
		"integrations_restored": integrationsRestored,
		"settings":              req.Data.Payload.AppSettings,
	})
}

// SQLite Automatic Backups endpoints
func (s *Server) handleSQLiteBackupsList(w http.ResponseWriter, r *http.Request) {
	if s.backups == nil {
		writeError(w, http.StatusServiceUnavailable, "backup scheduler not initialized")
		return
	}
	writeJSON(w, http.StatusOK, s.backups.Status())
}

func (s *Server) handleSQLiteBackupRun(w http.ResponseWriter, r *http.Request) {
	if s.backups == nil {
		writeError(w, http.StatusServiceUnavailable, "backup scheduler not initialized")
		return
	}
	info, err := s.backups.RunNow()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "échec sauvegarde SQLite: "+err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, info)
}

func (s *Server) handleSQLiteBackupDownload(w http.ResponseWriter, r *http.Request) {
	if s.backups == nil {
		writeError(w, http.StatusServiceUnavailable, "backup scheduler not initialized")
		return
	}
	name := strings.TrimSpace(r.PathValue("name"))
	if !isSafeBackupFilename(name) {
		writeError(w, http.StatusBadRequest, "nom de sauvegarde invalide")
		return
	}
	fullPath := filepath.Join(s.backups.BackupDir(), name)
	if _, err := os.Stat(fullPath); err != nil {
		writeError(w, http.StatusNotFound, "sauvegarde introuvable")
		return
	}
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, name))
	w.Header().Set("Content-Type", "application/x-sqlite3")
	http.ServeFile(w, r, fullPath)
}

func (s *Server) handleSQLiteBackupDelete(w http.ResponseWriter, r *http.Request) {
	if s.backups == nil {
		writeError(w, http.StatusServiceUnavailable, "backup scheduler not initialized")
		return
	}
	name := strings.TrimSpace(r.PathValue("name"))
	if !isSafeBackupFilename(name) {
		writeError(w, http.StatusBadRequest, "nom de sauvegarde invalide")
		return
	}
	fullPath := filepath.Join(s.backups.BackupDir(), name)
	if err := os.Remove(fullPath); err != nil {
		writeError(w, http.StatusNotFound, "sauvegarde introuvable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
