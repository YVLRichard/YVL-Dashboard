package api

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"pulseglass/internal/models"
)

func (s *Server) handleListServices(w http.ResponseWriter, r *http.Request) {
	services, err := s.db.ListServices()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load services")
		return
	}
	statuses := s.hub.GetServiceStatuses()
	statusMap := make(map[string]models.ServiceStatus, len(statuses))
	for _, st := range statuses {
		statusMap[st.ID] = st
	}

	summaries := make([]models.ServiceSummary, 0, len(services))
	for _, svc := range services {
		up24, up7, avgLat, _ := s.db.GetServiceStats(svc.ID)
		beats, _ := s.db.GetRecentServiceChecks(svc.ID, 50)
		if beats == nil {
			beats = []models.ServiceCheck{}
		}
		var cur *models.ServiceStatus
		if st, ok := statusMap[svc.ID]; ok {
			stCopy := st
			cur = &stCopy
		}
		summaries = append(summaries, models.ServiceSummary{
			Service:      svc,
			Current:      cur,
			Uptime24h:    up24,
			Uptime7d:     up7,
			AvgLatencyMs: avgLat,
			Heartbeats:   beats,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"services":  services,
		"statuses":  statuses,
		"summaries": summaries,
	})
}

func (s *Server) handleServiceHistory(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	rangeStr := r.URL.Query().Get("range")
	if rangeStr != "1h" && rangeStr != "24h" && rangeStr != "7d" {
		rangeStr = "1h"
	}

	points, incidents, err := s.db.GetServiceHistory(id, rangeStr)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load service history")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"service_id": id,
		"range":      rangeStr,
		"points":     points,
		"incidents":  incidents,
	})
}

func (s *Server) handlePublicStatus(w http.ResponseWriter, r *http.Request) {
	settings, _ := s.db.GetAppSettings()
	services, err := s.db.ListServices()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load status")
		return
	}

	statuses := s.hub.GetServiceStatuses()
	statusMap := make(map[string]models.ServiceStatus, len(statuses))
	for _, st := range statuses {
		statusMap[st.ID] = st
	}

	publicList := make([]models.PublicServiceSummary, 0, len(services))
	for _, svc := range services {
		if !svc.Enabled {
			continue
		}
		up24, up7, avgLat, _ := s.db.GetServiceStats(svc.ID)
		rawBeats, _ := s.db.GetRecentServiceChecks(svc.ID, 50)
		// Strip internal error strings on public endpoint
		safeBeats := make([]models.ServiceCheck, 0, len(rawBeats))
		for _, b := range rawBeats {
			safeBeats = append(safeBeats, models.ServiceCheck{
				Up:        b.Up,
				LatencyMs: b.LatencyMs,
				CheckedAt: b.CheckedAt,
			})
		}

		item := models.PublicServiceSummary{
			ID:           svc.ID,
			Name:         svc.Name,
			Type:         svc.Type,
			Scope:        svc.Scope,
			Uptime24h:    up24,
			Uptime7d:     up7,
			AvgLatencyMs: avgLat,
			Heartbeats:   safeBeats,
		}
		if st, ok := statusMap[svc.ID]; ok {
			item.Up = st.Up
			item.LatencyMs = st.LatencyMs
			item.CheckedAt = st.CheckedAt
		} else if len(safeBeats) > 0 {
			last := safeBeats[len(safeBeats)-1]
			item.Up = last.Up
			item.LatencyMs = last.LatencyMs
			item.CheckedAt = last.CheckedAt
		}
		publicList = append(publicList, item)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"title":           settings.Title,
		"logo_url":        settings.LogoURL,
		"theme":           settings.Theme,
		"accent_color":    settings.AccentColor,
		"background_mode": settings.BackgroundMode,
		"updated_at":      time.Now().Unix(),
		"services":        publicList,
	})
}

func (s *Server) handleCreateService(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name        string `json:"name"`
		Type        string `json:"type"`
		Target      string `json:"target"`
		Scope       string `json:"scope"`
		IntervalSec int    `json:"interval_sec"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid service payload")
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Target = strings.TrimSpace(req.Target)
	req.Scope = strings.TrimSpace(strings.ToLower(req.Scope))
	if req.Name == "" || req.Target == "" {
		writeError(w, http.StatusBadRequest, "name and target are required")
		return
	}
	if req.Type != "http" && req.Type != "tcp" {
		writeError(w, http.StatusBadRequest, "type must be 'http' or 'tcp'")
		return
	}
	if req.Type == "http" && !isSafeIntegrationURL(req.Target) {
		writeError(w, http.StatusBadRequest, "http target must be a valid http:// or https:// URL")
		return
	}
	if req.Scope == "" {
		req.Scope = "internal"
	}
	if req.Scope != "internal" && req.Scope != "external" {
		writeError(w, http.StatusBadRequest, "scope must be 'internal' or 'external'")
		return
	}
	if req.IntervalSec < 10 {
		req.IntervalSec = 30
	}

	svc := models.MonitoredService{
		ID:          uuid.NewString(),
		Name:        req.Name,
		Type:        req.Type,
		Target:      req.Target,
		Scope:       req.Scope,
		IntervalSec: req.IntervalSec,
		Enabled:     true,
	}
	if err := s.db.CreateService(svc); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create service")
		return
	}

	go s.hub.CheckServicesNow(context.Background())

	writeJSON(w, http.StatusCreated, svc)
}

func (s *Server) handleServicesHealth(w http.ResponseWriter, r *http.Request) {
	statuses := s.hub.HealthMonitor().GetStatuses()
	upCount := 0
	downCount := 0
	for _, st := range statuses {
		if st.Up {
			upCount++
		} else {
			downCount++
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"checked_at": time.Now().Unix(),
		"total":      len(statuses),
		"up":         upCount,
		"down":       downCount,
		"services":   statuses,
	})
}

func (s *Server) handleServicesHealthHistory(w http.ResponseWriter, r *http.Request) {
	rangeStr := r.URL.Query().Get("range")
	if rangeStr != "1h" && rangeStr != "24h" && rangeStr != "7d" {
		rangeStr = "24h"
	}
	serviceID := strings.TrimSpace(r.URL.Query().Get("service_id"))
	if serviceID != "" {
		points, incidents, err := s.db.GetServiceHistory(serviceID, rangeStr)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to load service health history")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"service_id": serviceID,
			"range":      rangeStr,
			"points":     points,
			"incidents":  incidents,
		})
		return
	}

	services, err := s.db.ListServices()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load services")
		return
	}
	historyByService := make(map[string]any, len(services))
	for _, svc := range services {
		points, incidents, err := s.db.GetServiceHistory(svc.ID, rangeStr)
		if err != nil {
			continue
		}
		up24, up7, avgLat, _ := s.db.GetServiceStats(svc.ID)
		historyByService[svc.ID] = map[string]any{
			"name":           svc.Name,
			"uptime_24h":     up24,
			"uptime_7d":      up7,
			"avg_latency_ms": avgLat,
			"points":         points,
			"incidents":      incidents,
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"range":    rangeStr,
		"services": historyByService,
	})
}

func (s *Server) handleUpdateService(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	existing, err := s.db.GetService(id)
	if err != nil || existing == nil {
		writeError(w, http.StatusNotFound, "service not found")
		return
	}

	var req struct {
		Name        *string `json:"name"`
		Type        *string `json:"type"`
		Target      *string `json:"target"`
		Scope       *string `json:"scope"`
		IntervalSec *int    `json:"interval_sec"`
		Enabled     *bool   `json:"enabled"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid service update payload")
		return
	}

	updated := *existing
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if name == "" {
			writeError(w, http.StatusBadRequest, "name cannot be empty")
			return
		}
		updated.Name = name
	}
	if req.Type != nil {
		typ := strings.TrimSpace(strings.ToLower(*req.Type))
		if typ != "http" && typ != "tcp" {
			writeError(w, http.StatusBadRequest, "type must be 'http' or 'tcp'")
			return
		}
		updated.Type = typ
	}
	if req.Target != nil {
		target := strings.TrimSpace(*req.Target)
		if target == "" {
			writeError(w, http.StatusBadRequest, "target cannot be empty")
			return
		}
		updated.Target = target
	}
	if req.Scope != nil {
		scope := strings.TrimSpace(strings.ToLower(*req.Scope))
		if scope != "internal" && scope != "external" {
			writeError(w, http.StatusBadRequest, "scope must be 'internal' or 'external'")
			return
		}
		updated.Scope = scope
	}
	if req.IntervalSec != nil {
		interval := *req.IntervalSec
		if interval < 10 {
			interval = 10
		}
		updated.IntervalSec = interval
	}
	if req.Enabled != nil {
		updated.Enabled = *req.Enabled
	}

	if updated.Type == "http" && !isSafeIntegrationURL(updated.Target) {
		writeError(w, http.StatusBadRequest, "http target must be a valid http:// or https:// URL")
		return
	}

	if err := s.db.UpdateService(updated); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update service")
		return
	}
	go s.hub.CheckServicesNow(context.Background())
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleDeleteService(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := s.db.DeleteService(id); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete service")
		return
	}
	go s.hub.CheckServicesNow(context.Background())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
