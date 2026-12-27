import React from 'react';
import { Cpu, HardDrive, Server, Thermometer, Zap } from 'lucide-react';
import { GlassCard } from '../components/GlassCard';
import { useMetrics } from '../context/MetricsContext';
import { useSettings } from '../context/SettingsContext';
import { formatBytes, formatTemp, formatUptime } from '../utils/format';

export const ServerDetailPage: React.FC = () => {
  const { snapshots, selectedNodeId } = useMetrics();
  const { settings } = useSettings();
  const snap = snapshots[selectedNodeId] || Object.values(snapshots)[0];

  if (!snap) {
    return (
      <GlassCard title="Détail Serveur">
        <p className="text-sm text-slate-400">En attente des premières métriques...</p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-5">
      <GlassCard
        title={`${snap.node_name} (${snap.hostname})`}
        subtitle={`${snap.platform} · Kernel ${snap.kernel} · ${snap.arch}`}
        icon={<Server className="w-4 h-4" />}
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400 mb-1">Processeur</div>
            <div className="font-medium text-slate-100 truncate" title={snap.cpu_model}>
              {snap.cpu_model || 'N/A'}
            </div>
            <div className="font-mono text-[11px] text-cyan-300 mt-0.5 tabular-nums">
              {snap.cpu_cores} cœurs · {snap.cpu_mhz ? `${(snap.cpu_mhz / 1000).toFixed(2)} GHz` : '—'}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 flex flex-col justify-between gap-2">
            <div className="text-slate-400">Mémoire &amp; Swap</div>
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex justify-between items-baseline text-[11px] font-mono tabular-nums">
                  <span className="text-slate-300">RAM</span>
                  <span className="text-emerald-300 font-semibold">
                    {snap.ram_percent.toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, snap.ram_percent)}%`,
                      background:
                        snap.ram_percent > 90
                          ? '#f43f5e'
                          : snap.ram_percent > 75
                            ? '#f59e0b'
                            : 'linear-gradient(90deg, #10b981, #22d3ee)',
                    }}
                  />
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {formatBytes(snap.ram_used)} / {formatBytes(snap.ram_total)}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between items-baseline text-[11px] font-mono tabular-nums">
                  <span className="text-slate-300">Swap</span>
                  <span className="text-cyan-300 font-semibold">
                    {snap.swap_total > 0 ? `${snap.swap_percent.toFixed(0)}%` : '—'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${snap.swap_total > 0 ? Math.min(100, snap.swap_percent) : 0}%`,
                      background:
                        snap.swap_percent > 85
                          ? '#f43f5e'
                          : snap.swap_percent > 60
                            ? '#f59e0b'
                            : 'linear-gradient(90deg, #22d3ee, #818cf8)',
                    }}
                  />
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {formatBytes(snap.swap_used)} / {formatBytes(snap.swap_total)}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-slate-400">
              <span>Load Average</span>
              <span className="text-[10px] font-mono text-slate-500">/{snap.cpu_cores || 1}c</span>
            </div>
            <div className="space-y-2">
              {(
                [
                  { label: '1m', val: snap.load_1 },
                  { label: '5m', val: snap.load_5 },
                  { label: '15m', val: snap.load_15 },
                ] as const
              ).map((item) => {
                const cores = Math.max(1, snap.cpu_cores || 1);
                const pct = Math.min(100, (item.val / cores) * 100);
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">{item.label}</span>
                      <span className="text-fuchsia-300 font-semibold">{item.val.toFixed(2)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          background:
                            pct > 90
                              ? '#f43f5e'
                              : pct > 65
                                ? '#f59e0b'
                                : 'linear-gradient(90deg, #a855f7, #ec4899)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400 mb-1">Uptime &amp; Temp</div>
            <div className="font-mono text-slate-100 font-semibold tabular-nums">
              {formatUptime(snap.uptime)}
            </div>
            <div className="font-mono text-[11px] text-amber-300 mt-0.5 tabular-nums">
              CPU: {formatTemp(snap.temp_celsius, settings.temp_unit)}
            </div>
          </div>
        </div>
      </GlassCard>

      <GlassCard
        title="Utilisation CPU par cœur"
        subtitle={`Global : ${snap.cpu_percent.toFixed(1)}%`}
        icon={<Cpu className="w-4 h-4" />}
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 uw:grid-cols-12 gap-2.5">
          {(snap.cpu_per_core || []).map((pct, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-white/[0.03] border border-white/5 p-2.5 flex flex-col gap-1.5"
            >
              <div className="flex justify-between text-[11px] font-mono tabular-nums">
                <span className="text-slate-400">C{idx}</span>
                <span className="text-cyan-300 font-semibold">{pct.toFixed(0)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, pct)}%`,
                    background:
                      pct > 85
                        ? '#f43f5e'
                        : pct > 60
                          ? '#f59e0b'
                          : 'linear-gradient(90deg, #22d3ee, #34d399)',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard title="Top Processus — CPU" icon={<Cpu className="w-4 h-4" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-white/10 text-left">
                  <th className="pb-2">PID</th>
                  <th className="pb-2">Processus</th>
                  <th className="pb-2 text-right">CPU %</th>
                  <th className="pb-2 text-right">RAM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                {(snap.top_cpu_procs || []).map((p) => (
                  <tr key={p.pid} className="hover:bg-white/[0.03]">
                    <td className="py-1.5 text-slate-400">{p.pid}</td>
                    <td className="py-1.5 font-sans text-slate-200 truncate max-w-[180px]">{p.name}</td>
                    <td className="py-1.5 text-right text-cyan-300">{p.cpu_percent.toFixed(1)}%</td>
                    <td className="py-1.5 text-right text-slate-300">{formatBytes(p.mem_rss, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>

        <GlassCard title="Top Processus — RAM" icon={<HardDrive className="w-4 h-4" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-white/10 text-left">
                  <th className="pb-2">PID</th>
                  <th className="pb-2">Processus</th>
                  <th className="pb-2 text-right">RAM %</th>
                  <th className="pb-2 text-right">RSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                {(snap.top_ram_procs || []).map((p) => (
                  <tr key={p.pid} className="hover:bg-white/[0.03]">
                    <td className="py-1.5 text-slate-400">{p.pid}</td>
                    <td className="py-1.5 font-sans text-slate-200 truncate max-w-[180px]">{p.name}</td>
                    <td className="py-1.5 text-right text-emerald-300">{p.mem_percent.toFixed(1)}%</td>
                    <td className="py-1.5 text-right text-slate-300">{formatBytes(p.mem_rss, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </div>

      <GlassCard title="Capteurs & Températures" icon={<Thermometer className="w-4 h-4" />}>
        <div className="grid grid-cols-2 sm:grid-cols-4 uw:grid-cols-6 gap-2.5">
          {(snap.sensors || []).map((s) => (
            <div
              key={s.key}
              className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
            >
              <span className="text-slate-300 truncate">{s.key}</span>
              <span className="font-mono font-semibold text-amber-300 tabular-nums">
                {formatTemp(s.temp, settings.temp_unit)}
              </span>
            </div>
          ))}
          {(!snap.sensors || snap.sensors.length === 0) && (
            <p className="text-xs text-slate-400 col-span-2">
              Aucun capteur thermique exposé par le noyau/hôte.
            </p>
          )}
        </div>

        <div className="mt-4 pt-4 border-t border-white/10">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300 mb-2">
            <Zap className="w-4 h-4" /> Module Onduleur (UPS)
          </div>
          <p className="text-xs text-slate-400">
            {snap.ups.available
              ? `${snap.ups.model} — ${snap.ups.status} (${snap.ups.battery_percent}% batterie, charge ${snap.ups.load_percent}%)`
              : 'Emplacement réservé pour intégration NUT (Network UPS Tools) ou plugin énergie.'}
          </p>
        </div>
      </GlassCard>
    </div>
  );
};
