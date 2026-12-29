package healthcheck

import (
	"context"
	"crypto/tls"
	"io"
	"log"
	"net"
	"net/http"
	"sync"
	"time"

	"pulseglass/internal/alerts"
	"pulseglass/internal/models"
	"pulseglass/internal/storage"
)

const (
	workerPoolSize = 8
	checkTimeout   = 5 * time.Second
	defaultInterval = 15 * time.Second
)

// Monitor runs background service health checks using a fixed 8-worker pool,
// an IPv4 DNS cache, RWMutex-protected state, SQLite history (7-day purge),
// and automatic up->down / down->up transition alerts.
type Monitor struct {
	db          *storage.DB
	alertEngine *alerts.Engine
	dnsCache    *DNSCache
	httpClient  *http.Client
	dialer      *net.Dialer
	onUpdate    func([]models.ServiceStatus)

	mu        sync.RWMutex
	sweepMu   sync.Mutex // serializes CheckNow sweeps to avoid duplicate transition alerts
	statuses  map[string]models.ServiceStatus
	order     []string
	prevState map[string]bool // serviceID -> previous up state (for transition alerts)
}

func NewMonitor(db *storage.DB, alertEngine *alerts.Engine, onUpdate func([]models.ServiceStatus)) *Monitor {
	dnsCache := NewDNSCache()
	dialer := &net.Dialer{
		Timeout:   4 * time.Second,
		KeepAlive: 30 * time.Second,
	}
	transport := &http.Transport{
		ForceAttemptHTTP2: true,
		DialContext:           dnsCache.DialContext(dialer),
		TLSClientConfig:       &tls.Config{InsecureSkipVerify: true}, // homelab self-signed certs
		MaxIdleConns:          32,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   4 * time.Second,
		ResponseHeaderTimeout: 5 * time.Second,
	}
	return &Monitor{
		db:          db,
		alertEngine: alertEngine,
		dnsCache:    dnsCache,
		dialer:      dialer,
		httpClient: &http.Client{
			Transport: transport,
			Timeout:   checkTimeout,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 5 {
					return http.ErrUseLastResponse
				}
				return nil
			},
		},
		onUpdate:  onUpdate,
		statuses:  make(map[string]models.ServiceStatus),
		prevState: make(map[string]bool),
	}
}

func (m *Monitor) Start(ctx context.Context) {
	go m.loop(ctx)
}

func (m *Monitor) loop(ctx context.Context) {
	m.CheckNow(ctx)
	checkTicker := time.NewTicker(defaultInterval)
	purgeTicker := time.NewTicker(1 * time.Hour)
	defer checkTicker.Stop()
	defer purgeTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-checkTicker.C:
			m.CheckNow(ctx)
		case <-purgeTicker.C:
			if err := m.db.PurgeOldServiceChecks(7); err != nil {
				log.Printf("healthcheck: purge error: %v", err)
			}
		}
	}
}

// GetStatuses returns an instant O(n) snapshot of all service health states via RWMutex.
func (m *Monitor) GetStatuses() []models.ServiceStatus {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]models.ServiceStatus, 0, len(m.order))
	for _, id := range m.order {
		if st, ok := m.statuses[id]; ok {
			out = append(out, st)
		}
	}
	return out
}

// CheckNow executes a full healthcheck sweep across all enabled services using an 8-worker pool.
func (m *Monitor) CheckNow(ctx context.Context) []models.ServiceStatus {
	m.sweepMu.Lock()
	defer m.sweepMu.Unlock()

	services, err := m.db.ListServices()
	if err != nil {
		log.Printf("healthcheck: list services error: %v", err)
		return nil
	}

	enabled := make([]models.MonitoredService, 0, len(services))
	for _, s := range services {
		if s.Enabled {
			enabled = append(enabled, s)
		}
	}

	if len(enabled) == 0 {
		m.mu.Lock()
		m.statuses = make(map[string]models.ServiceStatus)
		m.order = nil
		m.prevState = make(map[string]bool)
		m.mu.Unlock()
		if m.onUpdate != nil {
			m.onUpdate([]models.ServiceStatus{})
		}
		return []models.ServiceStatus{}
	}

	jobs := make(chan models.MonitoredService, len(enabled))
	results := make(chan models.ServiceStatus, len(enabled))

	workers := workerPoolSize
	if len(enabled) < workers {
		workers = len(enabled)
	}

	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for svc := range jobs {
				results <- m.checkOne(ctx, svc)
			}
		}()
	}

	for _, svc := range enabled {
		jobs <- svc
	}
	close(jobs)

	wg.Wait()
	close(results)

	resMap := make(map[string]models.ServiceStatus, len(enabled))
	for st := range results {
		resMap[st.ID] = st
	}

	ordered := make([]models.ServiceStatus, 0, len(enabled))
	orderIDs := make([]string, 0, len(enabled))
	for _, svc := range enabled {
		if st, ok := resMap[svc.ID]; ok {
			ordered = append(ordered, st)
			orderIDs = append(orderIDs, svc.ID)
		}
	}

	// Detect transitions (up -> down / down -> up)
	type transition struct {
		svc models.ServiceStatus
		up  bool
	}
	var transitions []transition

	m.mu.Lock()
	m.statuses = resMap
	m.order = orderIDs
	nextPrev := make(map[string]bool, len(ordered))
	for _, st := range ordered {
		if prevUp, seen := m.prevState[st.ID]; seen && prevUp != st.Up {
			transitions = append(transitions, transition{svc: st, up: st.Up})
		}
		nextPrev[st.ID] = st.Up
	}
	m.prevState = nextPrev
	m.mu.Unlock()

	if err := m.db.InsertServiceChecks(ordered); err != nil {
		log.Printf("healthcheck: insert checks error: %v", err)
	}

	if m.alertEngine != nil {
		for _, tr := range transitions {
			go m.alertEngine.NotifyServiceTransition(context.Background(), tr.svc, tr.up)
		}
	}

	if m.onUpdate != nil {
		m.onUpdate(ordered)
	}
	return ordered
}

func (m *Monitor) checkOne(ctx context.Context, s models.MonitoredService) models.ServiceStatus {
	scope := s.Scope
	if scope != "external" {
		scope = "internal"
	}
	st := models.ServiceStatus{
		ID:        s.ID,
		Name:      s.Name,
		Type:      s.Type,
		Target:    s.Target,
		Scope:     scope,
		CheckedAt: time.Now().Unix(),
	}

	start := time.Now()
	if s.Type == "tcp" {
		dialFn := m.dnsCache.DialContext(m.dialer)
		conn, err := dialFn(ctx, "tcp", s.Target)
		st.LatencyMs = time.Since(start).Milliseconds()
		if err != nil {
			st.Up = false
			st.Error = err.Error()
			return st
		}
		_ = conn.Close()
		st.Up = true
		return st
	}

	// HTTP(S): try HEAD first, fallback to GET on 400 / 405 / 501
	code, statusText, err := m.doHTTP(ctx, http.MethodHead, s.Target)
	if err == nil && (code == http.StatusBadRequest || code == http.StatusMethodNotAllowed || code == http.StatusNotImplemented) {
		code, statusText, err = m.doHTTP(ctx, http.MethodGet, s.Target)
	}
	st.LatencyMs = time.Since(start).Milliseconds()
	if err != nil {
		st.Up = false
		st.Error = err.Error()
		return st
	}

	// 2xx / 3xx / 401 / 403 are considered UP (SSO / Cosmos Cloud compatible)
	st.Up = isStatusCodeUp(code)
	if !st.Up {
		st.Error = statusText
	}
	return st
}

func (m *Monitor) doHTTP(ctx context.Context, method, target string) (int, string, error) {
	req, err := http.NewRequestWithContext(ctx, method, target, nil)
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("User-Agent", "PulseGlass-Healthcheck/1.0")
	resp, err := m.httpClient.Do(req)
	if err != nil {
		return 0, "", err
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	_ = resp.Body.Close()
	return resp.StatusCode, resp.Status, nil
}

func isStatusCodeUp(code int) bool {
	if code >= 200 && code < 400 {
		return true
	}
	return code == http.StatusUnauthorized || code == http.StatusForbidden
}
