package integrations

type PresetField struct {
	Key         string `json:"key"`         // "api_key" | "username" | "password" | "extra"
	Label       string `json:"label"`
	Placeholder string `json:"placeholder"`
	Secret      bool   `json:"secret"`
	Required    bool   `json:"required"`
}

type Preset struct {
	ID          string        `json:"id"`
	Name        string        `json:"name"`
	Category    string        `json:"category"`
	AuthType    string        `json:"auth_type"` // "apikey" | "bearer" | "basic" | "login" | "none" | "custom"
	DefaultIcon string        `json:"default_icon"`
	Fields      []PresetField `json:"fields"`
}

type StatItem struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Tone  string `json:"tone,omitempty"` // "ok" | "warn" | "error" | "info"
}

type StatsResponse struct {
	AppID     string     `json:"app_id"`
	Preset    string     `json:"preset"`
	Online    bool       `json:"online"`
	Error     string     `json:"error,omitempty"`
	Stats     []StatItem `json:"stats"`
	FetchedAt int64      `json:"fetched_at"`
}

type Config struct {
	AppID    string `json:"app_id"`
	Preset   string `json:"preset"`
	URL      string `json:"url"`
	Username string `json:"username,omitempty"`
	Secret   string `json:"secret,omitempty"` // API key, token, or password (decrypted in memory only)
	Extra    string `json:"extra,omitempty"`  // e.g. Zone ID, Node name, Repo, Tailnet, etc.
	Enabled  bool   `json:"enabled"`
}

var apiKeyField = []PresetField{
	{Key: "secret", Label: "Clé API / Token", Placeholder: "Votre clé API", Secret: true, Required: true},
}

var optionalKeyField = []PresetField{
	{Key: "secret", Label: "Clé API / Token (optionnel)", Placeholder: "Token si protégé", Secret: true, Required: false},
}

var basicAuthFields = []PresetField{
	{Key: "username", Label: "Utilisateur", Placeholder: "admin", Secret: false, Required: true},
	{Key: "secret", Label: "Mot de passe / Secret", Placeholder: "••••••••", Secret: true, Required: true},
}

var AllPresets = []Preset{
	// Médias (10)
	{ID: "jellyfin", Name: "Jellyfin", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:tv", Fields: apiKeyField},
	{ID: "immich", Name: "Immich", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:camera", Fields: apiKeyField},
	{ID: "komga", Name: "Komga", Category: "Médias", AuthType: "basic", DefaultIcon: "lucide:book", Fields: basicAuthFields},
	{ID: "plex", Name: "Plex", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:film", Fields: []PresetField{{Key: "secret", Label: "X-Plex-Token", Placeholder: "Token Plex", Secret: true, Required: true}}},
	{ID: "emby", Name: "Emby", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:tv", Fields: apiKeyField},
	{ID: "overseerr", Name: "Overseerr", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:film", Fields: apiKeyField},
	{ID: "jellyseerr", Name: "Jellyseerr", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:film", Fields: apiKeyField},
	{ID: "tautulli", Name: "Tautulli", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:activity", Fields: apiKeyField},
	{ID: "audiobookshelf", Name: "Audiobookshelf", Category: "Médias", AuthType: "bearer", DefaultIcon: "lucide:music", Fields: apiKeyField},
	{ID: "kavita", Name: "Kavita", Category: "Médias", AuthType: "apikey", DefaultIcon: "lucide:book", Fields: apiKeyField},

	// *arr & Téléchargements (11)
	{ID: "radarr", Name: "Radarr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:film", Fields: apiKeyField},
	{ID: "sonarr", Name: "Sonarr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:tv", Fields: apiKeyField},
	{ID: "lidarr", Name: "Lidarr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:music", Fields: apiKeyField},
	{ID: "readarr", Name: "Readarr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:book", Fields: apiKeyField},
	{ID: "prowlarr", Name: "Prowlarr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:globe", Fields: apiKeyField},
	{ID: "bazarr", Name: "Bazarr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:book", Fields: apiKeyField},
	{ID: "autobrr", Name: "autobrr", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:activity", Fields: apiKeyField},
	{ID: "sabnzbd", Name: "SABnzbd", Category: "Téléchargements", AuthType: "apikey", DefaultIcon: "lucide:hard-drive", Fields: apiKeyField},
	{ID: "nzbget", Name: "NZBGet", Category: "Téléchargements", AuthType: "basic", DefaultIcon: "lucide:hard-drive", Fields: basicAuthFields},
	{ID: "transmission", Name: "Transmission (JSON-RPC)", Category: "Téléchargements", AuthType: "basic", DefaultIcon: "lucide:hard-drive", Fields: []PresetField{
		{Key: "username", Label: "Utilisateur (optionnel)", Placeholder: "transmission", Secret: false, Required: false},
		{Key: "secret", Label: "Mot de passe (optionnel)", Placeholder: "••••••••", Secret: true, Required: false},
	}},
	{ID: "qbittorrent", Name: "qBittorrent (Cookie Login)", Category: "Téléchargements", AuthType: "login", DefaultIcon: "lucide:hard-drive", Fields: basicAuthFields},

	// Réseau & Proxy (7)
	{ID: "adguard", Name: "AdGuard Home", Category: "Réseau & Proxy", AuthType: "basic", DefaultIcon: "lucide:shield", Fields: basicAuthFields},
	{ID: "pihole", Name: "Pi-hole", Category: "Réseau & Proxy", AuthType: "apikey", DefaultIcon: "lucide:shield", Fields: optionalKeyField},
	{ID: "npm", Name: "Nginx Proxy Manager (JWT)", Category: "Réseau & Proxy", AuthType: "login", DefaultIcon: "lucide:router", Fields: []PresetField{
		{Key: "username", Label: "Email", Placeholder: "admin@example.com", Secret: false, Required: true},
		{Key: "secret", Label: "Mot de passe", Placeholder: "••••••••", Secret: true, Required: true},
	}},
	{ID: "traefik", Name: "Traefik", Category: "Réseau & Proxy", AuthType: "basic", DefaultIcon: "lucide:router", Fields: []PresetField{
		{Key: "username", Label: "Utilisateur (optionnel)", Placeholder: "admin", Secret: false, Required: false},
		{Key: "secret", Label: "Mot de passe (optionnel)", Placeholder: "••••••••", Secret: true, Required: false},
	}},
	{ID: "tailscale", Name: "Tailscale", Category: "Réseau & Proxy", AuthType: "bearer", DefaultIcon: "lucide:shield", Fields: []PresetField{
		{Key: "secret", Label: "Clé API Tailscale", Placeholder: "tskey-api-...", Secret: true, Required: true},
		{Key: "extra", Label: "Tailnet (ou -)", Placeholder: "-", Secret: false, Required: false},
	}},
	{ID: "opnsense", Name: "OPNsense", Category: "Réseau & Proxy", AuthType: "basic", DefaultIcon: "lucide:router", Fields: []PresetField{
		{Key: "username", Label: "API Key", Placeholder: "Clé API OPNsense", Secret: false, Required: true},
		{Key: "secret", Label: "API Secret", Placeholder: "Secret OPNsense", Secret: true, Required: true},
	}},
	{ID: "cloudflare", Name: "Cloudflare", Category: "Réseau & Proxy", AuthType: "bearer", DefaultIcon: "lucide:cloud", Fields: []PresetField{
		{Key: "secret", Label: "API Token", Placeholder: "Token Cloudflare", Secret: true, Required: true},
		{Key: "extra", Label: "Zone ID (optionnel)", Placeholder: "Zone ID", Secret: false, Required: false},
	}},

	// Monitoring (6)
	{ID: "glances", Name: "Glances", Category: "Monitoring", AuthType: "none", DefaultIcon: "lucide:activity", Fields: optionalKeyField},
	{ID: "netdata", Name: "Netdata", Category: "Monitoring", AuthType: "none", DefaultIcon: "lucide:activity", Fields: optionalKeyField},
	{ID: "prometheus", Name: "Prometheus", Category: "Monitoring", AuthType: "none", DefaultIcon: "lucide:activity", Fields: optionalKeyField},
	{ID: "grafana", Name: "Grafana", Category: "Monitoring", AuthType: "bearer", DefaultIcon: "lucide:activity", Fields: apiKeyField},
	{ID: "uptime-kuma", Name: "Uptime Kuma", Category: "Monitoring", AuthType: "none", DefaultIcon: "lucide:activity", Fields: []PresetField{
		{Key: "extra", Label: "Slug page de statut", Placeholder: "default", Secret: false, Required: true},
	}},
	{ID: "speedtest-tracker", Name: "Speedtest Tracker", Category: "Monitoring", AuthType: "bearer", DefaultIcon: "lucide:activity", Fields: optionalKeyField},

	// Infra & Stockage (5)
	{ID: "proxmox", Name: "Proxmox VE", Category: "Infra & Stockage", AuthType: "custom", DefaultIcon: "lucide:server", Fields: []PresetField{
		{Key: "username", Label: "Token ID (user@realm!id)", Placeholder: "root@pam!pulseglass", Secret: false, Required: true},
		{Key: "secret", Label: "Token Secret", Placeholder: "UUID secret", Secret: true, Required: true},
	}},
	{ID: "pbs", Name: "Proxmox Backup Server", Category: "Infra & Stockage", AuthType: "custom", DefaultIcon: "lucide:database", Fields: []PresetField{
		{Key: "username", Label: "Token ID (user@pbs!id)", Placeholder: "root@pam!pulseglass", Secret: false, Required: true},
		{Key: "secret", Label: "Token Secret", Placeholder: "UUID secret", Secret: true, Required: true},
	}},
	{ID: "portainer", Name: "Portainer", Category: "Infra & Stockage", AuthType: "apikey", DefaultIcon: "lucide:box", Fields: apiKeyField},
	{ID: "syncthing", Name: "Syncthing", Category: "Infra & Stockage", AuthType: "apikey", DefaultIcon: "lucide:folder", Fields: apiKeyField},
	{ID: "truenas", Name: "TrueNAS", Category: "Infra & Stockage", AuthType: "bearer", DefaultIcon: "lucide:hard-drive", Fields: apiKeyField},

	// Domotique, Dev & Productivité (14)
	{ID: "homeassistant", Name: "Home Assistant", Category: "Domotique & Outils", AuthType: "bearer", DefaultIcon: "lucide:home", Fields: apiKeyField},
	{ID: "nextcloud", Name: "Nextcloud", Category: "Domotique & Outils", AuthType: "basic", DefaultIcon: "lucide:cloud", Fields: basicAuthFields},
	{ID: "paperless", Name: "Paperless-ngx", Category: "Domotique & Outils", AuthType: "apikey", DefaultIcon: "lucide:folder", Fields: apiKeyField},
	{ID: "gitea", Name: "Gitea / Forgejo", Category: "Dev & Sécurité", AuthType: "apikey", DefaultIcon: "lucide:terminal", Fields: apiKeyField},
	{ID: "gitlab", Name: "GitLab", Category: "Dev & Sécurité", AuthType: "apikey", DefaultIcon: "lucide:terminal", Fields: apiKeyField},
	{ID: "github", Name: "GitHub", Category: "Dev & Sécurité", AuthType: "bearer", DefaultIcon: "lucide:terminal", Fields: []PresetField{
		{Key: "secret", Label: "Personal Access Token", Placeholder: "ghp_...", Secret: true, Required: false},
		{Key: "extra", Label: "Owner/Repo ou Username", Placeholder: "owner/repo", Secret: false, Required: true},
	}},
	{ID: "authentik", Name: "Authentik", Category: "Dev & Sécurité", AuthType: "bearer", DefaultIcon: "lucide:shield", Fields: apiKeyField},
	{ID: "miniflux", Name: "Miniflux", Category: "Domotique & Outils", AuthType: "apikey", DefaultIcon: "lucide:book", Fields: apiKeyField},
	{ID: "gotify", Name: "Gotify", Category: "Domotique & Outils", AuthType: "apikey", DefaultIcon: "lucide:mail", Fields: apiKeyField},
	{ID: "linkding", Name: "Linkding", Category: "Domotique & Outils", AuthType: "apikey", DefaultIcon: "lucide:globe", Fields: apiKeyField},
	{ID: "changedetection", Name: "changedetection.io", Category: "Domotique & Outils", AuthType: "apikey", DefaultIcon: "lucide:activity", Fields: apiKeyField},
	{ID: "n8n", Name: "n8n", Category: "Domotique & Outils", AuthType: "apikey", DefaultIcon: "lucide:wrench", Fields: apiKeyField},
	{ID: "mealie", Name: "Mealie", Category: "Domotique & Outils", AuthType: "bearer", DefaultIcon: "lucide:book", Fields: apiKeyField},
	{ID: "vikunja", Name: "Vikunja", Category: "Domotique & Outils", AuthType: "bearer", DefaultIcon: "lucide:wrench", Fields: apiKeyField},
}

func IsValidPreset(id string) bool {
	for _, p := range AllPresets {
		if p.ID == id {
			return true
		}
	}
	return false
}
