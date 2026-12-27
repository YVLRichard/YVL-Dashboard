export function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'Ko', 'Mo', 'Go', 'To', 'Po'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(decimals)} ${sizes[i]}`;
}

export function formatNetRate(bytesPerSec: number, unit: 'bps' | 'Bps' = 'bps'): string {
  const val = unit === 'bps' ? bytesPerSec * 8 : bytesPerSec;
  if (!val || val <= 0) return unit === 'bps' ? '0 bps' : '0 o/s';
  const k = 1000;
  const sizes = unit === 'bps' ? ['bps', 'Kbps', 'Mbps', 'Gbps'] : ['o/s', 'Ko/s', 'Mo/s', 'Go/s'];
  const i = Math.min(Math.floor(Math.log(val) / Math.log(k)), sizes.length - 1);
  return `${(val / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function formatTemp(celsius: number, unit: 'C' | 'F' = 'C'): string {
  if (!celsius || celsius <= 0) return '—';
  if (unit === 'F') {
    return `${((celsius * 9) / 5 + 32).toFixed(1)} °F`;
  }
  return `${celsius.toFixed(1)} °C`;
}

export function formatUptime(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}j ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatTimeShort(tsSec: number): string {
  const d = new Date(tsSec * 1000);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const ACCENT_PALETTE: Record<string, { hex: string; glow: string; label: string }> = {
  cyan: { hex: '#22d3ee', glow: 'rgba(34, 211, 238, 0.25)', label: 'Cyan Néon' },
  indigo: { hex: '#818cf8', glow: 'rgba(129, 140, 248, 0.28)', label: 'Indigo Velours' },
  ice: { hex: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.22)', label: 'Glacier Argent' },
  emerald: { hex: '#10b981', glow: 'rgba(16, 185, 129, 0.25)', label: 'Émeraude' },
  amber: { hex: '#f59e0b', glow: 'rgba(245, 158, 11, 0.25)', label: 'Ambre' },
  magenta: { hex: '#ec4899', glow: 'rgba(236, 72, 153, 0.25)', label: 'Magenta' },
  violet: { hex: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.25)', label: 'Violet' },
};
