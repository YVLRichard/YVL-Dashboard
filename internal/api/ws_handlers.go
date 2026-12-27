package api

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"pulseglass/internal/auth"
	"pulseglass/internal/models"
)

var wsUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 16384,
	CheckOrigin: func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		if origin == "" {
			return true
		}
		u, err := url.Parse(origin)
		if err != nil {
			return false
		}
		return strings.EqualFold(u.Host, r.Host)
	},
}

func (s *Server) handleMetricsWS(w http.ResponseWriter, r *http.Request) {
	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("ws: upgrade failed: %v", err)
		return
	}
	s.hub.RegisterClient(conn)
}

func (s *Server) handleAgentWS(w http.ResponseWriter, r *http.Request) {
	authHeader := r.Header.Get("Authorization")
	if !strings.HasPrefix(authHeader, "Bearer ") {
		writeError(w, http.StatusUnauthorized, "missing agent token")
		return
	}
	rawToken := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	if rawToken == "" {
		writeError(w, http.StatusUnauthorized, "empty agent token")
		return
	}

	tokenHash := auth.HashTokenSHA256(rawToken)
	nodeID, nodeName, valid, err := s.db.ValidateAgentToken(tokenHash)
	if err != nil || !valid {
		writeError(w, http.StatusUnauthorized, "invalid or expired agent token")
		return
	}

	upgrader := websocket.Upgrader{
		ReadBufferSize:  16384,
		WriteBufferSize: 4096,
		CheckOrigin:     func(r *http.Request) bool { return true },
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer func() {
		_ = conn.Close()
		_ = s.db.SetNodeStatus(nodeID, "offline")
		log.Printf("agent disconnected: %s (%s)", nodeName, nodeID)
	}()

	log.Printf("agent connected: %s (%s)", nodeName, nodeID)
	conn.SetReadLimit(512 * 1024)

	for {
		_ = conn.SetReadDeadline(time.Now().Add(45 * time.Second))
		_, data, err := conn.ReadMessage()
		if err != nil {
			return
		}
		var snap models.MetricSnapshot
		if err := json.Unmarshal(data, &snap); err != nil {
			continue
		}
		snap.NodeID = nodeID
		if nodeName != "" {
			snap.NodeName = nodeName
		}
		s.hub.IngestSnapshot(context.Background(), &snap, false)
	}
}
