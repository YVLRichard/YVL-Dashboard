package integrations

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

func (m *Manager) fetchJellyfinEmby(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-Emby-Token": key}
	var counts struct {
		MovieCount  int `json:"MovieCount"`
		SeriesCount int `json:"SeriesCount"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/Items/Counts", h, nil, &counts); err != nil {
		return nil, err
	}
	var sessions []struct {
		NowPlayingItem any `json:"NowPlayingItem"`
	}
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/Sessions", h, nil, &sessions)
	playing := 0
	for _, s := range sessions {
		if s.NowPlayingItem != nil {
			playing++
		}
	}
	return []StatItem{
		{Label: "Flux", Value: fmt.Sprintf("%d", playing), Tone: "ok"},
		{Label: "Films", Value: fmt.Sprintf("%d", counts.MovieCount)},
		{Label: "Séries", Value: fmt.Sprintf("%d", counts.SeriesCount)},
	}, nil
}

func (m *Manager) fetchImmich(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"x-api-key": key}
	var stats struct {
		Photos int `json:"photos"`
		Videos int `json:"videos"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/server/statistics", h, nil, &stats); err != nil {
		if _, err2 := m.doJSON(ctx, http.MethodGet, base+"/api/server-info/statistics", h, nil, &stats); err2 != nil {
			return nil, err
		}
	}
	return []StatItem{
		{Label: "Photos", Value: formatNum(float64(stats.Photos)), Tone: "ok"},
		{Label: "Vidéos", Value: formatNum(float64(stats.Videos))},
	}, nil
}

func (m *Manager) fetchKomga(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	var series struct {
		TotalElements int `json:"totalElements"`
	}
	if err := m.doBasicJSON(ctx, base+"/api/v1/series?size=1", user, pass, &series); err != nil {
		return nil, err
	}
	var books struct {
		TotalElements int `json:"totalElements"`
	}
	_ = m.doBasicJSON(ctx, base+"/api/v1/books?size=1", user, pass, &books)
	return []StatItem{
		{Label: "Séries", Value: fmt.Sprintf("%d", series.TotalElements), Tone: "ok"},
		{Label: "Livres", Value: fmt.Sprintf("%d", books.TotalElements)},
	}, nil
}

func (m *Manager) fetchPlex(ctx context.Context, base, token string) ([]StatItem, error) {
	h := map[string]string{"X-Plex-Token": token}
	var sess struct {
		MediaContainer struct {
			Size int `json:"size"`
		} `json:"MediaContainer"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/status/sessions", h, nil, &sess); err != nil {
		return nil, err
	}
	var libs struct {
		MediaContainer struct {
			Size int `json:"size"`
		} `json:"MediaContainer"`
	}
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/library/sections", h, nil, &libs)
	return []StatItem{
		{Label: "Flux", Value: fmt.Sprintf("%d", sess.MediaContainer.Size), Tone: "ok"},
		{Label: "Biblio", Value: fmt.Sprintf("%d", libs.MediaContainer.Size)},
	}, nil
}

func (m *Manager) fetchOverseerr(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-Api-Key": key}
	var counts struct {
		Pending   int `json:"pending"`
		Approved  int `json:"approved"`
		Available int `json:"available"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/request/count", h, nil, &counts); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Attente", Value: fmt.Sprintf("%d", counts.Pending), Tone: "warn"},
		{Label: "Dispo", Value: fmt.Sprintf("%d", counts.Available), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchTautulli(ctx context.Context, base, key string) ([]StatItem, error) {
	var out struct {
		Response struct {
			Data struct {
				StreamCount string `json:"stream_count"`
				TotalBw     int    `json:"total_bandwidth"`
			} `json:"data"`
		} `json:"response"`
	}
	u := fmt.Sprintf("%s/api/v2?apikey=%s&cmd=get_activity", base, url.QueryEscape(key))
	if _, err := m.doJSON(ctx, http.MethodGet, u, nil, nil, &out); err != nil {
		return nil, err
	}
	sc := out.Response.Data.StreamCount
	if sc == "" {
		sc = "0"
	}
	return []StatItem{
		{Label: "Flux", Value: sc, Tone: "ok"},
		{Label: "Débit", Value: fmt.Sprintf("%.1f Mbps", float64(out.Response.Data.TotalBw)/1000.0)},
	}, nil
}

func (m *Manager) fetchAudiobookshelf(ctx context.Context, base, token string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + token}
	var libs struct {
		Libraries []any `json:"libraries"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/libraries", h, nil, &libs); err != nil {
		return nil, err
	}
	var sess struct {
		Sessions []any `json:"sessions"`
	}
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/sessions/open", h, nil, &sess)
	return []StatItem{
		{Label: "Biblio", Value: fmt.Sprintf("%d", len(libs.Libraries)), Tone: "ok"},
		{Label: "Sessions", Value: fmt.Sprintf("%d", len(sess.Sessions))},
	}, nil
}

func (m *Manager) fetchKavita(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + key}
	var stats struct {
		SeriesCount int `json:"seriesCount"`
		TotalFiles  int `json:"totalFiles"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/Stats/server/stats", h, nil, &stats); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Séries", Value: fmt.Sprintf("%d", stats.SeriesCount), Tone: "ok"},
		{Label: "Fichiers", Value: fmt.Sprintf("%d", stats.TotalFiles)},
	}, nil
}

func (m *Manager) fetchArr(ctx context.Context, base, key, ver, endpoint, label string) ([]StatItem, error) {
	h := map[string]string{"X-Api-Key": key}
	var items []any
	if _, err := m.doJSON(ctx, http.MethodGet, fmt.Sprintf("%s/api/%s/%s", base, ver, endpoint), h, nil, &items); err != nil {
		return nil, err
	}
	var queue struct {
		TotalRecords int `json:"totalRecords"`
	}
	_, _ = m.doJSON(ctx, http.MethodGet, fmt.Sprintf("%s/api/%s/queue?pageSize=1", base, ver), h, nil, &queue)
	return []StatItem{
		{Label: label, Value: fmt.Sprintf("%d", len(items)), Tone: "ok"},
		{Label: "File", Value: fmt.Sprintf("%d", queue.TotalRecords)},
	}, nil
}

func (m *Manager) fetchProwlarr(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-Api-Key": key}
	var indexers []struct {
		Enable bool `json:"enable"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/indexer", h, nil, &indexers); err != nil {
		return nil, err
	}
	enabled := 0
	for _, ix := range indexers {
		if ix.Enable {
			enabled++
		}
	}
	return []StatItem{
		{Label: "Indexeurs", Value: fmt.Sprintf("%d/%d", enabled, len(indexers)), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchBazarr(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-API-KEY": key}
	var badges struct {
		Episodes int `json:"episodes"`
		Movies   int `json:"movies"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/badges", h, nil, &badges); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Films manq.", Value: fmt.Sprintf("%d", badges.Movies)},
		{Label: "Ép. manq.", Value: fmt.Sprintf("%d", badges.Episodes)},
	}, nil
}

func (m *Manager) fetchAutobrr(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-API-Token": key}
	var stats struct {
		FilteredCount      int `json:"filtered_count"`
		PushApprovedCount  int `json:"push_approved_count"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/release/stats", h, nil, &stats); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Approuvés", Value: fmt.Sprintf("%d", stats.PushApprovedCount), Tone: "ok"},
		{Label: "Filtrés", Value: fmt.Sprintf("%d", stats.FilteredCount)},
	}, nil
}

func (m *Manager) fetchSABnzbd(ctx context.Context, base, key string) ([]StatItem, error) {
	var out struct {
		Queue struct {
			Speed       string `json:"speed"`
			Noofslots   int    `json:"noofslots"`
			Sizeleft    string `json:"sizeleft"`
		} `json:"queue"`
	}
	u := fmt.Sprintf("%s/api?mode=queue&output=json&apikey=%s", base, url.QueryEscape(key))
	if _, err := m.doJSON(ctx, http.MethodGet, u, nil, nil, &out); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "File", Value: fmt.Sprintf("%d", out.Queue.Noofslots), Tone: "ok"},
		{Label: "Vitesse", Value: out.Queue.Speed + "/s"},
	}, nil
}

func (m *Manager) fetchNZBGet(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	var out struct {
		Result struct {
			DownloadRate float64 `json:"DownloadRate"`
			RemainingSizeMB float64 `json:"RemainingSizeMB"`
		} `json:"result"`
	}
	if err := m.doBasicJSON(ctx, base+"/jsonrpc/status", user, pass, &out); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Débit", Value: formatSpeed(out.Result.DownloadRate), Tone: "ok"},
		{Label: "Restant", Value: fmt.Sprintf("%.0f Mo", out.Result.RemainingSizeMB)},
	}, nil
}

func (m *Manager) fetchAdGuard(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	var st struct {
		NumDNSQueries     float64 `json:"num_dns_queries"`
		NumBlockedFilter  float64 `json:"num_blocked_filtering"`
	}
	if err := m.doBasicJSON(ctx, base+"/control/stats", user, pass, &st); err != nil {
		return nil, err
	}
	pct := 0.0
	if st.NumDNSQueries > 0 {
		pct = (st.NumBlockedFilter / st.NumDNSQueries) * 100
	}
	return []StatItem{
		{Label: "Requêtes", Value: formatNum(st.NumDNSQueries), Tone: "ok"},
		{Label: "Bloquées", Value: fmt.Sprintf("%.1f%%", pct), Tone: "info"},
	}, nil
}

func (m *Manager) fetchPihole(ctx context.Context, base, key string) ([]StatItem, error) {
	// Try Pi-hole v5 API first
	var v5 struct {
		DNSQueriesToday  float64 `json:"dns_queries_today"`
		AdsPctToday      float64 `json:"ads_percentage_today"`
	}
	u := base + "/admin/api.php?summaryRaw"
	if key != "" {
		u += "&auth=" + url.QueryEscape(key)
	}
	if _, err := m.doJSON(ctx, http.MethodGet, u, nil, nil, &v5); err == nil && (v5.DNSQueriesToday > 0 || v5.AdsPctToday > 0) {
		return []StatItem{
			{Label: "Requêtes", Value: formatNum(v5.DNSQueriesToday), Tone: "ok"},
			{Label: "Bloquées", Value: fmt.Sprintf("%.1f%%", v5.AdsPctToday), Tone: "info"},
		}, nil
	}
	// Fallback Pi-hole v6
	var v6 struct {
		Queries struct {
			Total          float64 `json:"total"`
			PercentBlocked float64 `json:"percent_blocked"`
		} `json:"queries"`
	}
	headers := map[string]string{}
	if key != "" {
		headers["X-FTL-SID"] = key
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/stats/summary", headers, nil, &v6); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Requêtes", Value: formatNum(v6.Queries.Total), Tone: "ok"},
		{Label: "Bloquées", Value: fmt.Sprintf("%.1f%%", v6.Queries.PercentBlocked), Tone: "info"},
	}, nil
}

func (m *Manager) fetchTraefik(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	var ov struct {
		HTTP struct {
			Routers  struct{ Total int `json:"total"` } `json:"routers"`
			Services struct{ Total int `json:"total"` } `json:"services"`
		} `json:"http"`
	}
	if err := m.doBasicJSON(ctx, base+"/api/overview", user, pass, &ov); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Routers", Value: fmt.Sprintf("%d", ov.HTTP.Routers.Total), Tone: "ok"},
		{Label: "Services", Value: fmt.Sprintf("%d", ov.HTTP.Services.Total)},
	}, nil
}

func (m *Manager) fetchTailscale(ctx context.Context, key, tailnet string) ([]StatItem, error) {
	if tailnet == "" {
		tailnet = "-"
	}
	h := map[string]string{"Authorization": "Bearer " + key}
	var out struct {
		Devices []struct {
			ConnectedToControl bool `json:"connectedToControl"`
		} `json:"devices"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, "https://api.tailscale.com/api/v2/tailnet/"+url.PathEscape(tailnet)+"/devices", h, nil, &out); err != nil {
		return nil, err
	}
	online := 0
	for _, d := range out.Devices {
		if d.ConnectedToControl {
			online++
		}
	}
	return []StatItem{
		{Label: "En ligne", Value: fmt.Sprintf("%d/%d", online, len(out.Devices)), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchOPNsense(ctx context.Context, base, key, secret string) ([]StatItem, error) {
	var gw struct {
		Items []struct {
			Status string `json:"status"`
		} `json:"items"`
	}
	if err := m.doBasicJSON(ctx, base+"/api/routes/gateway/status", key, secret, &gw); err != nil {
		return nil, err
	}
	up := 0
	for _, g := range gw.Items {
		if strings.EqualFold(g.Status, "online") || strings.EqualFold(g.Status, "none") {
			up++
		}
	}
	return []StatItem{
		{Label: "Gateways", Value: fmt.Sprintf("%d/%d", up, len(gw.Items)), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchCloudflare(ctx context.Context, token, zoneID string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + token}
	zoneID = strings.TrimSpace(zoneID)
	if zoneID != "" {
		var z struct {
			Result struct {
				Status string `json:"status"`
			} `json:"result"`
		}
		if _, err := m.doJSON(ctx, http.MethodGet, "https://api.cloudflare.com/client/v4/zones/"+url.PathEscape(zoneID), h, nil, &z); err != nil {
			return nil, err
		}
		return []StatItem{{Label: "Zone", Value: z.Result.Status, Tone: "ok"}}, nil
	}
	var zones struct {
		Result []any `json:"result"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, "https://api.cloudflare.com/client/v4/zones?per_page=50", h, nil, &zones); err != nil {
		return nil, err
	}
	return []StatItem{{Label: "Zones", Value: fmt.Sprintf("%d", len(zones.Result)), Tone: "ok"}}, nil
}

func (m *Manager) fetchGlances(ctx context.Context, base string) ([]StatItem, error) {
	var cpu struct {
		Total float64 `json:"total"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/4/cpu", nil, nil, &cpu); err != nil {
		if _, err2 := m.doJSON(ctx, http.MethodGet, base+"/api/3/cpu", nil, nil, &cpu); err2 != nil {
			return nil, err
		}
	}
	var mem struct {
		Percent float64 `json:"percent"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/4/mem", nil, nil, &mem); err != nil {
		_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/3/mem", nil, nil, &mem)
	}
	return []StatItem{
		{Label: "CPU", Value: fmt.Sprintf("%.0f%%", cpu.Total), Tone: "ok"},
		{Label: "RAM", Value: fmt.Sprintf("%.0f%%", mem.Percent)},
	}, nil
}

func (m *Manager) fetchNetdata(ctx context.Context, base string) ([]StatItem, error) {
	var info struct {
		Alarms struct {
			Warning  int `json:"warning"`
			Critical int `json:"critical"`
		} `json:"alarms"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/info", nil, nil, &info); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Warn", Value: fmt.Sprintf("%d", info.Alarms.Warning), Tone: "warn"},
		{Label: "Crit", Value: fmt.Sprintf("%d", info.Alarms.Critical), Tone: "error"},
	}, nil
}

func (m *Manager) fetchPrometheus(ctx context.Context, base string) ([]StatItem, error) {
	var targets struct {
		Data struct {
			ActiveTargets []struct {
				Health string `json:"health"`
			} `json:"activeTargets"`
		} `json:"data"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/targets?state=active", nil, nil, &targets); err != nil {
		return nil, err
	}
	up := 0
	for _, t := range targets.Data.ActiveTargets {
		if t.Health == "up" {
			up++
		}
	}
	return []StatItem{
		{Label: "Targets", Value: fmt.Sprintf("%d/%d", up, len(targets.Data.ActiveTargets)), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchGrafana(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + key}
	var ds []any
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/datasources", h, nil, &ds); err != nil {
		return nil, err
	}
	var dash []any
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/search?type=dash-db", h, nil, &dash)
	return []StatItem{
		{Label: "Dashboards", Value: fmt.Sprintf("%d", len(dash)), Tone: "ok"},
		{Label: "Sources", Value: fmt.Sprintf("%d", len(ds))},
	}, nil
}

func (m *Manager) fetchUptimeKuma(ctx context.Context, base, slug string) ([]StatItem, error) {
	if slug == "" {
		slug = "default"
	}
	var hb struct {
		HeartbeatList map[string][]struct {
			Status int `json:"status"`
		} `json:"heartbeatList"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/status-page/heartbeat/"+url.PathEscape(slug), nil, nil, &hb); err != nil {
		return nil, err
	}
	total := len(hb.HeartbeatList)
	up := 0
	for _, list := range hb.HeartbeatList {
		if len(list) > 0 && list[len(list)-1].Status == 1 {
			up++
		}
	}
	return []StatItem{
		{Label: "Monitors", Value: fmt.Sprintf("%d/%d", up, total), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchSpeedtestTracker(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{}
	if key != "" {
		h["Authorization"] = "Bearer " + key
	}
	var out struct {
		Data struct {
			Download float64 `json:"download"`
			Upload   float64 `json:"upload"`
			Ping     float64 `json:"ping"`
		} `json:"data"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/results/latest", h, nil, &out); err != nil {
		if _, err2 := m.doJSON(ctx, http.MethodGet, base+"/api/speedtest/latest", h, nil, &out); err2 != nil {
			return nil, err
		}
	}
	return []StatItem{
		{Label: "DL", Value: fmt.Sprintf("%.0f Mbps", out.Data.Download), Tone: "ok"},
		{Label: "UL", Value: fmt.Sprintf("%.0f Mbps", out.Data.Upload)},
		{Label: "Ping", Value: fmt.Sprintf("%.0f ms", out.Data.Ping)},
	}, nil
}

func (m *Manager) fetchProxmox(ctx context.Context, base, tokenID, secret string) ([]StatItem, error) {
	h := map[string]string{"Authorization": fmt.Sprintf("PVEAPIToken=%s=%s", tokenID, secret)}
	var res struct {
		Data []struct {
			Type   string `json:"type"`
			Status string `json:"status"`
		} `json:"data"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api2/json/cluster/resources", h, nil, &res); err != nil {
		return nil, err
	}
	vms, vmsUp, lxc, lxcUp := 0, 0, 0, 0
	for _, r := range res.Data {
		switch r.Type {
		case "qemu":
			vms++
			if r.Status == "running" {
				vmsUp++
			}
		case "lxc":
			lxc++
			if r.Status == "running" {
				lxcUp++
			}
		}
	}
	return []StatItem{
		{Label: "VMs", Value: fmt.Sprintf("%d/%d", vmsUp, vms), Tone: "ok"},
		{Label: "LXC", Value: fmt.Sprintf("%d/%d", lxcUp, lxc)},
	}, nil
}

func (m *Manager) fetchPBS(ctx context.Context, base, tokenID, secret string) ([]StatItem, error) {
	h := map[string]string{"Authorization": fmt.Sprintf("PBSAPIToken=%s:%s", tokenID, secret)}
	var ds struct {
		Data []struct {
			Total float64 `json:"total"`
			Used  float64 `json:"used"`
		} `json:"data"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api2/json/status/datastore-usage", h, nil, &ds); err != nil {
		return nil, err
	}
	var total, used float64
	for _, d := range ds.Data {
		total += d.Total
		used += d.Used
	}
	pct := 0.0
	if total > 0 {
		pct = (used / total) * 100
	}
	return []StatItem{
		{Label: "Datastores", Value: fmt.Sprintf("%d", len(ds.Data)), Tone: "ok"},
		{Label: "Utilisé", Value: fmt.Sprintf("%.0f%%", pct)},
	}, nil
}

func (m *Manager) fetchPortainer(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-API-Key": key}
	var eps []struct {
		Snapshots []struct {
			RunningContainerCount int `json:"RunningContainerCount"`
			StoppedContainerCount int `json:"StoppedContainerCount"`
		} `json:"Snapshots"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/endpoints", h, nil, &eps); err != nil {
		return nil, err
	}
	running, total := 0, 0
	for _, ep := range eps {
		for _, sn := range ep.Snapshots {
			running += sn.RunningContainerCount
			total += sn.RunningContainerCount + sn.StoppedContainerCount
		}
	}
	return []StatItem{
		{Label: "Conteneurs", Value: fmt.Sprintf("%d/%d", running, total), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchSyncthing(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-API-Key": key}
	var conns struct {
		Connections map[string]struct {
			Connected bool `json:"connected"`
		} `json:"connections"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/rest/system/connections", h, nil, &conns); err != nil {
		return nil, err
	}
	connected := 0
	for _, c := range conns.Connections {
		if c.Connected {
			connected++
		}
	}
	return []StatItem{
		{Label: "Appareils", Value: fmt.Sprintf("%d/%d", connected, len(conns.Connections)), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchTrueNAS(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + key}
	var pools []struct {
		Healthy bool `json:"healthy"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v2.0/pool", h, nil, &pools); err != nil {
		return nil, err
	}
	healthy := 0
	for _, p := range pools {
		if p.Healthy {
			healthy++
		}
	}
	var alerts []any
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/v2.0/alert/list", h, nil, &alerts)
	return []StatItem{
		{Label: "Pools", Value: fmt.Sprintf("%d/%d", healthy, len(pools)), Tone: "ok"},
		{Label: "Alertes", Value: fmt.Sprintf("%d", len(alerts))},
	}, nil
}

func (m *Manager) fetchHomeAssistant(ctx context.Context, base, token string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + token}
	var states []struct {
		EntityID string `json:"entity_id"`
		State    string `json:"state"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/states", h, nil, &states); err != nil {
		return nil, err
	}
	lightsOn := 0
	for _, st := range states {
		if strings.HasPrefix(st.EntityID, "light.") && st.State == "on" {
			lightsOn++
		}
	}
	return []StatItem{
		{Label: "Entités", Value: fmt.Sprintf("%d", len(states)), Tone: "ok"},
		{Label: "Lumières", Value: fmt.Sprintf("%d ON", lightsOn)},
	}, nil
}

func (m *Manager) fetchNextcloud(ctx context.Context, base, user, pass string) ([]StatItem, error) {
	var out struct {
		OCS struct {
			Data struct {
				Nextcloud struct {
					Storage struct {
						NumUsers int `json:"num_users"`
						NumFiles int `json:"num_files"`
					} `json:"storage"`
				} `json:"nextcloud"`
			} `json:"data"`
		} `json:"ocs"`
	}
	if err := m.doBasicJSON(ctx, base+"/ocs/v2.php/apps/serverinfo/api/v1/info?format=json", user, pass, &out); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Utilisateurs", Value: fmt.Sprintf("%d", out.OCS.Data.Nextcloud.Storage.NumUsers), Tone: "ok"},
		{Label: "Fichiers", Value: formatNum(float64(out.OCS.Data.Nextcloud.Storage.NumFiles))},
	}, nil
}

func (m *Manager) fetchPaperless(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Token " + key}
	var docs struct {
		Count int `json:"count"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/documents/?page_size=1", h, nil, &docs); err != nil {
		return nil, err
	}
	return []StatItem{{Label: "Documents", Value: fmt.Sprintf("%d", docs.Count), Tone: "ok"}}, nil
}

func (m *Manager) fetchGitea(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "token " + key}
	var repos []any
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/user/repos?limit=50", h, nil, &repos); err != nil {
		return nil, err
	}
	var notifs []any
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/v1/notifications?limit=50", h, nil, &notifs)
	return []StatItem{
		{Label: "Dépôts", Value: fmt.Sprintf("%d", len(repos)), Tone: "ok"},
		{Label: "Notifs", Value: fmt.Sprintf("%d", len(notifs))},
	}, nil
}

func (m *Manager) fetchGitLab(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"PRIVATE-TOKEN": key}
	var projects []any
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v4/projects?membership=true&per_page=50", h, nil, &projects); err != nil {
		return nil, err
	}
	var mrs []any
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/v4/merge_requests?state=opened&per_page=50", h, nil, &mrs)
	return []StatItem{
		{Label: "Projets", Value: fmt.Sprintf("%d", len(projects)), Tone: "ok"},
		{Label: "MRs", Value: fmt.Sprintf("%d", len(mrs))},
	}, nil
}

func (m *Manager) fetchGitHub(ctx context.Context, token, target string) ([]StatItem, error) {
	h := map[string]string{"Accept": "application/vnd.github+json"}
	if token != "" {
		h["Authorization"] = "Bearer " + token
	}
	target = strings.Trim(strings.TrimSpace(target), "/")
	if target == "" {
		return nil, fmt.Errorf("owner/repo ou username requis")
	}
	if owner, repo, ok := strings.Cut(target, "/"); ok {
		var r struct {
			Stars      int `json:"stargazers_count"`
			OpenIssues int `json:"open_issues_count"`
		}
		endpoint := fmt.Sprintf("https://api.github.com/repos/%s/%s", url.PathEscape(owner), url.PathEscape(repo))
		if _, err := m.doJSON(ctx, http.MethodGet, endpoint, h, nil, &r); err != nil {
			return nil, err
		}
		return []StatItem{
			{Label: "Stars", Value: formatNum(float64(r.Stars)), Tone: "ok"},
			{Label: "Issues", Value: fmt.Sprintf("%d", r.OpenIssues)},
		}, nil
	}
	var user struct {
		PublicRepos int `json:"public_repos"`
		Followers   int `json:"followers"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, "https://api.github.com/users/"+url.PathEscape(target), h, nil, &user); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Repos", Value: fmt.Sprintf("%d", user.PublicRepos), Tone: "ok"},
		{Label: "Followers", Value: fmt.Sprintf("%d", user.Followers)},
	}, nil
}

func (m *Manager) fetchAuthentik(ctx context.Context, base, token string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + token}
	var users struct {
		Pagination struct {
			Count int `json:"count"`
		} `json:"pagination"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v3/core/users/?page_size=1", h, nil, &users); err != nil {
		return nil, err
	}
	var apps struct {
		Pagination struct {
			Count int `json:"count"`
		} `json:"pagination"`
	}
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/api/v3/core/applications/?page_size=1", h, nil, &apps)
	return []StatItem{
		{Label: "Utilisateurs", Value: fmt.Sprintf("%d", users.Pagination.Count), Tone: "ok"},
		{Label: "Apps", Value: fmt.Sprintf("%d", apps.Pagination.Count)},
	}, nil
}

func (m *Manager) fetchMiniflux(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-Auth-Token": key}
	var out struct {
		Total int `json:"total"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/v1/entries?status=unread&limit=1", h, nil, &out); err != nil {
		return nil, err
	}
	return []StatItem{{Label: "Non lus", Value: fmt.Sprintf("%d", out.Total), Tone: "info"}}, nil
}

func (m *Manager) fetchGotify(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-Gotify-Key": key}
	var msgs struct {
		Messages []any `json:"messages"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/message?limit=100", h, nil, &msgs); err != nil {
		return nil, err
	}
	var apps []any
	_, _ = m.doJSON(ctx, http.MethodGet, base+"/application", h, nil, &apps)
	return []StatItem{
		{Label: "Messages", Value: fmt.Sprintf("%d", len(msgs.Messages)), Tone: "ok"},
		{Label: "Apps", Value: fmt.Sprintf("%d", len(apps))},
	}, nil
}

func (m *Manager) fetchLinkding(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Token " + key}
	var out struct {
		Count int `json:"count"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/bookmarks/?limit=1", h, nil, &out); err != nil {
		return nil, err
	}
	return []StatItem{{Label: "Favoris", Value: fmt.Sprintf("%d", out.Count), Tone: "ok"}}, nil
}

func (m *Manager) fetchChangedetection(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"x-api-key": key}
	var watches map[string]struct {
		LastChanged int64 `json:"last_changed"`
		Viewed      bool  `json:"viewed"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/watch", h, nil, &watches); err != nil {
		return nil, err
	}
	unviewed := 0
	for _, w := range watches {
		if w.LastChanged > 0 && !w.Viewed {
			unviewed++
		}
	}
	return []StatItem{
		{Label: "Suivis", Value: fmt.Sprintf("%d", len(watches)), Tone: "ok"},
		{Label: "Nouveaux", Value: fmt.Sprintf("%d", unviewed), Tone: "warn"},
	}, nil
}

func (m *Manager) fetchN8n(ctx context.Context, base, key string) ([]StatItem, error) {
	h := map[string]string{"X-N8N-API-KEY": key}
	var wf struct {
		Data []struct {
			Active bool `json:"active"`
		} `json:"data"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/workflows?limit=100", h, nil, &wf); err != nil {
		return nil, err
	}
	active := 0
	for _, w := range wf.Data {
		if w.Active {
			active++
		}
	}
	return []StatItem{
		{Label: "Workflows", Value: fmt.Sprintf("%d/%d", active, len(wf.Data)), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchMealie(ctx context.Context, base, token string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + token}
	var stats struct {
		TotalRecipes int `json:"totalRecipes"`
		TotalUsers   int `json:"totalUsers"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/households/statistics", h, nil, &stats); err != nil {
		return nil, err
	}
	return []StatItem{
		{Label: "Recettes", Value: fmt.Sprintf("%d", stats.TotalRecipes), Tone: "ok"},
	}, nil
}

func (m *Manager) fetchVikunja(ctx context.Context, base, token string) ([]StatItem, error) {
	h := map[string]string{"Authorization": "Bearer " + token}
	var tasks []struct {
		Done bool `json:"done"`
	}
	if _, err := m.doJSON(ctx, http.MethodGet, base+"/api/v1/tasks/all?per_page=100", h, nil, &tasks); err != nil {
		return nil, err
	}
	open := 0
	for _, t := range tasks {
		if !t.Done {
			open++
		}
	}
	return []StatItem{
		{Label: "Tâches", Value: fmt.Sprintf("%d", open), Tone: "info"},
	}, nil
}
