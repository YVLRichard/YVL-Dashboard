package models

import "time"

type User struct {
	ID           int64     `json:"id"`
	Username     string    `json:"username"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"created_at"`
}

type Node struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Hostname  string     `json:"hostname"`
	IPLAN     string     `json:"ip_lan"`
	IPWAN     string     `json:"ip_wan"`
	OS        string     `json:"os"`
	Kernel    string     `json:"kernel"`
	IsLocal   bool       `json:"is_local"`
	Status    string     `json:"status"`
	LastSeen  *time.Time `json:"last_seen,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
}

type EnrollmentToken struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Token     string    `json:"token,omitempty"`
	Used      bool      `json:"used"`
	ExpiresAt time.Time `json:"expires_at"`
	CreatedAt time.Time `json:"created_at"`
}

type ProcessInfo struct {
	PID        int32   `json:"pid"`
	Name       string  `json:"name"`
	CPUPercent float64 `json:"cpu_percent"`
	MemPercent float32 `json:"mem_percent"`
	MemRSS     uint64  `json:"mem_rss"`
}

type SensorTemp struct {
	Key  string  `json:"key"`
	Temp float64 `json:"temp"`
	High float64 `json:"high,omitempty"`
}

type DiskInfo struct {
	Device      string  `json:"device"`
	Mountpoint  string  `json:"mountpoint"`
	Fstype      string  `json:"fstype"`
	Total       uint64  `json:"total"`
	Used        uint64  `json:"used"`
	Free        uint64  `json:"free"`
	UsedPercent float64 `json:"used_percent"`
	ReadBps     float64 `json:"read_bps"`
	WriteBps    float64 `json:"write_bps"`
	SmartStatus string  `json:"smart_status"`
}

type NetworkInfo struct {
	IPLAN        string  `json:"ip_lan"`
	IPWAN        string  `json:"ip_wan"`
	RxBps        float64 `json:"rx_bps"`
	TxBps        float64 `json:"tx_bps"`
	TotalRxBytes uint64  `json:"total_rx_bytes"`
	TotalTxBytes uint64  `json:"total_tx_bytes"`
	GatewayIP    string  `json:"gateway_ip"`
	PingGwMs     float64 `json:"ping_gw_ms"`
	PingDNSMs    float64 `json:"ping_dns_ms"`
	PingJitterMs float64 `json:"ping_jitter_ms"`
}

type ContainerInfo struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Image      string   `json:"image"`
	State      string   `json:"state"`
	Status     string   `json:"status"`
	Created    int64    `json:"created"`
	CPUPercent float64  `json:"cpu_percent"`
	MemUsage   uint64   `json:"mem_usage"`
	MemLimit   uint64   `json:"mem_limit"`
	MemPercent float64  `json:"mem_percent"`
	Ports      []string `json:"ports"`
}

type DockerSummary struct {
	Available  bool            `json:"available"`
	Running    int             `json:"running"`
	Total      int             `json:"total"`
	Containers []ContainerInfo `json:"containers"`
}

type ServiceStatus struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Type      string `json:"type"`
	Target    string `json:"target"`
	Scope     string `json:"scope"`
	Up        bool   `json:"up"`
	LatencyMs int64  `json:"latency_ms"`
	Error     string `json:"error,omitempty"`
	CheckedAt int64  `json:"checked_at"`
}

type UPSStatus struct {
	Available      bool    `json:"available"`
	Model          string  `json:"model,omitempty"`
	Status         string  `json:"status"`
	BatteryPercent float64 `json:"battery_percent"`
	LoadPercent    float64 `json:"load_percent"`
	RuntimeSeconds int     `json:"runtime_seconds"`
	InputVoltage   float64 `json:"input_voltage"`
}

type MetricSnapshot struct {
	NodeID       string          `json:"node_id"`
	NodeName     string          `json:"node_name"`
	Timestamp    int64           `json:"timestamp"`
	Hostname     string          `json:"hostname"`
	OS           string          `json:"os"`
	Platform     string          `json:"platform"`
	Kernel       string          `json:"kernel"`
	Arch         string          `json:"arch"`
	Uptime       uint64          `json:"uptime"`
	Load1        float64         `json:"load_1"`
	Load5        float64         `json:"load_5"`
	Load15       float64         `json:"load_15"`
	CPUModel     string          `json:"cpu_model"`
	CPUMhz       float64         `json:"cpu_mhz"`
	CPUCores     int             `json:"cpu_cores"`
	CPUPercent   float64         `json:"cpu_percent"`
	CPUPerCore   []float64       `json:"cpu_per_core"`
	RAMTotal     uint64          `json:"ram_total"`
	RAMUsed      uint64          `json:"ram_used"`
	RAMAvailable uint64          `json:"ram_available"`
	RAMPercent   float64         `json:"ram_percent"`
	SwapTotal    uint64          `json:"swap_total"`
	SwapUsed     uint64          `json:"swap_used"`
	SwapPercent  float64         `json:"swap_percent"`
	TempCelsius  float64         `json:"temp_celsius"`
	Sensors      []SensorTemp    `json:"sensors"`
	TopCPUProcs  []ProcessInfo   `json:"top_cpu_procs"`
	TopRAMProcs  []ProcessInfo   `json:"top_ram_procs"`
	Disks        []DiskInfo      `json:"disks"`
	Network      NetworkInfo     `json:"network"`
	Docker       DockerSummary   `json:"docker"`
	Services     []ServiceStatus `json:"services,omitempty"`
	UPS          UPSStatus       `json:"ups"`
}

type MetricHistoryPoint struct {
	Timestamp      int64   `json:"timestamp"`
	CPUPercent     float64 `json:"cpu_percent"`
	RAMPercent     float64 `json:"ram_percent"`
	RAMUsedBytes   uint64  `json:"ram_used_bytes"`
	RAMTotalBytes  uint64  `json:"ram_total_bytes"`
	TempCelsius    float64 `json:"temp_celsius"`
	Load1          float64 `json:"load_1"`
	NetRxBps       float64 `json:"net_rx_bps"`
	NetTxBps       float64 `json:"net_tx_bps"`
	PingGwMs       float64 `json:"ping_gw_ms"`
	PingDNSMs      float64 `json:"ping_dns_ms"`
	PingJitterMs   float64 `json:"ping_jitter_ms"`
	DiskMaxPercent float64 `json:"disk_max_percent"`
}

type MonitoredService struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Type        string    `json:"type"`
	Target      string    `json:"target"`
	Scope       string    `json:"scope"`
	IntervalSec int       `json:"interval_sec"`
	Enabled     bool      `json:"enabled"`
	CreatedAt   time.Time `json:"created_at"`
}

type ServiceCheck struct {
	ID        int64  `json:"id,omitempty"`
	ServiceID string `json:"service_id,omitempty"`
	Up        bool   `json:"up"`
	LatencyMs int64  `json:"latency_ms"`
	Error     string `json:"error,omitempty"`
	CheckedAt int64  `json:"checked_at"`
}

type ServiceSummary struct {
	Service      MonitoredService `json:"service"`
	Current      *ServiceStatus   `json:"current,omitempty"`
	Uptime24h    float64          `json:"uptime_24h"`
	Uptime7d     float64          `json:"uptime_7d"`
	AvgLatencyMs float64          `json:"avg_latency_ms"`
	Heartbeats   []ServiceCheck   `json:"heartbeats"`
}

type PublicServiceSummary struct {
	ID           string         `json:"id"`
	Name         string         `json:"name"`
	Type         string         `json:"type"`
	Scope        string         `json:"scope"`
	Up           bool           `json:"up"`
	LatencyMs    int64          `json:"latency_ms"`
	Uptime24h    float64        `json:"uptime_24h"`
	Uptime7d     float64        `json:"uptime_7d"`
	AvgLatencyMs float64        `json:"avg_latency_ms"`
	CheckedAt    int64          `json:"checked_at"`
	Heartbeats   []ServiceCheck `json:"heartbeats"`
}

type NotificationChannel struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Type       string    `json:"type"`
	ConfigJSON string    `json:"config_json"`
	Enabled    bool      `json:"enabled"`
	CreatedAt  time.Time `json:"created_at"`
}

type AlertRule struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	NodeID        string     `json:"node_id"`
	Metric        string     `json:"metric"`
	Threshold     float64    `json:"threshold"`
	DurationSec   int        `json:"duration_sec"`
	ChannelID     string     `json:"channel_id"`
	Enabled       bool       `json:"enabled"`
	LastTriggered *time.Time `json:"last_triggered,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
}

type AlertEvent struct {
	ID          int64     `json:"id"`
	RuleID      string    `json:"rule_id"`
	NodeID      string    `json:"node_id"`
	Severity    string    `json:"severity"`
	Message     string    `json:"message"`
	TriggeredAt time.Time `json:"triggered_at"`
}

type LauncherCategory struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	ParentID string `json:"parent_id,omitempty"`
	Icon     string `json:"icon,omitempty"`
	Color    string `json:"color,omitempty"`
}

type LauncherApp struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	URL          string `json:"url"`
	Icon         string `json:"icon"`
	IconColor    string `json:"icon_color,omitempty"`
	BorderColor  string `json:"border_color,omitempty"`
	Category     string `json:"category"`
	CategoryID   string `json:"category_id,omitempty"`
	Description  string `json:"description,omitempty"`
	ServiceID    string `json:"service_id,omitempty"`
	OpenInNewTab bool   `json:"open_in_new_tab"`
}

type TileStyle struct {
	Opacity *float64 `json:"opacity,omitempty"` // 0.0 to 1.0
	Blur    *int     `json:"blur,omitempty"`    // 0 to 40 px
}

type DashboardTab struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Icon    string   `json:"icon,omitempty"`
	Widgets []string `json:"widgets"`
}

type AppSettings struct {
	Title                      string               `json:"title"`
	LogoURL                    string               `json:"logo_url"`
	Theme                      string               `json:"theme"`
	BackgroundMode             string               `json:"background_mode"`
	BackgroundURL              string               `json:"background_url"`
	BackgroundAnimation        string               `json:"background_animation"`
	BackgroundAnimationOpacity float64              `json:"background_animation_opacity"`
	BackgroundAnimationColor   string               `json:"background_animation_color"`
	BackgroundAnimationSpeed   float64              `json:"background_animation_speed"`
	BackgroundAnimationDensity float64              `json:"background_animation_density"`
	AccentColor                string               `json:"accent_color"`
	CardBlur                   int                  `json:"card_blur"`
	CardOpacity                float64              `json:"card_opacity"`
	TileStyles                 map[string]TileStyle `json:"tile_styles,omitempty"`
	TempUnit                   string               `json:"temp_unit"`
	NetUnit                    string               `json:"net_unit"`
	WeatherCity                string               `json:"weather_city,omitempty"`
	RefreshSec                 float64              `json:"refresh_sec"`
	RetentionDays              int                  `json:"retention_days"`
	HiddenWidgets              []string             `json:"hidden_widgets"`
	Layout                     map[string]any       `json:"layout"`
	DashboardTabs              []DashboardTab       `json:"dashboard_tabs,omitempty"`
	LauncherApps               []LauncherApp        `json:"launcher_apps"`
	LauncherCategories         []LauncherCategory   `json:"launcher_categories"`
	AutoBackupEnabled          bool                 `json:"auto_backup_enabled"`
	AutoBackupIntervalHours    int                  `json:"auto_backup_interval_hours"`
	AutoBackupRetention        int                  `json:"auto_backup_retention"`
}

// Maintenance & OS Updates models
type PackageUpdate struct {
	Name           string `json:"name"`
	CurrentVersion string `json:"current_version"`
	NewVersion     string `json:"new_version"`
	Security       bool   `json:"security"`
}

type MaintenanceConfig struct {
	NodeID     string `json:"node_id"`
	SSHHost    string `json:"ssh_host"`
	SSHPort    int    `json:"ssh_port"`
	SSHUser    string `json:"ssh_user"`
	SSHHostKey string `json:"-"`
}

type NodeMaintenanceStatus struct {
	NodeID          string          `json:"node_id"`
	NodeName        string          `json:"node_name"`
	NodeOnline      bool            `json:"node_online"`
	Configured      bool            `json:"configured"`
	SSHHost         string          `json:"ssh_host"`
	SSHPort         int             `json:"ssh_port"`
	SSHUser         string          `json:"ssh_user"`
	OS              string          `json:"os"`
	TotalUpdates    int             `json:"total_updates"`
	SecurityUpdates int             `json:"security_updates"`
	RebootRequired  bool            `json:"reboot_required"`
	RebootReason    string          `json:"reboot_reason,omitempty"`
	Packages        []PackageUpdate `json:"packages"`
	LastError       string          `json:"last_error,omitempty"`
	LastChecked     *time.Time      `json:"last_checked,omitempty"`
	Updating        bool            `json:"updating"`
}

type MaintenanceJob struct {
	ID         string     `json:"id"`
	NodeID     string     `json:"node_id"`
	NodeName   string     `json:"node_name"`
	Status     string     `json:"status"` // "running" | "success" | "error"
	Output     string     `json:"output"`
	StartedAt  time.Time  `json:"started_at"`
	FinishedAt *time.Time `json:"finished_at,omitempty"`
}
