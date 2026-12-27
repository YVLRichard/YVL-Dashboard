import type {
  AlertEvent,
  AlertRule,
  AppSettings,
  BackupRestoreSummary,
  EncryptedBackupEnvelope,
  EnrollmentToken,
  IntegrationPreset,
  IntegrationStatsResponse,
  IntegrationView,
  MaintenanceJob,
  MetricHistoryPoint,
  MetricSnapshot,
  MonitoredService,
  NodeInfo,
  NodeMaintenanceStatus,
  NotificationChannel,
  NotificationChannelType,
  PublicStatusResponse,
  SQLiteBackupFile,
  SQLiteBackupStatus,
  ServiceCheck,
  ServiceScope,
  ServiceStatus,
  ServiceSummary,
  WeatherResponse,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  authStatus: () =>
    request<{
      needs_setup: boolean;
      authenticated: boolean;
      username: string;
      role?: string;
      sso_active?: boolean;
      sso_enabled?: boolean;
    }>('/api/auth/status'),
  setup: (username: string, password: string) =>
    request<{ user: { id: number; username: string; role: string } }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    request<{ user: { id: number; username: string; role: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  listNodes: () =>
    request<{ nodes: NodeInfo[]; snapshots: Record<string, MetricSnapshot> }>('/api/nodes'),
  renameNode: (id: string, name: string) =>
    request<{ id: string; name: string }>(`/api/nodes/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
  deleteNode: (id: string) => request<{ ok: boolean }>(`/api/nodes/${id}`, { method: 'DELETE' }),
  nodeHistory: (id: string, range: '1h' | '24h' | '7d') =>
    request<{ node_id: string; range: string; points: MetricHistoryPoint[] }>(
      `/api/nodes/${id}/history?range=${range}`,
    ),

  listTokens: () => request<{ tokens: EnrollmentToken[] }>('/api/agents/tokens'),
  createToken: (name: string, ttl_minutes = 60) =>
    request<EnrollmentToken>('/api/agents/tokens', {
      method: 'POST',
      body: JSON.stringify({ name, ttl_minutes }),
    }),
  deleteToken: (id: string) =>
    request<{ ok: boolean }>(`/api/agents/tokens/${id}`, { method: 'DELETE' }),

  getSettings: () => request<AppSettings>('/api/settings'),
  saveSettings: (settings: AppSettings) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  exportBackup: (passphrase: string) =>
    request<EncryptedBackupEnvelope>('/api/settings/backup/export', {
      method: 'POST',
      body: JSON.stringify({ passphrase }),
    }),
  importBackup: (passphrase: string, backup: EncryptedBackupEnvelope) =>
    request<{ ok: boolean; summary: BackupRestoreSummary; settings: AppSettings }>(
      '/api/settings/backup/import',
      {
        method: 'POST',
        body: JSON.stringify({ passphrase, backup }),
      },
    ),
  uploadBackground: async (file: File): Promise<{ url: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/settings/background', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Upload failed');
    }
    return res.json();
  },

  listServices: () =>
    request<{
      services: MonitoredService[];
      statuses: ServiceStatus[];
      summaries: ServiceSummary[];
    }>('/api/services'),
  serviceHistory: (id: string, range: '1h' | '24h' | '7d') =>
    request<{
      service_id: string;
      range: string;
      points: ServiceCheck[];
      incidents: ServiceCheck[];
    }>(`/api/services/${id}/history?range=${range}`),
  publicStatus: () => request<PublicStatusResponse>('/api/public/status'),
  createService: (payload: {
    name: string;
    type: 'http' | 'tcp';
    target: string;
    scope?: ServiceScope;
    interval_sec?: number;
  }) =>
    request<MonitoredService>('/api/services', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateService: (
    id: string,
    payload: Partial<{
      name: string;
      type: 'http' | 'tcp';
      target: string;
      scope: ServiceScope;
      interval_sec: number;
      enabled: boolean;
    }>,
  ) =>
    request<MonitoredService>(`/api/services/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateServiceScope: (id: string, scope: ServiceScope) =>
    request<MonitoredService>(`/api/services/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ scope }),
    }),
  deleteService: (id: string) =>
    request<{ ok: boolean }>(`/api/services/${id}`, { method: 'DELETE' }),

  listChannels: () => request<{ channels: NotificationChannel[] }>('/api/alerts/channels'),
  createChannel: (payload: {
    name: string;
    type: NotificationChannelType;
    config: Record<string, unknown>;
  }) =>
    request<NotificationChannel>('/api/alerts/channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Weather proxy
  getWeather: (city: string, unit: 'C' | 'F' = 'C') =>
    request<WeatherResponse>(
      `/api/weather?city=${encodeURIComponent(city)}&unit=${encodeURIComponent(unit)}`,
    ),

  // App Launcher API Integrations
  listIntegrationPresets: () =>
    request<{ presets: IntegrationPreset[] }>('/api/integrations/presets'),
  listIntegrations: () =>
    request<{ integrations: IntegrationView[] }>('/api/integrations'),
  upsertIntegration: (
    appId: string,
    payload: {
      preset: string;
      url: string;
      username?: string;
      secret?: string;
      extra?: string;
      enabled?: boolean;
    },
  ) =>
    request<IntegrationView>(`/api/integrations/${encodeURIComponent(appId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteIntegration: (appId: string) =>
    request<{ ok: boolean }>(`/api/integrations/${encodeURIComponent(appId)}`, {
      method: 'DELETE',
    }),
  getIntegrationStats: (appId: string, refresh = false) =>
    request<IntegrationStatsResponse>(
      `/api/integrations/${encodeURIComponent(appId)}/stats${refresh ? '?refresh=1' : ''}`,
    ),
  testIntegration: (payload: {
    app_id?: string;
    preset: string;
    url: string;
    username?: string;
    secret?: string;
    extra?: string;
  }) =>
    request<IntegrationStatsResponse>('/api/integrations/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Portable JSON Export / Import (with optional encrypted integrations)
  exportJSON: (include_integrations: boolean, passphrase = '') =>
    request<Record<string, unknown>>('/api/settings/backup/export-json', {
      method: 'POST',
      body: JSON.stringify({ include_integrations, passphrase }),
    }),
  importJSON: (data: Record<string, unknown>, passphrase = '') =>
    request<{
      ok: boolean;
      summary: BackupRestoreSummary;
      integrations_restored: number;
      settings: AppSettings;
    }>('/api/settings/backup/import-json', {
      method: 'POST',
      body: JSON.stringify({ data, passphrase }),
    }),

  // Automatic SQLite backups
  listSQLiteBackups: () => request<SQLiteBackupStatus>('/api/backups/sqlite'),
  runSQLiteBackup: () =>
    request<SQLiteBackupFile>('/api/backups/sqlite/run', { method: 'POST' }),
  deleteSQLiteBackup: (name: string) =>
    request<{ ok: boolean }>(`/api/backups/sqlite/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  deleteChannel: (id: string) =>
    request<{ ok: boolean }>(`/api/alerts/channels/${id}`, { method: 'DELETE' }),
  testChannel: (id: string) =>
    request<{ ok: boolean }>(`/api/alerts/channels/${id}/test`, { method: 'POST' }),

  listRules: () => request<{ rules: AlertRule[] }>('/api/alerts/rules'),
  createRule: (payload: {
    name: string;
    node_id: string;
    metric: 'cpu' | 'ram' | 'disk' | 'temp' | 'offline';
    threshold: number;
    duration_sec: number;
    channel_id: string;
  }) =>
    request<AlertRule>('/api/alerts/rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteRule: (id: string) =>
    request<{ ok: boolean }>(`/api/alerts/rules/${id}`, { method: 'DELETE' }),
  listEvents: () => request<{ events: AlertEvent[] }>('/api/alerts/events'),

  // Maintenance
  maintenanceOverview: () =>
    request<{
      nodes: NodeMaintenanceStatus[];
      jobs: MaintenanceJob[];
      public_key: string;
      install_command: string;
    }>('/api/maintenance/overview'),
  saveMaintenanceSSH: (nodeId: string, payload: { ssh_host: string; ssh_port: number; ssh_user: string }) =>
    request<{ node_id: string }>(`/api/maintenance/nodes/${nodeId}/ssh`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  checkMaintenance: (nodeId?: string) =>
    request<{ nodes?: NodeMaintenanceStatus[] }>('/api/maintenance/check', {
      method: 'POST',
      body: JSON.stringify(nodeId ? { node_id: nodeId } : {}),
    }),
  upgradeMaintenance: (nodeIds: string[]) =>
    request<{ started: string[] }>('/api/maintenance/upgrade', {
      method: 'POST',
      body: JSON.stringify({ node_ids: nodeIds }),
    }),
  rebootMaintenanceNode: (nodeId: string) =>
    request<{ ok: boolean }>(`/api/maintenance/nodes/${nodeId}/reboot`, {
      method: 'POST',
    }),
};
