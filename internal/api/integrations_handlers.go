package api

import (
	"net/http"
	"net/url"
	"strings"

	"pulseglass/internal/integrations"
	"pulseglass/internal/storage"
)

func isSafeIntegrationURL(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return true
	}
	if strings.ContainsAny(raw, " \t\r\n<>\"'\\") {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	return (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

type integrationView struct {
	AppID     string `json:"app_id"`
	Preset    string `json:"preset"`
	URL       string `json:"url"`
	Username  string `json:"username,omitempty"`
	HasSecret bool   `json:"has_secret"`
	Extra     string `json:"extra,omitempty"`
	Enabled   bool   `json:"enabled"`
}

func (s *Server) handleListIntegrationPresets(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"presets": integrations.AllPresets,
	})
}

func (s *Server) handleListIntegrations(w http.ResponseWriter, r *http.Request) {
	list, err := s.db.ListIntegrations()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load integrations")
		return
	}
	views := make([]integrationView, 0, len(list))
	for _, it := range list {
		views = append(views, integrationView{
			AppID:     it.AppID,
			Preset:    it.Preset,
			URL:       it.URL,
			Username:  it.Username,
			HasSecret: it.SecretEnc != "",
			Extra:     it.Extra,
			Enabled:   it.Enabled,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"integrations": views})
}

func (s *Server) handleUpsertIntegration(w http.ResponseWriter, r *http.Request) {
	appID := strings.TrimSpace(r.PathValue("appId"))
	if appID == "" {
		writeError(w, http.StatusBadRequest, "app_id required")
		return
	}
	var req struct {
		Preset   string `json:"preset"`
		URL      string `json:"url"`
		Username string `json:"username"`
		Secret   string `json:"secret"` // empty = keep existing secret
		Extra    string `json:"extra"`
		Enabled  *bool  `json:"enabled"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid integration payload")
		return
	}
	req.Preset = strings.TrimSpace(strings.ToLower(req.Preset))
	if !integrations.IsValidPreset(req.Preset) {
		writeError(w, http.StatusBadRequest, "unknown integration preset")
		return
	}
	req.URL = strings.TrimSpace(req.URL)
	if !isSafeIntegrationURL(req.URL) {
		writeError(w, http.StatusBadRequest, "invalid integration URL (must be http:// or https://)")
		return
	}

	existing, _ := s.db.GetIntegration(appID)
	secretEnc := ""
	if existing != nil {
		secretEnc = existing.SecretEnc
	}
	if strings.TrimSpace(req.Secret) != "" {
		enc, err := s.vault.Encrypt(strings.TrimSpace(req.Secret))
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to encrypt secret")
			return
		}
		secretEnc = enc
	}

	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}

	it := storage.StoredIntegration{
		AppID:     appID,
		Preset:    req.Preset,
		URL:       strings.TrimSpace(req.URL),
		Username:  strings.TrimSpace(req.Username),
		SecretEnc: secretEnc,
		Extra:     strings.TrimSpace(req.Extra),
		Enabled:   enabled,
	}
	if err := s.db.UpsertIntegration(it); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save integration")
		return
	}
	s.integrations.Invalidate(appID)

	writeJSON(w, http.StatusOK, integrationView{
		AppID:     it.AppID,
		Preset:    it.Preset,
		URL:       it.URL,
		Username:  it.Username,
		HasSecret: it.SecretEnc != "",
		Extra:     it.Extra,
		Enabled:   it.Enabled,
	})
}

func (s *Server) handleDeleteIntegration(w http.ResponseWriter, r *http.Request) {
	appID := strings.TrimSpace(r.PathValue("appId"))
	if err := s.db.DeleteIntegration(appID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete integration")
		return
	}
	s.integrations.Invalidate(appID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleIntegrationStats(w http.ResponseWriter, r *http.Request) {
	appID := strings.TrimSpace(r.PathValue("appId"))
	it, err := s.db.GetIntegration(appID)
	if err != nil || it == nil {
		writeError(w, http.StatusNotFound, "integration not configured")
		return
	}
	if !it.Enabled {
		writeJSON(w, http.StatusOK, integrations.StatsResponse{
			AppID:  appID,
			Preset: it.Preset,
			Online: false,
			Stats:  []integrations.StatItem{},
		})
		return
	}
	secret, err := s.vault.Decrypt(it.SecretEnc)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to decrypt integration secret")
		return
	}
	skipCache := r.URL.Query().Get("refresh") == "1"
	res := s.integrations.Fetch(r.Context(), integrations.Config{
		AppID:    it.AppID,
		Preset:   it.Preset,
		URL:      it.URL,
		Username: it.Username,
		Secret:   secret,
		Extra:    it.Extra,
		Enabled:  it.Enabled,
	}, skipCache)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleTestIntegration(w http.ResponseWriter, r *http.Request) {
	var req struct {
		AppID    string `json:"app_id"`
		Preset   string `json:"preset"`
		URL      string `json:"url"`
		Username string `json:"username"`
		Secret   string `json:"secret"`
		Extra    string `json:"extra"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid test payload")
		return
	}
	req.Preset = strings.TrimSpace(strings.ToLower(req.Preset))
	if !integrations.IsValidPreset(req.Preset) {
		writeError(w, http.StatusBadRequest, "unknown integration preset")
		return
	}
	req.URL = strings.TrimSpace(req.URL)
	if !isSafeIntegrationURL(req.URL) {
		writeError(w, http.StatusBadRequest, "invalid integration URL (must be http:// or https://)")
		return
	}
	secret := strings.TrimSpace(req.Secret)
	if secret == "" && req.AppID != "" {
		if existing, err := s.db.GetIntegration(req.AppID); err == nil && existing != nil {
			secret, _ = s.vault.Decrypt(existing.SecretEnc)
		}
	}
	res := s.integrations.Fetch(r.Context(), integrations.Config{
		AppID:    "",
		Preset:   strings.TrimSpace(strings.ToLower(req.Preset)),
		URL:      strings.TrimSpace(req.URL),
		Username: strings.TrimSpace(req.Username),
		Secret:   secret,
		Extra:    strings.TrimSpace(req.Extra),
		Enabled:  true,
	}, true)
	writeJSON(w, http.StatusOK, res)
}
