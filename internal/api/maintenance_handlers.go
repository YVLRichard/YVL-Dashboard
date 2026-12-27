package api

import (
	"context"
	"net/http"
	"strings"

	"pulseglass/internal/models"
)

func (s *Server) handleMaintenanceOverview(w http.ResponseWriter, r *http.Request) {
	nodes, err := s.maint.GetOverview()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load maintenance overview")
		return
	}
	jobs, _ := s.db.ListMaintenanceJobs(20)
	writeJSON(w, http.StatusOK, map[string]any{
		"nodes":           nodes,
		"jobs":            jobs,
		"public_key":      s.maint.PublicKey(),
		"install_command": s.maint.InstallCommand(),
	})
}

func (s *Server) handleSaveMaintenanceSSH(w http.ResponseWriter, r *http.Request) {
	nodeID := r.PathValue("id")
	var req struct {
		SSHHost string `json:"ssh_host"`
		SSHPort int    `json:"ssh_port"`
		SSHUser string `json:"ssh_user"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid ssh config payload")
		return
	}
	req.SSHHost = strings.TrimSpace(req.SSHHost)
	req.SSHUser = strings.TrimSpace(req.SSHUser)
	if req.SSHHost == "" || req.SSHUser == "" {
		writeError(w, http.StatusBadRequest, "ssh_host and ssh_user are required")
		return
	}
	if req.SSHPort <= 0 || req.SSHPort > 65535 {
		req.SSHPort = 22
	}

	cfg := models.MaintenanceConfig{
		NodeID:  nodeID,
		SSHHost: req.SSHHost,
		SSHPort: req.SSHPort,
		SSHUser: req.SSHUser,
	}
	if err := s.db.SaveMaintenanceConfig(cfg); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save ssh config")
		return
	}

	// Trigger immediate check in background
	go func() {
		_, _ = s.maint.CheckNode(context.Background(), nodeID)
	}()

	writeJSON(w, http.StatusOK, cfg)
}

func (s *Server) handleMaintenanceCheck(w http.ResponseWriter, r *http.Request) {
	var req struct {
		NodeID string `json:"node_id"`
	}
	_ = decodeJSON(r, &req)

	if strings.TrimSpace(req.NodeID) != "" {
		st, err := s.maint.CheckNode(r.Context(), strings.TrimSpace(req.NodeID))
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{"status": st, "error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": st})
		return
	}

	s.maint.CheckAll(r.Context())
	nodes, _ := s.maint.GetOverview()
	writeJSON(w, http.StatusOK, map[string]any{"nodes": nodes})
}

func (s *Server) handleMaintenanceUpgrade(w http.ResponseWriter, r *http.Request) {
	var req struct {
		NodeIDs []string `json:"node_ids"`
	}
	if err := decodeJSON(r, &req); err != nil || len(req.NodeIDs) == 0 {
		writeError(w, http.StatusBadRequest, "node_ids is required")
		return
	}

	started, err := s.maint.UpgradeNodes(r.Context(), req.NodeIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{
		"started": started,
	})
}

func (s *Server) handleMaintenanceJobs(w http.ResponseWriter, r *http.Request) {
	jobs, err := s.db.ListMaintenanceJobs(30)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load jobs")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"jobs": jobs})
}

func (s *Server) handleMaintenanceReboot(w http.ResponseWriter, r *http.Request) {
	nodeID := r.PathValue("id")
	if err := s.maint.RebootNode(r.Context(), nodeID); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
