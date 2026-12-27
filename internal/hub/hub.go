package hub

import (
	"context"
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	"pulseglass/internal/alerts"
	"pulseglass/internal/collector"
	"pulseglass/internal/healthcheck"
	"pulseglass/internal/models"
	"pulseglass/internal/storage"
)

type WSMessage struct {
	Type        string                            `json:"type"` // "snapshot" | "init" | "services" | "maintenance"
	Snapshots   map[string]*models.MetricSnapshot `json:"snapshots,omitempty"`
	Snapshot    *models.MetricSnapshot            `json:"snapshot,omitempty"`
	Services    []models.ServiceStatus            `json:"services,omitempty"`
	Maintenance any                               `json:"maintenance,omitempty"`
}

type Hub struct {
	db            *storage.DB
	local         collector.Collector
	health        *healthcheck.Monitor
	alertEngine   *alerts.Engine
	localNodeID   string
	localNodeName string

	mu            sync.RWMutex
	snapshots     map[string]*models.MetricSnapshot
	nodeNames     map[string]string
	lastPersist   map[string]time.Time
	serviceStatus []models.ServiceStatus
	clients       map[*wsClient]bool
	interval      time.Duration
}

type wsClient struct {
	conn *websocket.Conn
	send chan []byte
}

func New(db *storage.DB, local collector.Collector, alertEngine *alerts.Engine, localNodeID, localNodeName string, interval time.Duration) *Hub {
	if interval < 500*time.Millisecond {
		interval = 2 * time.Second
	}
	h := &Hub{
		db:            db,
		local:         local,
		alertEngine:   alertEngine,
		localNodeID:   localNodeID,
		localNodeName: localNodeName,
		snapshots:     make(map[string]*models.MetricSnapshot),
		nodeNames:     make(map[string]string),
		lastPersist:   make(map[string]time.Time),
		serviceStatus: []models.ServiceStatus{},
		clients:       make(map[*wsClient]bool),
		interval:      interval,
	}
	h.health = healthcheck.NewMonitor(db, alertEngine, func(statuses []models.ServiceStatus) {
		h.mu.Lock()
		h.serviceStatus = statuses
		h.mu.Unlock()
		h.broadcast(WSMessage{
			Type:     "services",
			Services: statuses,
		})
	})
	return h
}

func (h *Hub) HealthMonitor() *healthcheck.Monitor {
	return h.health
}

func (h *Hub) SetInterval(d time.Duration) {
	if d < 500*time.Millisecond {
		d = 500 * time.Millisecond
	}
	h.mu.Lock()
	h.interval = d
	h.mu.Unlock()
}

func (h *Hub) RemoveNode(nodeID string) {
	h.mu.Lock()
	delete(h.snapshots, nodeID)
	delete(h.nodeNames, nodeID)
	delete(h.lastPersist, nodeID)
	h.mu.Unlock()
	if h.alertEngine != nil {
		h.alertEngine.RemoveNode(nodeID)
	}
}

func (h *Hub) RenameNode(nodeID, newName string) {
	h.mu.Lock()
	h.nodeNames[nodeID] = newName
	if nodeID == h.localNodeID {
		h.localNodeName = newName
	}
	var updatedSnap *models.MetricSnapshot
	if snap, ok := h.snapshots[nodeID]; ok && snap != nil {
		cp := *snap
		cp.NodeName = newName
		h.snapshots[nodeID] = &cp
		updatedSnap = &cp
	}
	h.mu.Unlock()

	if updatedSnap != nil {
		h.broadcast(WSMessage{
			Type:     "snapshot",
			Snapshot: updatedSnap,
		})
	}
}

func (h *Hub) BroadcastMaintenance(evt any) {
	h.broadcast(WSMessage{
		Type:        "maintenance",
		Maintenance: evt,
	})
}

func (h *Hub) Start(ctx context.Context) {
	if existing, err := h.db.ListNodes(); err == nil {
		h.mu.Lock()
		for _, n := range existing {
			if n.Name != "" {
				h.nodeNames[n.ID] = n.Name
				if n.ID == h.localNodeID {
					h.localNodeName = n.Name
				}
			}
		}
		h.mu.Unlock()
	}

	_ = h.db.UpsertNode(&models.Node{
		ID:      h.localNodeID,
		Name:    h.localNodeName,
		IsLocal: true,
		Status:  "online",
	}, "")

	go h.localCollectLoop(ctx)
	h.health.Start(ctx)
	go h.maintenanceLoop(ctx)
}

func (h *Hub) localCollectLoop(ctx context.Context) {
	for {
		snap, err := h.local.Collect(ctx)
		if err != nil {
			log.Printf("hub: local collect error: %v", err)
		} else if snap != nil {
			h.IngestSnapshot(ctx, snap, true)
		}

		h.mu.RLock()
		wait := h.interval
		h.mu.RUnlock()

		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

func (h *Hub) CheckServicesNow(ctx context.Context) {
	h.health.CheckNow(ctx)
}

func (h *Hub) maintenanceLoop(ctx context.Context) {
	offlineTicker := time.NewTicker(15 * time.Second)
	purgeTicker := time.NewTicker(1 * time.Hour)
	defer offlineTicker.Stop()
	defer purgeTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-offlineTicker.C:
			h.checkOfflineNodes(ctx)
		case <-purgeTicker.C:
			settings, _ := h.db.GetAppSettings()
			if err := h.db.PurgeOldMetrics(settings.RetentionDays); err != nil {
				log.Printf("hub: purge metrics error: %v", err)
			}
			if err := h.db.PurgeOldServiceChecks(settings.RetentionDays); err != nil {
				log.Printf("hub: purge service_checks error: %v", err)
			}
			auditRetention := settings.RetentionDays
			if auditRetention < 30 {
				auditRetention = 30
			}
			if err := h.db.PurgeOldAlertEvents(auditRetention); err != nil {
				log.Printf("hub: purge alert_events error: %v", err)
			}
			if err := h.db.PurgeOldMaintenanceJobs(auditRetention); err != nil {
				log.Printf("hub: purge maintenance_jobs error: %v", err)
			}
		}
	}
}

func (h *Hub) checkOfflineNodes(ctx context.Context) {
	nodes, err := h.db.ListNodes()
	if err != nil {
		return
	}
	now := time.Now().UTC()
	for _, n := range nodes {
		if n.IsLocal || n.Status != "online" || n.LastSeen == nil {
			continue
		}
		if now.Sub(*n.LastSeen) > 30*time.Second {
			_ = h.db.SetNodeStatus(n.ID, "offline")
			h.alertEngine.EvaluateOffline(ctx, n)
		}
	}
}

func (h *Hub) IngestSnapshot(ctx context.Context, snap *models.MetricSnapshot, isLocal bool) {
	h.mu.Lock()
	if customName, ok := h.nodeNames[snap.NodeID]; ok && customName != "" {
		snap.NodeName = customName
	} else if snap.NodeName != "" {
		h.nodeNames[snap.NodeID] = snap.NodeName
	}
	svcCopy := make([]models.ServiceStatus, len(h.serviceStatus))
	copy(svcCopy, h.serviceStatus)
	snap.Services = svcCopy
	h.snapshots[snap.NodeID] = snap
	lastP := h.lastPersist[snap.NodeID]
	shouldPersist := time.Since(lastP) >= 15*time.Second
	if shouldPersist {
		h.lastPersist[snap.NodeID] = time.Now()
	}
	h.mu.Unlock()

	if err := h.db.UpsertNode(&models.Node{
		ID:       snap.NodeID,
		Name:     snap.NodeName,
		Hostname: snap.Hostname,
		IPLAN:    snap.Network.IPLAN,
		IPWAN:    snap.Network.IPWAN,
		OS:       snap.Platform,
		Kernel:   snap.Kernel,
		IsLocal:  isLocal,
		Status:   "online",
	}, ""); err != nil {
		log.Printf("hub: upsert node %s error: %v", snap.NodeID, err)
	}

	if shouldPersist {
		maxDisk := 0.0
		for _, d := range snap.Disks {
			if d.UsedPercent > maxDisk {
				maxDisk = d.UsedPercent
			}
		}
		if err := h.db.InsertMetricPoint(snap.NodeID, models.MetricHistoryPoint{
			Timestamp:      snap.Timestamp,
			CPUPercent:     snap.CPUPercent,
			RAMPercent:     snap.RAMPercent,
			RAMUsedBytes:   snap.RAMUsed,
			RAMTotalBytes:  snap.RAMTotal,
			TempCelsius:    snap.TempCelsius,
			Load1:          snap.Load1,
			NetRxBps:       snap.Network.RxBps,
			NetTxBps:       snap.Network.TxBps,
			PingGwMs:       snap.Network.PingGwMs,
			PingDNSMs:      snap.Network.PingDNSMs,
			PingJitterMs:   snap.Network.PingJitterMs,
			DiskMaxPercent: maxDisk,
		}); err != nil {
			log.Printf("hub: insert metric point for %s error: %v", snap.NodeID, err)
		}
	}

	h.alertEngine.EvaluateSnapshot(ctx, snap)

	h.broadcast(WSMessage{
		Type:     "snapshot",
		Snapshot: snap,
	})
}

func (h *Hub) GetSnapshots() map[string]*models.MetricSnapshot {
	h.mu.RLock()
	defer h.mu.RUnlock()
	out := make(map[string]*models.MetricSnapshot, len(h.snapshots))
	for k, v := range h.snapshots {
		out[k] = v
	}
	return out
}

func (h *Hub) GetServiceStatuses() []models.ServiceStatus {
	h.mu.RLock()
	defer h.mu.RUnlock()
	cp := make([]models.ServiceStatus, len(h.serviceStatus))
	copy(cp, h.serviceStatus)
	return cp
}

func (h *Hub) RegisterClient(conn *websocket.Conn) {
	c := &wsClient{
		conn: conn,
		send: make(chan []byte, 64),
	}

	h.mu.Lock()
	h.clients[c] = true
	initMsg := WSMessage{
		Type:      "init",
		Snapshots: make(map[string]*models.MetricSnapshot, len(h.snapshots)),
		Services:  h.serviceStatus,
	}
	for k, v := range h.snapshots {
		initMsg.Snapshots[k] = v
	}
	h.mu.Unlock()

	if data, err := json.Marshal(initMsg); err == nil {
		select {
		case c.send <- data:
		default:
		}
	}

	go h.writePump(c)
	h.readPump(c)
}

func (h *Hub) broadcast(msg WSMessage) {
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.clients {
		select {
		case c.send <- data:
		default:
		}
	}
}

func (h *Hub) readPump(c *wsClient) {
	defer func() {
		h.mu.Lock()
		delete(h.clients, c)
		h.mu.Unlock()
		close(c.send)
		_ = c.conn.Close()
	}()
	c.conn.SetReadLimit(4096)
	_ = c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})
	for {
		if _, _, err := c.conn.ReadMessage(); err != nil {
			return
		}
	}
}

func (h *Hub) writePump(c *wsClient) {
	ticker := time.NewTicker(25 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
