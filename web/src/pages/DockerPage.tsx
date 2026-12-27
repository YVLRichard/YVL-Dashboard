import React, { useMemo, useState } from 'react';
import { Box, Search } from 'lucide-react';
import { GlassCard } from '../components/GlassCard';
import { useMetrics } from '../context/MetricsContext';
import { formatBytes } from '../utils/format';

export const DockerPage: React.FC = () => {
  const { snapshots, selectedNodeId } = useMetrics();
  const snap = snapshots[selectedNodeId] || Object.values(snapshots)[0];
  const docker = snap?.docker;

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'running' | 'stopped'>('all');

  const filtered = useMemo(() => {
    const list = docker?.containers || [];
    return list.filter((c) => {
      if (filter === 'running' && c.state !== 'running') return false;
      if (filter === 'stopped' && c.state === 'running') return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q);
      }
      return true;
    });
  }, [docker?.containers, filter, query]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <GlassCard>
          <div className="text-xs text-slate-400">Conteneurs actifs</div>
          <div className="text-3xl font-mono font-bold text-emerald-400 tabular-nums mt-1">
            {docker?.running ?? 0}
          </div>
        </GlassCard>
        <GlassCard>
          <div className="text-xs text-slate-400">Conteneurs arrêtés</div>
          <div className="text-3xl font-mono font-bold text-amber-300 tabular-nums mt-1">
            {docker ? docker.total - docker.running : 0}
          </div>
        </GlassCard>
        <GlassCard>
          <div className="text-xs text-slate-400">Total</div>
          <div className="text-3xl font-mono font-bold text-cyan-300 tabular-nums mt-1">
            {docker?.total ?? 0}
          </div>
        </GlassCard>
      </div>

      <GlassCard
        title="Conteneurs Docker"
        subtitle={
          docker?.available
            ? `Hôte : ${snap?.node_name}`
            : 'Montez /var/run/docker.sock:ro pour activer le monitoring Docker'
        }
        icon={<Box className="w-4 h-4" />}
        action={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrer..."
                className="glass-input rounded-xl pl-8 pr-3 py-1 text-xs w-36 sm:w-48"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'all' | 'running' | 'stopped')}
              className="glass-input rounded-xl px-2.5 py-1 text-xs"
            >
              <option value="all" className="bg-slate-900">Tous</option>
              <option value="running" className="bg-slate-900">Actifs</option>
              <option value="stopped" className="bg-slate-900">Arrêtés</option>
            </select>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-white/10 text-left">
                <th className="pb-2.5 pr-3">Nom &amp; Image</th>
                <th className="pb-2.5 pr-3">Statut</th>
                <th className="pb-2.5 pr-3 text-right">CPU %</th>
                <th className="pb-2.5 pr-3 text-right">RAM</th>
                <th className="pb-2.5">Ports exposés</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-white/[0.03]">
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          c.state === 'running'
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : 'bg-slate-500'
                        }`}
                      />
                      <div>
                        <div className="font-semibold text-slate-100">{c.name}</div>
                        <div className="font-mono text-[10px] text-slate-400 truncate max-w-[260px]">
                          {c.image}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-mono ${
                        c.state === 'running'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-500/15 text-slate-300 border border-slate-500/30'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-cyan-300">
                    {c.state === 'running' ? `${c.cpu_percent.toFixed(2)}%` : '—'}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-200">
                    {c.state === 'running' ? (
                      <div>
                        <div>{formatBytes(c.mem_usage, 1)}</div>
                        <div className="text-[10px] text-slate-400">{c.mem_percent.toFixed(1)}%</div>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {(c.ports || []).slice(0, 4).map((p) => (
                        <span
                          key={p}
                          className="px-1.5 py-0.5 rounded-md bg-white/5 border border-white/10 font-mono text-[10px] text-slate-300"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Aucun conteneur correspondant.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
};
