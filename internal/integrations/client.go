package integrations

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strings"
	"sync"
	"time"
)

const maxResponseBytes = 2 << 20 // 2 MiB safety cap

// Fetcher is the extensible plugin signature for any integration preset.
// Adding a new integration only requires registering a Fetcher via RegisterFetcher.
type Fetcher func(ctx context.Context, m *Manager, base string, cfg Config) ([]StatItem, error)

type cacheEntry struct {
	resp      StatsResponse
	expiresAt time.Time
}

type Manager struct {
	client   *http.Client
	mu       sync.RWMutex
	cache    map[string]cacheEntry
	fetchers map[string]Fetcher
}

var (
	cloudOnlyPresets = map[string]bool{
		"github":     true,
		"tailscale":  true,
		"cloudflare": true,
	}
)

func NewManager() *Manager {
	tr := &http.Transport{
		ForceAttemptHTTP2: true,
		TLSClientConfig:     &tls.Config{InsecureSkipVerify: true},
		MaxIdleConns:        32,
		MaxIdleConnsPerHost: 4,
		IdleConnTimeout:     60 * time.Second,
		TLSHandshakeTimeout: 5 * time.Second,
	}
	m := &Manager{
		client: &http.Client{
			Transport: tr,
			Timeout:   8 * time.Second,
		},
		cache:    make(map[string]cacheEntry),
		fetchers: make(map[string]Fetcher, len(AllPresets)),
	}
	m.registerBuiltinFetchers()
	return m
}

// RegisterFetcher registers or overrides an integration fetcher by preset ID.
func (m *Manager) RegisterFetcher(presetID string, fn Fetcher) {
	m.mu.Lock()
	m.fetchers[presetID] = fn
	m.mu.Unlock()
}

// HasFetcher reports whether a preset ID has a registered fetcher.
func (m *Manager) HasFetcher(presetID string) bool {
	m.mu.RLock()
	_, ok := m.fetchers[presetID]
	m.mu.RUnlock()
	return ok
}

func (m *Manager) Invalidate(appID string) {
	m.mu.Lock()
	delete(m.cache, appID)
	m.mu.Unlock()
}

func (m *Manager) Fetch(ctx context.Context, cfg Config, skipCache bool) StatsResponse {
	if !skipCache && cfg.AppID != "" {
		m.mu.RLock()
		if ent, ok := m.cache[cfg.AppID]; ok && time.Now().Before(ent.expiresAt) {
			m.mu.RUnlock()
			return ent.resp
		}
		m.mu.RUnlock()
	}

	stats, err := m.dispatch(ctx, cfg)
	res := StatsResponse{
		AppID:     cfg.AppID,
		Preset:    cfg.Preset,
		Online:    err == nil,
		Stats:     stats,
		FetchedAt: time.Now().Unix(),
	}
	if err != nil {
		res.Error = err.Error()
		res.Stats = []StatItem{}
	}

	if cfg.AppID != "" {
		m.mu.Lock()
		m.cache[cfg.AppID] = cacheEntry{
			resp:      res,
			expiresAt: time.Now().Add(15 * time.Second),
		}
		m.mu.Unlock()
	}
	return res
}

func (m *Manager) dispatch(ctx context.Context, cfg Config) ([]StatItem, error) {
	base := baseURL(cfg.URL)
	if base == "" && !cloudOnlyPresets[cfg.Preset] {
		return nil, fmt.Errorf("URL requise")
	}
	m.mu.RLock()
	fn, ok := m.fetchers[cfg.Preset]
	m.mu.RUnlock()
	if !ok {
		return nil, fmt.Errorf("preset inconnu: %s", cfg.Preset)
	}
	return fn(ctx, m, base, cfg)
}

func (m *Manager) registerBuiltinFetchers() {
	// Médias
	m.fetchers["jellyfin"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchJellyfinEmby(ctx, base, c.Secret)
	}
	m.fetchers["emby"] = m.fetchers["jellyfin"]
	m.fetchers["immich"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchImmich(ctx, base, c.Secret)
	}
	m.fetchers["komga"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchKomga(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["plex"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchPlex(ctx, base, c.Secret)
	}
	m.fetchers["overseerr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchOverseerr(ctx, base, c.Secret)
	}
	m.fetchers["jellyseerr"] = m.fetchers["overseerr"]
	m.fetchers["tautulli"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchTautulli(ctx, base, c.Secret)
	}
	m.fetchers["audiobookshelf"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchAudiobookshelf(ctx, base, c.Secret)
	}
	m.fetchers["kavita"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchKavita(ctx, base, c.Secret)
	}

	// *arr & Téléchargements
	m.fetchers["radarr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchArr(ctx, base, c.Secret, "v3", "movie", "Films")
	}
	m.fetchers["sonarr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchArr(ctx, base, c.Secret, "v3", "series", "Séries")
	}
	m.fetchers["lidarr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchArr(ctx, base, c.Secret, "v1", "artist", "Artistes")
	}
	m.fetchers["readarr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchArr(ctx, base, c.Secret, "v1", "book", "Livres")
	}
	m.fetchers["prowlarr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchProwlarr(ctx, base, c.Secret)
	}
	m.fetchers["bazarr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchBazarr(ctx, base, c.Secret)
	}
	m.fetchers["autobrr"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchAutobrr(ctx, base, c.Secret)
	}
	m.fetchers["sabnzbd"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchSABnzbd(ctx, base, c.Secret)
	}
	m.fetchers["nzbget"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchNZBGet(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["transmission"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchTransmission(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["qbittorrent"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchQBittorrent(ctx, base, c.Username, c.Secret)
	}

	// Réseau & Proxy
	m.fetchers["adguard"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchAdGuard(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["pihole"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchPihole(ctx, base, c.Secret)
	}
	m.fetchers["npm"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchNPM(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["traefik"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchTraefik(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["tailscale"] = func(ctx context.Context, m *Manager, _ string, c Config) ([]StatItem, error) {
		return m.fetchTailscale(ctx, c.Secret, c.Extra)
	}
	m.fetchers["opnsense"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchOPNsense(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["cloudflare"] = func(ctx context.Context, m *Manager, _ string, c Config) ([]StatItem, error) {
		return m.fetchCloudflare(ctx, c.Secret, c.Extra)
	}

	// Monitoring
	m.fetchers["glances"] = func(ctx context.Context, m *Manager, base string, _ Config) ([]StatItem, error) {
		return m.fetchGlances(ctx, base)
	}
	m.fetchers["netdata"] = func(ctx context.Context, m *Manager, base string, _ Config) ([]StatItem, error) {
		return m.fetchNetdata(ctx, base)
	}
	m.fetchers["prometheus"] = func(ctx context.Context, m *Manager, base string, _ Config) ([]StatItem, error) {
		return m.fetchPrometheus(ctx, base)
	}
	m.fetchers["grafana"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchGrafana(ctx, base, c.Secret)
	}
	m.fetchers["uptime-kuma"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchUptimeKuma(ctx, base, c.Extra)
	}
	m.fetchers["speedtest-tracker"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchSpeedtestTracker(ctx, base, c.Secret)
	}

	// Infra & Stockage
	m.fetchers["proxmox"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchProxmox(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["pbs"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchPBS(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["portainer"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchPortainer(ctx, base, c.Secret)
	}
	m.fetchers["syncthing"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchSyncthing(ctx, base, c.Secret)
	}
	m.fetchers["truenas"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchTrueNAS(ctx, base, c.Secret)
	}

	// Domotique, Dev & Productivité
	m.fetchers["homeassistant"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchHomeAssistant(ctx, base, c.Secret)
	}
	m.fetchers["nextcloud"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchNextcloud(ctx, base, c.Username, c.Secret)
	}
	m.fetchers["paperless"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchPaperless(ctx, base, c.Secret)
	}
	m.fetchers["gitea"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchGitea(ctx, base, c.Secret)
	}
	m.fetchers["gitlab"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchGitLab(ctx, base, c.Secret)
	}
	m.fetchers["github"] = func(ctx context.Context, m *Manager, _ string, c Config) ([]StatItem, error) {
		return m.fetchGitHub(ctx, c.Secret, c.Extra)
	}
	m.fetchers["authentik"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchAuthentik(ctx, base, c.Secret)
	}
	m.fetchers["miniflux"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchMiniflux(ctx, base, c.Secret)
	}
	m.fetchers["gotify"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchGotify(ctx, base, c.Secret)
	}
	m.fetchers["linkding"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchLinkding(ctx, base, c.Secret)
	}
	m.fetchers["changedetection"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchChangedetection(ctx, base, c.Secret)
	}
	m.fetchers["n8n"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchN8n(ctx, base, c.Secret)
	}
	m.fetchers["mealie"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchMealie(ctx, base, c.Secret)
	}
	m.fetchers["vikunja"] = func(ctx context.Context, m *Manager, base string, c Config) ([]StatItem, error) {
		return m.fetchVikunja(ctx, base, c.Secret)
	}
}

func (m *Manager) doJSON(ctx context.Context, method, rawURL string, headers map[string]string, body io.Reader, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, method, rawURL, body)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "PulseGlass/1.0")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := m.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return resp.StatusCode, err
	}
	if resp.StatusCode >= 400 {
		return resp.StatusCode, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if out != nil && len(data) > 0 {
		if err := json.Unmarshal(data, out); err != nil {
			return resp.StatusCode, err
		}
	}
	return resp.StatusCode, nil
}

func (m *Manager) doBasicJSON(ctx context.Context, rawURL, user, pass string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	if user != "" || pass != "" {
		req.SetBasicAuth(user, pass)
	}
	resp, err := m.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if out != nil {
		return json.NewDecoder(io.LimitReader(resp.Body, maxResponseBytes)).Decode(out)
	}
	return nil
}

func baseURL(raw string) string {
	return strings.TrimRight(strings.TrimSpace(raw), "/")
}

func formatNum(n float64) string {
	if n >= 1_000_000 {
		return fmt.Sprintf("%.1fM", n/1_000_000)
	}
	if n >= 10_000 {
		return fmt.Sprintf("%.1fk", n/1_000)
	}
	return fmt.Sprintf("%.0f", n)
}

func formatSpeed(bps float64) string {
	if bps >= 1024*1024 {
		return fmt.Sprintf("%.1f Mo/s", bps/(1024*1024))
	}
	if bps >= 1024 {
		return fmt.Sprintf("%.0f Ko/s", bps/1024)
	}
	return fmt.Sprintf("%.0f o/s", bps)
}

// Transmission JSON-RPC with X-Transmission-Session-Id handshake
func (m *Manager) fetchTransmission(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	endpoint := base + "/transmission/rpc"
	payload := []byte(`{"method":"session-stats"}`)

	doRPC := func(sessionID string) (*http.Response, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		if sessionID != "" {
			req.Header.Set("X-Transmission-Session-Id", sessionID)
		}
		if user != "" || pass != "" {
			req.SetBasicAuth(user, pass)
		}
		return m.client.Do(req)
	}

	resp, err := doRPC("")
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == http.StatusConflict {
		sid := resp.Header.Get("X-Transmission-Session-Id")
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
		resp, err = doRPC(sid)
		if err != nil {
			return nil, err
		}
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	var out struct {
		Arguments struct {
			ActiveTorrentCount int     `json:"activeTorrentCount"`
			TorrentCount       int     `json:"torrentCount"`
			DownloadSpeed      float64 `json:"downloadSpeed"`
			UploadSpeed        float64 `json:"uploadSpeed"`
		} `json:"arguments"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxResponseBytes)).Decode(&out); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Actifs", Value: fmt.Sprintf("%d/%d", out.Arguments.ActiveTorrentCount, out.Arguments.TorrentCount), Tone: "ok"},
		{Label: "DL", Value: formatSpeed(out.Arguments.DownloadSpeed)},
		{Label: "UL", Value: formatSpeed(out.Arguments.UploadSpeed)},
	}, nil
}

// qBittorrent cookie login (/api/v2/auth/login -> /api/v2/transfer/info)
// Reuses the shared pooled transport so no sockets or transports leak.
func (m *Manager) fetchQBittorrent(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	jar, _ := cookiejar.New(nil)
	cli := &http.Client{
		Jar:       jar,
		Transport: m.client.Transport,
		Timeout:   8 * time.Second,
	}
	form := url.Values{"username": {user}, "password": {pass}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/api/v2/auth/login", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Referer", base)
	resp, err := cli.Do(req)
	if err != nil {
		return nil, err
	}
	bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 256))
	_ = resp.Body.Close()
	if resp.StatusCode >= 400 || strings.Contains(string(bodyBytes), "Fails") {
		return nil, fmt.Errorf("échec login qBittorrent")
	}

	req2, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/api/v2/transfer/info", nil)
	if err != nil {
		return nil, err
	}
	resp2, err := cli.Do(req2)
	if err != nil {
		return nil, err
	}
	defer resp2.Body.Close()
	if resp2.StatusCode >= 400 {
		return nil, fmt.Errorf("HTTP %d", resp2.StatusCode)
	}
	var info struct {
		DlInfoSpeed float64 `json:"dl_info_speed"`
		UpInfoSpeed float64 `json:"up_info_speed"`
	}
	if err := json.NewDecoder(io.LimitReader(resp2.Body, maxResponseBytes)).Decode(&info); err != nil {
		return nil, err
	}
	activeCount := 0
	if req3, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/api/v2/torrents/info?filter=active", nil); err == nil {
		if resp3, err := cli.Do(req3); err == nil {
			var list []any
			if json.NewDecoder(io.LimitReader(resp3.Body, maxResponseBytes)).Decode(&list) == nil {
				activeCount = len(list)
			}
			_ = resp3.Body.Close()
		}
	}
	return []StatItem{
		{Label: "Actifs", Value: fmt.Sprintf("%d", activeCount), Tone: "ok"},
		{Label: "DL", Value: formatSpeed(info.DlInfoSpeed)},
		{Label: "UL", Value: formatSpeed(info.UpInfoSpeed)},
	}, nil
}

// Nginx Proxy Manager JWT login (/api/tokens -> /api/nginx/proxy-hosts)
func (m *Manager) fetchNPM(ctx context.Context, base, email, pass string) ([]StatItem, error) {
	loginBody, _ := json.Marshal(map[string]string{
		"identity": email,
		"secret":   pass,
	})
	var tok struct {
		Token string `json:"token"`
	}
	if _, err := m.doJSON(ctx, http.MethodPost, base+"/api/tokens", map[string]string{
		"Content-Type": "application/json",
	}, bytes.NewReader(loginBody), &tok); err != nil {
		return nil, fmt.Errorf("échec JWT NPM: %w", err)
	}
	headers := map[string]string{"Authorization": "Bearer " + tok.Token}
	var hosts []struct {
		Enabled int `json:"enabled"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/nginx/proxy-hosts", headers, nil, &hosts); err != nil {
		return nil, err
	}
	enabled := 0
	for _, h := range hosts {
		if h.Enabled != 0 {
			enabled++
		}
	}
	var certs []any
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/nginx/certificates", headers, nil, &certs)
	return []StatItem{
		{Label: "Proxies", Value: fmt.Sprintf("%d/%d", enabled, len(hosts)), Tone: "ok"},
		{Label: "Certs SSL", Value: fmt.Sprintf("%d", len(certs))},
	}, nil
}
