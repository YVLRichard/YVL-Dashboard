export interface User {
  id: number;
  username: string;
  role: string;
}

export interface NodeInfo {
  id: string;
  name: string;
  hostname: string;
  ip_lan: string;
  ip_wan: string;
  os: string;
  kernel: string;
  is_local: boolean;
  status: 'online' | 'offline';
  last_seen?: string;
}

export interface EnrollmentToken {
  id: string;
  name: string;
  token?: string;
  used: boolean;
  expires_at: string;
  created_at: string;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu_percent: number;
  mem_percent: number;
  mem_rss: number;
}

export interface SensorTemp {
  key: string;
  temp: number;
  high?: number;
}

export interface DiskInfo {
  device: string;
  mountpoint: string;
  fstype: string;
  total: number;
  used: number;
  free: number;
  used_percent: number;
  read_bps: number;
  write_bps: number;
  smart_status: string;
}

export interface NetworkInfo {
  ip_lan: string;
  ip_wan: string;
  rx_bps: number;
  tx_bps: number;
  total_rx_bytes: number;
  total_tx_bytes: number;
  gateway_ip: string;
  ping_gw_ms: number;
  ping_dns_ms: number;
  ping_jitter_ms: number;
}

export interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  created: number;
  cpu_percent: number;
  mem_usage: number;
  mem_limit: number;
  mem_percent: number;
  ports?: string[];
}

export interface DockerSummary {
  available: boolean;
  running: number;
  total: number;
  containers: ContainerInfo[];
}

export type ServiceScope = 'internal' | 'external';

export interface ServiceStatus {
  id: string;
  name: string;
  type: 'http' | 'tcp';
  target: string;
  scope?: ServiceScope;
  up: boolean;
  latency_ms: number;
  error?: string;
  checked_at: number;
}

export interface MonitoredService {
  id: string;
  name: string;
  type: 'http' | 'tcp';
  target: string;
  scope?: ServiceScope;
  interval_sec: number;
  enabled: boolean;
}

export interface ServiceCheck {
  id?: number;
  service_id?: string;
  up: boolean;
  latency_ms: number;
  error?: string;
  checked_at: number;
}

export interface ServiceSummary {
  service: MonitoredService;
  current?: ServiceStatus;
  uptime_24h: number;
  uptime_7d: number;
  avg_latency_ms: number;
  heartbeats: ServiceCheck[];
}

export interface PublicServiceSummary {
  id: string;
  name: string;
  type: 'http' | 'tcp';
  scope?: ServiceScope;
  up: boolean;
  latency_ms: number;
  uptime_24h: number;
  uptime_7d: number;
  avg_latency_ms: number;
  checked_at: number;
  heartbeats: ServiceCheck[];
}

export type ThemeId =
  | 'aurora'
  | 'obsidian'
  | 'oled'
  | 'catppuccin-mocha'
  | 'nord'
  | 'tokyo-night'
  | 'dracula';
export type AccentColorId = 'cyan' | 'emerald' | 'amber' | 'magenta' | 'violet' | 'indigo' | 'ice';
export type BackgroundAnimationId =
  | 'none'
  | 'starfield'
  | 'halo'
  | 'aurora'
  | 'waves'
  | 'grid'
  | 'particles'
  | 'fireflies'
  | 'matrix'
  | 'prism'
  | 'snow';

export interface PublicStatusResponse {
  title: string;
  logo_url: string;
  theme?: ThemeId;
  accent_color: AccentColorId;
  background_mode: 'gradient' | 'image' | 'solid';
  updated_at: number;
  services: PublicServiceSummary[];
}

export interface UPSStatus {
  available: boolean;
  model?: string;
  status: string;
  battery_percent: number;
  load_percent: number;
  runtime_seconds: number;
  input_voltage: number;
}

export interface MetricSnapshot {
  node_id: string;
  node_name: string;
  timestamp: number;
  hostname: string;
  os: string;
  platform: string;
  kernel: string;
  arch: string;
  uptime: number;
  load_1: number;
  load_5: number;
  load_15: number;
  cpu_model: string;
  cpu_mhz: number;
  cpu_cores: number;
  cpu_percent: number;
  cpu_per_core?: number[];
  ram_total: number;
  ram_used: number;
  ram_available: number;
  ram_percent: number;
  swap_total: number;
  swap_used: number;
  swap_percent: number;
  temp_celsius: number;
  sensors?: SensorTemp[];
  top_cpu_procs?: ProcessInfo[];
  top_ram_procs?: ProcessInfo[];
  disks?: DiskInfo[];
  network: NetworkInfo;
  docker: DockerSummary;
  services?: ServiceStatus[];
  ups: UPSStatus;
}

export interface MetricHistoryPoint {
  timestamp: number;
  cpu_percent: number;
  ram_percent: number;
  ram_used_bytes: number;
  ram_total_bytes: number;
  temp_celsius: number;
  load_1: number;
  net_rx_bps: number;
  net_tx_bps: number;
  ping_gw_ms: number;
  ping_dns_ms: number;
  ping_jitter_ms: number;
  disk_max_percent: number;
}

export type NotificationChannelType = 'gotify' | 'webhook' | 'ntfy' | 'discord' | 'telegram';

export interface NotificationChannel {
  id: string;
  name: string;
  type: NotificationChannelType;
  config_json: string;
  enabled: boolean;
  created_at: string;
}

export interface AlertRule {
  id: string;
  name: string;
  node_id: string;
  metric: 'cpu' | 'ram' | 'disk' | 'temp' | 'offline';
  threshold: number;
  duration_sec: number;
  channel_id: string;
  enabled: boolean;
  last_triggered?: string;
}

export interface AlertEvent {
  id: number;
  rule_id: string;
  node_id: string;
  severity: string;
  message: string;
  triggered_at: string;
}

export type DisplayOrientation = 'landscape' | 'portrait';

export interface LauncherCategory {
  id: string;
  name: string;
  parent_id?: string;
  icon?: string;
  color?: string;
}

export interface LauncherApp {
  id: string;
  name: string;
  url: string;
  icon: string;
  icon_color?: string;
  border_color?: string;
  category: string;
  category_id?: string;
  description?: string;
  service_id?: string;
  open_in_new_tab: boolean;
}

export interface TileStyle {
  opacity?: number; // 0.0 to 1.0
  blur?: number; // 0 to 40 px
}

export interface DashboardTab {
  id: string;
  name: string;
  icon?: string;
  widgets: string[];
}

export interface IntegrationPresetField {
  key: string;
  label: string;
  placeholder: string;
  secret: boolean;
  required: boolean;
}

export interface IntegrationPreset {
  id: string;
  name: string;
  category: string;
  auth_type: string;
  default_icon: string;
  fields: IntegrationPresetField[];
}

export interface IntegrationView {
  app_id: string;
  preset: string;
  url: string;
  username?: string;
  has_secret: boolean;
  extra?: string;
  enabled: boolean;
}

export interface IntegrationStatItem {
  label: string;
  value: string;
  tone?: 'ok' | 'warn' | 'error' | 'info';
}

export interface IntegrationStatsResponse {
  app_id: string;
  preset: string;
  online: boolean;
  error?: string;
  stats: IntegrationStatItem[];
  fetched_at: number;
}

export interface WeatherResponse {
  city: string;
  latitude: number;
  longitude: number;
  unit: 'C' | 'F';
  temperature: number;
  apparent: number;
  humidity: number;
  wind_speed: number;
  weather_code: number;
  is_day: boolean;
  daily: {
    date: string;
    temp_max: number;
    temp_min: number;
    weather_code: number;
  }[];
  fetched_at: number;
}

export interface SQLiteBackupFile {
  name: string;
  size_bytes: number;
  created_at: string;
}

export interface SQLiteBackupStatus {
  enabled: boolean;
  interval_hours: number;
  retention: number;
  backup_dir: string;
  last_run?: string;
  last_error?: string;
  files: SQLiteBackupFile[];
}

export interface AppSettings {
  title: string;
  logo_url: string;
  theme?: ThemeId;
  background_mode: 'gradient' | 'image' | 'solid';
  background_url: string;
  background_animation?: BackgroundAnimationId;
  background_animation_opacity?: number;
  background_animation_color?: string;
  background_animation_speed?: number;
  background_animation_density?: number;
  accent_color: AccentColorId;
  card_blur: number;
  card_opacity: number;
  tile_styles?: Record<string, TileStyle>;
  temp_unit: 'C' | 'F';
  net_unit: 'bps' | 'Bps';
  weather_city?: string;
  refresh_sec: 0.5 | 1 | 2 | 5;
  retention_days: number;
  hidden_widgets: string[];
  layout: Record<string, unknown>;
  dashboard_tabs?: DashboardTab[];
  launcher_apps?: LauncherApp[];
  launcher_categories?: LauncherCategory[];
  auto_backup_enabled?: boolean;
  auto_backup_interval_hours?: number;
  auto_backup_retention?: number;
}

export interface PackageUpdate {
  name: string;
  current_version: string;
  new_version: string;
  security: boolean;
}

export interface NodeMaintenanceStatus {
  node_id: string;
  node_name: string;
  node_online: boolean;
  configured: boolean;
  ssh_host: string;
  ssh_port: number;
  ssh_user: string;
  os: string;
  total_updates: number;
  security_updates: number;
  reboot_required: boolean;
  reboot_reason?: string;
  packages: PackageUpdate[];
  last_error?: string;
  last_checked?: string;
  updating: boolean;
}

export interface MaintenanceJob {
  id: string;
  node_id: string;
  node_name: string;
  status: 'running' | 'success' | 'error';
  output: string;
  started_at: string;
  finished_at?: string;
}

export interface MaintenanceEvent {
  kind: 'log' | 'status' | 'done';
  job_id?: string;
  node_id: string;
  node_name?: string;
  line?: string;
  status?: string;
}

export interface EncryptedBackupEnvelope {
  format: string;
  version: number;
  created_at: string;
  kdf: {
    name: string;
    salt: string;
    time: number;
    memory: number;
    threads: number;
  };
  cipher: string;
  nonce: string;
  ciphertext: string;
}

export interface BackupRestoreSummary {
  nodes: number;
  monitored_services: number;
  notification_channels: number;
  alert_rules: number;
  maintenance_configs: number;
  ssh_key_restored: boolean;
}

export type PageId = 'overview' | 'detail' | 'docker' | 'services' | 'maintenance' | 'alerts' | 'settings';
