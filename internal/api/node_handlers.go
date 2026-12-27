package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"pulseglass/internal/auth"
	"pulseglass/internal/models"
)

func (s *Server) handleListNodes(w http.ResponseWriter, r *http.Request) {
	nodes, err := s.db.ListNodes()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load nodes")
		return
	}
	snaps := s.hub.GetSnapshots()
	writeJSON(w, http.StatusOK, map[string]any{
		"nodes":     nodes,
		"snapshots": snaps,
	})
}

func (s *Server) handleRenameNode(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "node id is required")
		return
	}
	var req struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || len(req.Name) > 64 {
		writeError(w, http.StatusBadRequest, "name is required (max 64 chars)")
		return
	}

	found, err := s.db.RenameNode(id, req.Name)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to rename node")
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, "node not found")
		return
	}
	s.hub.RenameNode(id, req.Name)
	writeJSON(w, http.StatusOK, map[string]string{
		"id":   id,
		"name": req.Name,
	})
}

func (s *Server) handleDeleteNode(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if id == "" || id == "local" {
		writeError(w, http.StatusBadRequest, "cannot delete local node")
		return
	}
	if err := s.db.DeleteNode(id); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete node")
		return
	}
	s.hub.RemoveNode(id)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleNodeHistory(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	rangeStr := r.URL.Query().Get("range")
	if rangeStr != "1h" && rangeStr != "24h" && rangeStr != "7d" {
		rangeStr = "1h"
	}

	pts, err := s.db.GetMetricHistory(id, rangeStr)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load metric history")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"node_id": id,
		"range":   rangeStr,
		"points":  pts,
	})
}

func (s *Server) handleListTokens(w http.ResponseWriter, r *http.Request) {
	tokens, err := s.db.ListEnrollmentTokens()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load tokens")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"tokens": tokens})
}

func (s *Server) handleCreateToken(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name       string `json:"name"`
		TTLMinutes int    `json:"ttl_minutes"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || len(req.Name) > 64 {
		writeError(w, http.StatusBadRequest, "name is required (max 64 chars)")
		return
	}
	if req.TTLMinutes <= 0 || req.TTLMinutes > 10080 {
		req.TTLMinutes = 60
	}

	rawToken, err := auth.GenerateRandomToken(24)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate token")
		return
	}
	tokenID := uuid.NewString()
	expiresAt := time.Now().UTC().Add(time.Duration(req.TTLMinutes) * time.Minute)
	tokenHash := auth.HashTokenSHA256(rawToken)

	if err := s.db.CreateEnrollmentToken(tokenID, req.Name, tokenHash, expiresAt); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save token")
		return
	}

	writeJSON(w, http.StatusCreated, models.EnrollmentToken{
		ID:        tokenID,
		Name:      req.Name,
		Token:     rawToken,
		Used:      false,
		ExpiresAt: expiresAt,
		CreatedAt: time.Now().UTC(),
	})
}

func (s *Server) handleDeleteToken(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := s.db.DeleteEnrollmentToken(id); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete token")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
