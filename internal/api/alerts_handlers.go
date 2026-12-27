package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"pulseglass/internal/alerts"
	"pulseglass/internal/models"
)

func redactChannelConfig(raw string) string {
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return "{}"
	}
	for _, secretKey := range []string{"token", "bot_token", "webhook_url", "secret", "api_key", "password"} {
		if _, ok := m[secretKey]; ok {
			m[secretKey] = "***"
		}
	}
	if headers, ok := m["headers"].(map[string]any); ok {
		redacted := make(map[string]any, len(headers))
		for k := range headers {
			redacted[k] = "***"
		}
		m["headers"] = redacted
	}
	out, err := json.Marshal(m)
	if err != nil {
		return "{}"
	}
	return string(out)
}

func (s *Server) handleListChannels(w http.ResponseWriter, r *http.Request) {
	channels, err := s.db.ListNotificationChannels()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load channels")
		return
	}
	for i := range channels {
		plain, err := s.vault.Decrypt(channels[i].ConfigJSON)
		if err != nil {
			channels[i].ConfigJSON = "{}"
			continue
		}
		channels[i].ConfigJSON = redactChannelConfig(plain)
	}
	writeJSON(w, http.StatusOK, map[string]any{"channels": channels})
}

func (s *Server) handleCreateChannel(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name   string          `json:"name"`
		Type   string          `json:"type"`
		Config json.RawMessage `json:"config"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid channel payload")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		writeError(w, http.StatusBadRequest, "channel name is required")
		return
	}
	if !alerts.IsNotifierSupported(req.Type) {
		writeError(w, http.StatusBadRequest, "unsupported notification channel type")
		return
	}

	plainConfig := string(req.Config)
	ch := models.NotificationChannel{
		ID:         uuid.NewString(),
		Name:       req.Name,
		Type:       req.Type,
		ConfigJSON: plainConfig,
		Enabled:    true,
	}
	if _, err := alerts.BuildNotifier(ch); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	encCfg, err := s.vault.Encrypt(plainConfig)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to encrypt channel config")
		return
	}
	ch.ConfigJSON = encCfg
	if err := s.db.CreateNotificationChannel(ch); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create channel")
		return
	}
	ch.ConfigJSON = redactChannelConfig(plainConfig)
	writeJSON(w, http.StatusCreated, ch)
}

func (s *Server) handleDeleteChannel(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := s.db.DeleteNotificationChannel(id); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete channel")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleTestChannel(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	ch, err := s.db.GetNotificationChannel(id)
	if err != nil || ch == nil {
		writeError(w, http.StatusNotFound, "channel not found")
		return
	}
	if plain, err := s.vault.Decrypt(ch.ConfigJSON); err == nil {
		ch.ConfigJSON = plain
	}

	notifier, err := alerts.BuildNotifier(*ch)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()

	if err := notifier.Send(ctx, alerts.Notification{
		Title:    "PulseGlass — Test de notification",
		Message:  "Connexion réussie avec le canal " + ch.Name + " !",
		Severity: "info",
		NodeID:   "local",
	}); err != nil {
		writeError(w, http.StatusBadGateway, "échec de l'envoi: "+err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListRules(w http.ResponseWriter, r *http.Request) {
	rules, err := s.db.ListAlertRules()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load alert rules")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"rules": rules})
}

func (s *Server) handleCreateRule(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name        string  `json:"name"`
		NodeID      string  `json:"node_id"`
		Metric      string  `json:"metric"`
		Threshold   float64 `json:"threshold"`
		DurationSec int     `json:"duration_sec"`
		ChannelID   string  `json:"channel_id"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid rule payload")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || req.ChannelID == "" {
		writeError(w, http.StatusBadRequest, "name and channel_id are required")
		return
	}
	if req.NodeID == "" {
		req.NodeID = "*"
	}
	switch req.Metric {
	case "cpu", "ram", "disk", "temp", "offline":
	default:
		writeError(w, http.StatusBadRequest, "invalid metric")
		return
	}
	if req.DurationSec < 0 {
		req.DurationSec = 30
	}

	rule := models.AlertRule{
		ID:          uuid.NewString(),
		Name:        req.Name,
		NodeID:      req.NodeID,
		Metric:      req.Metric,
		Threshold:   req.Threshold,
		DurationSec: req.DurationSec,
		ChannelID:   req.ChannelID,
		Enabled:     true,
	}
	if err := s.db.CreateAlertRule(rule); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create alert rule")
		return
	}
	writeJSON(w, http.StatusCreated, rule)
}

func (s *Server) handleDeleteRule(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := s.db.DeleteAlertRule(id); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete alert rule")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListEvents(w http.ResponseWriter, r *http.Request) {
	events, err := s.db.ListAlertEvents(100)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load alert events")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
}
