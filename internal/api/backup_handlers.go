package api

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"pulseglass/internal/crypto"
	"pulseglass/internal/models"
	"pulseglass/internal/storage"
)

const (
	backupFormatID      = "pulseglass-backup"
	backupFormatVersion = 1
	backupMinPassLen    = crypto.EnvelopeMinPassLen
)

// Type aliases preserve API & test compatibility while delegating to the single
// canonical DoS-hardened implementation in internal/crypto.
type BackupKDFParams = crypto.KDFParams
type EncryptedBackupEnvelope = crypto.EncryptedEnvelope

func encryptBackupEnvelope(payload *storage.BackupPayload, passphrase string) (*EncryptedBackupEnvelope, error) {
	plaintext, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	return crypto.EncryptEnvelope(backupFormatID, backupFormatVersion, plaintext, passphrase)
}

func decryptBackupEnvelope(env *EncryptedBackupEnvelope, passphrase string) (*storage.BackupPayload, error) {
	plaintext, err := crypto.DecryptEnvelope(env, backupFormatID, backupFormatVersion, passphrase)
	if err != nil {
		return nil, err
	}
	var payload storage.BackupPayload
	if err := json.Unmarshal(plaintext, &payload); err != nil {
		return nil, errors.New("contenu JSON déchiffré invalide")
	}
	if payload.Version != backupFormatVersion {
		return nil, fmt.Errorf("version interne de sauvegarde non supportée (%d)", payload.Version)
	}
	return &payload, nil
}

func sanitizeBackupSettings(req *models.AppSettings) {
	req.LogoURL = strings.TrimSpace(req.LogoURL)
	req.BackgroundURL = strings.TrimSpace(req.BackgroundURL)
	if !isSafeAssetURL(req.LogoURL) {
		req.LogoURL = ""
	}
	if !isSafeAssetURL(req.BackgroundURL) {
		req.BackgroundURL = ""
	}
	if req.Title == "" {
		req.Title = "PulseGlass"
	}
	switch req.Theme {
	case "aurora", "obsidian", "oled", "catppuccin-mocha", "nord", "tokyo-night", "dracula":
	default:
		req.Theme = "aurora"
	}
	switch req.BackgroundAnimation {
	case "none", "starfield", "halo", "aurora", "waves", "grid", "particles", "fireflies", "matrix", "prism", "snow":
	default:
		req.BackgroundAnimation = "none"
	}
	if req.BackgroundAnimationOpacity < 0.05 || req.BackgroundAnimationOpacity > 1.0 {
		req.BackgroundAnimationOpacity = 0.75
	}
	req.BackgroundAnimationColor = strings.ToLower(strings.TrimSpace(req.BackgroundAnimationColor))
	if !isSafeHexColor(req.BackgroundAnimationColor) {
		req.BackgroundAnimationColor = ""
	}
	if req.BackgroundAnimationSpeed < 0.2 || req.BackgroundAnimationSpeed > 3.0 {
		req.BackgroundAnimationSpeed = 1.0
	}
	if req.BackgroundAnimationDensity < 0.3 || req.BackgroundAnimationDensity > 2.0 {
		req.BackgroundAnimationDensity = 1.0
	}
	if req.CardBlur < 0 || req.CardBlur > 40 {
		req.CardBlur = 18
	}
	if req.CardOpacity < 0.0 || req.CardOpacity > 1.0 {
		req.CardOpacity = 0.52
	}
	if req.TempUnit != "C" && req.TempUnit != "F" {
		req.TempUnit = "C"
	}
	if req.NetUnit != "bps" && req.NetUnit != "Bps" {
		req.NetUnit = "bps"
	}
	if req.RefreshSec != 0.5 && req.RefreshSec != 1 && req.RefreshSec != 2 && req.RefreshSec != 5 {
		req.RefreshSec = 1
	}
	if req.RetentionDays < 1 || req.RetentionDays > 90 {
		req.RetentionDays = 7
	}
	if req.HiddenWidgets == nil {
		req.HiddenWidgets = []string{}
	}
	if req.Layout == nil {
		req.Layout = map[string]any{}
	}
	if req.LauncherCategories == nil {
		req.LauncherCategories = []models.LauncherCategory{}
	} else {
		cleanCats := make([]models.LauncherCategory, 0, len(req.LauncherCategories))
		for _, c := range req.LauncherCategories {
			c.ID = strings.TrimSpace(c.ID)
			c.Name = strings.TrimSpace(c.Name)
			c.ParentID = strings.TrimSpace(c.ParentID)
			c.Icon = strings.TrimSpace(c.Icon)
			c.Color = strings.ToLower(strings.TrimSpace(c.Color))
			if c.ID == "" || c.Name == "" {
				continue
			}
			if c.Icon == "" || !isSafeLauncherIcon(c.Icon) {
				c.Icon = "lucide:folder"
			}
			if c.Color == "" || !isSafeHexColor(c.Color) {
				c.Color = "#22d3ee"
			}
			cleanCats = append(cleanCats, c)
		}
		req.LauncherCategories = cleanCats
	}
	if req.LauncherApps == nil {
		req.LauncherApps = []models.LauncherApp{}
	}
}

func (s *Server) handleExportBackup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Passphrase string `json:"passphrase"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "requête invalide")
		return
	}
	if len(req.Passphrase) < backupMinPassLen {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("le mot de passe doit contenir au moins %d caractères", backupMinPassLen))
		return
	}

	payload, err := s.db.ExportBackupData()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "échec de l'export de la configuration")
		return
	}
	// Decrypt at-rest channel configs before encrypting into the portable backup envelope
	for i := range payload.NotificationChannels {
		if plain, err := s.vault.Decrypt(payload.NotificationChannels[i].ConfigJSON); err == nil {
			payload.NotificationChannels[i].ConfigJSON = plain
		}
	}

	if s.maint != nil {
		if seed, pubKey, err := s.maint.ExportSSHKeyPair(); err == nil && len(seed) > 0 && pubKey != "" {
			payload.MaintenanceSSHKey = &storage.BackupSSHKey{
				PrivateSeedB64: base64.StdEncoding.EncodeToString(seed),
				PublicKey:      pubKey,
			}
		}
	}

	envelope, err := encryptBackupEnvelope(payload, req.Passphrase)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "échec du chiffrement de la sauvegarde")
		return
	}

	writeJSON(w, http.StatusOK, envelope)
}

func (s *Server) handleImportBackup(w http.ResponseWriter, r *http.Request) {
	// Allow up to 4 MiB for backup restore payloads
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20))
	dec.DisallowUnknownFields()

	var req struct {
		Passphrase string                  `json:"passphrase"`
		Backup     EncryptedBackupEnvelope `json:"backup"`
	}
	if err := dec.Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "fichier de sauvegarde ou requête JSON invalide")
		return
	}
	if req.Passphrase == "" {
		writeError(w, http.StatusBadRequest, "le mot de passe de déchiffrement est requis")
		return
	}

	payload, err := decryptBackupEnvelope(&req.Backup, req.Passphrase)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	sanitizeBackupSettings(&payload.AppSettings)
	// Re-encrypt notification channel configs under this instance's vault key
	for i := range payload.NotificationChannels {
		cfg := payload.NotificationChannels[i].ConfigJSON
		if cfg != "" && !crypto.IsEncrypted(cfg) {
			if enc, err := s.vault.Encrypt(cfg); err == nil {
				payload.NotificationChannels[i].ConfigJSON = enc
			}
		}
	}

	summary, err := s.db.RestoreBackupData(payload)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "échec de la restauration en base de données")
		return
	}

	if s.maint != nil && payload.MaintenanceSSHKey != nil && payload.MaintenanceSSHKey.PrivateSeedB64 != "" {
		seed, err := base64.StdEncoding.DecodeString(payload.MaintenanceSSHKey.PrivateSeedB64)
		if err == nil {
			if err := s.maint.RestoreSSHKeyPair(seed, payload.MaintenanceSSHKey.PublicKey); err == nil {
				summary.SSHKeyRestored = true
			}
		}
	}

	s.hub.SetInterval(time.Duration(payload.AppSettings.RefreshSec * float64(time.Second)))

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"summary":  summary,
		"settings": payload.AppSettings,
	})
}
