import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { HeartbeatBar } from '../components/HeartbeatBar';
import type { PublicStatusResponse } from '../types';
import { ACCENT_PALETTE } from '../utils/format';

function uptimeColor(pct: number): string {
  if (pct >= 99) return 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35';
  if (pct >= 95) return 'text-amber-300 bg-amber-500/15 border-amber-500/35';
  return 'text-rose-300 bg-rose-500/15 border-rose-500/35';
}

export const StatusPage: React.FC = () => {
  const [data, setData] = useState<PublicStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await api.publicStatus();
      setData(res);
      setError('');
      const accent = ACCENT_PALETTE[res.accent_color] || ACCENT_PALETTE.cyan;
      document.documentElement.dataset.theme = res.theme || 'aurora';
      document.documentElement.style.setProperty('--accent-color', accent.hex);
      document.documentElement.style.setProperty('--accent-glow', accent.glow);
      document.title = `${res.title || 'PulseGlass'} — Page de statut`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le statut');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(id);
  }, [load]);

  const globalState = useMemo(() => {
    const services = data?.services || [];
    if (services.length === 0) return 'empty';
    const downCount = services.filter((s) => !s.up).length;
    if (downCount === 0) return 'operational';
    if (downCount === services.length) return 'major';
    return 'degraded';
  }, [data]);

  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-4xl mx-auto">
      {/* Background */}
      {data?.theme === 'obsidian' ? (
        <div className="fixed inset-0 -z-10 overflow-hidden bg-[#07080b]">
          <div className="absolute inset-0 obsidian-grid" />
          <div
            className="absolute -top-48 left-1/2 -translate-x-1/2 w-[90vw] max-w-[1100px] h-[440px] rounded-full blur-[140px] opacity-35"
            style={{
              background:
                'radial-gradient(circle, var(--accent-color) 0%, rgba(99,102,241,0.22) 45%, transparent 75%)',
            }}
          />
        </div>
      ) : (
        <div className="fixed inset-0 -z-10 overflow-hidden bg-[#050816]">
          <div className="absolute -top-1/3 -left-1/4 w-[70vw] h-[70vw] rounded-full bg-cyan-500/15 blur-[130px] animate-aurora" />
          <div
            className="absolute -bottom-1/3 -right-1/4 w-[65vw] h-[65vw] rounded-full bg-emerald-500/12 blur-[140px] animate-aurora"
            style={{ animationDelay: '-7s' }}
          />
        </div>
      )}

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          {data?.logo_url ? (
            <img
              src={data.logo_url}
              alt="Logo"
              className="w-10 h-10 rounded-xl object-cover border border-white/15"
            />
          ) : (
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border border-white/15 shadow-lg"
              style={{
                background: 'linear-gradient(135deg, var(--accent-color), rgba(16,185,129,0.75))',
              }}
            >
              <Activity className="w-5 h-5 text-slate-950" />
            </div>
          )}
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {data?.title || 'PulseGlass'}
            </h1>
            <p className="text-xs text-slate-400">Page de statut des services en temps réel</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void load(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Dashboard
          </a>
        </div>
      </header>

      {/* Global Operational Status Banner */}
      {loading ? (
        <div className="glass-card rounded-2xl p-6 text-center text-xs font-mono text-slate-400">
          Chargement de l&apos;état des services...
        </div>
      ) : error ? (
        <div className="glass-card rounded-2xl p-5 border-rose-500/40 bg-rose-500/10 text-sm text-rose-200">
          {error}
        </div>
      ) : (
        <div className="space-y-6">
          <div
            className={`glass-card rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border ${
              globalState === 'operational'
                ? 'border-emerald-500/40 bg-emerald-500/[0.08]'
                : globalState === 'degraded'
                  ? 'border-amber-500/40 bg-amber-500/[0.08]'
                  : globalState === 'major'
                    ? 'border-rose-500/40 bg-rose-500/[0.08]'
                    : 'border-white/10'
            }`}
          >
            <div className="flex items-center gap-3.5">
              {globalState === 'operational' && (
                <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
              )}
              {globalState === 'degraded' && (
                <AlertTriangle className="w-8 h-8 text-amber-400 shrink-0" />
              )}
              {globalState === 'major' && <XCircle className="w-8 h-8 text-rose-400 shrink-0" />}
              {globalState === 'empty' && <Activity className="w-8 h-8 text-cyan-400 shrink-0" />}
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {globalState === 'operational' && 'Tous les systèmes sont opérationnels'}
                  {globalState === 'degraded' && 'Perturbation partielle détectée'}
                  {globalState === 'major' && 'Incident majeur en cours'}
                  {globalState === 'empty' && 'Aucun service configuré'}
                </h2>
                <p className="text-xs text-slate-300/80 mt-0.5">
                  Dernière mise à jour :{' '}
                  {data?.updated_at
                    ? new Date(data.updated_at * 1000).toLocaleTimeString('fr-FR')
                    : '—'}{' '}
                  · Rafraîchissement automatique toutes les 15s
                </p>
              </div>
            </div>

            {data && data.services.length > 0 && (
              <div className="font-mono text-xs text-slate-200 px-3 py-1.5 rounded-xl bg-black/25 border border-white/10">
                {data.services.filter((s) => s.up).length} / {data.services.length} UP
              </div>
            )}
          </div>

          {/* Services List */}
          <div className="glass-card rounded-2xl p-4 sm:p-6 space-y-5">
            {data?.services.map((svc) => (
              <div
                key={svc.id}
                className="pb-5 last:pb-0 border-b last:border-b-0 border-white/10 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border shrink-0 ${uptimeColor(
                        svc.uptime_24h,
                      )}`}
                    >
                      {svc.uptime_24h.toFixed(2)}%
                    </span>
                    <span className="font-semibold text-sm text-white truncate">{svc.name}</span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/5 text-slate-400 border border-white/10">
                      {svc.type}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                    <span className="text-slate-400 hidden sm:inline">
                      7j : <strong className="text-slate-200">{svc.uptime_7d.toFixed(2)}%</strong>
                    </span>
                    <span className="text-cyan-300">
                      {svc.up ? `${svc.latency_ms} ms` : 'DOWN'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        svc.up
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          svc.up ? 'bg-emerald-400' : 'bg-rose-400'
                        }`}
                      />
                      {svc.up ? 'OPÉRATIONNEL' : 'HORS LIGNE'}
                    </span>
                  </div>
                </div>

                <HeartbeatBar beats={svc.heartbeats} maxBars={50} size="lg" showFooter />
              </div>
            ))}

            {data && data.services.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-6">
                Aucun service n&apos;est encore publié sur cette page de statut.
              </p>
            )}
          </div>

          <footer className="text-center text-[11px] text-slate-500 font-mono">
            Propulsé par {data?.title || 'PulseGlass'}
          </footer>
        </div>
      )}
    </div>
  );
};
