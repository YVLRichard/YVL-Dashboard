import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ExternalLink, Globe, HeartPulse, Home, XCircle } from 'lucide-react';
import type { PageId, ServiceStatus } from '../types';
import { GlassCard } from './GlassCard';

interface ServicesHealthTileProps {
  services: ServiceStatus[];
  onNavigate: (p: PageId) => void;
  compact?: boolean;
  draggable?: boolean;
}

const SELECTED_SERVICE_KEY = 'pulseglass.selectedServiceId';

export const ServicesHealthTile: React.FC<ServicesHealthTileProps> = ({
  services,
  onNavigate,
  compact = false,
  draggable = false,
}) => {
  const [hovered, setHovered] = useState<ServiceStatus | null>(null);

  const { internalServices, externalServices, stats } = useMemo(() => {
    const internal = services.filter((s) => s.scope !== 'external');
    const external = services.filter((s) => s.scope === 'external');
    const total = services.length;
    const up = services.filter((s) => s.up).length;
    const down = total - up;
    const upRatio = total > 0 ? (up / total) * 100 : 100;
    const latencies = services.filter((s) => s.up && s.latency_ms > 0).map((s) => s.latency_ms);
    const avgMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0;
    return {
      internalServices: internal,
      externalServices: external,
      stats: {
        total,
        up,
        down,
        upRatio,
        avgMs,
        internalUp: internal.filter((s) => s.up).length,
        externalUp: external.filter((s) => s.up).length,
      },
    };
  }, [services]);

  const openService = (svc: ServiceStatus) => {
    try {
      window.localStorage.setItem(SELECTED_SERVICE_KEY, svc.id);
    } catch {
      // ignore storage errors
    }
    onNavigate('services');
  };

  if (compact) {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {services.map((svc) => (
            <button
              key={svc.id}
              type="button"
              onClick={() => openService(svc)}
              onMouseEnter={() => setHovered(svc)}
              onMouseLeave={() => setHovered(null)}
              aria-label={`${svc.name}: ${svc.up ? `UP (${svc.latency_ms} ms)` : 'DOWN'}`}
              className={`w-4 h-4 rounded-[4px] border transition-all duration-150 hover:scale-125 focus:outline-none ${
                svc.up
                  ? 'bg-emerald-400/90 border-emerald-300/60 shadow-[0_0_8px_rgba(52,211,153,0.45)] hover:bg-emerald-300'
                  : 'bg-rose-500 border-rose-300/70 shadow-[0_0_10px_rgba(244,63,94,0.65)] animate-pulse hover:bg-rose-400'
              }`}
            />
          ))}
        </div>
        {hovered && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-white/10 text-[11px] font-mono">
            <span className="text-slate-100 truncate font-sans font-medium">{hovered.name}</span>
            <span className={hovered.up ? 'text-emerald-300 shrink-0' : 'text-rose-400 shrink-0'}>
              {hovered.up ? `UP · ${hovered.latency_ms} ms` : 'EN PANNE'}
            </span>
          </div>
        )}
      </div>
    );
  }

  const renderGroup = (
    label: string,
    icon: React.ReactNode,
    items: ServiceStatus[],
    upCount: number,
    badgeClass: string,
  ) => (
    <div className="rounded-xl bg-white/[0.025] border border-white/[0.08] p-2.5 space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${badgeClass}`}>
          {icon}
          {label}
        </span>
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
          {upCount}/{items.length} UP
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-[11px] text-slate-500 italic py-0.5">Aucun service {label.toLowerCase()}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {items.map((svc) => {
            const isHovered = hovered?.id === svc.id;
            return (
              <button
                key={svc.id}
                type="button"
                onClick={() => openService(svc)}
                onMouseEnter={() => setHovered(svc)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(svc)}
                onBlur={() => setHovered(null)}
                title={`${svc.name} (${svc.scope === 'external' ? 'Externe' : 'Interne'}) — ${
                  svc.up ? `Actif (${svc.latency_ms} ms)` : 'En panne'
                }`}
                className={`group relative w-6 h-6 sm:w-7 sm:h-7 rounded-md border transition-all duration-150 focus:outline-none ${
                  svc.up
                    ? 'bg-emerald-400/85 border-emerald-300/60 shadow-[0_0_10px_rgba(52,211,153,0.4)] hover:bg-emerald-300 hover:scale-110'
                    : 'bg-rose-500/95 border-rose-300/70 shadow-[0_0_12px_rgba(244,63,94,0.65)] animate-pulse hover:bg-rose-400 hover:scale-110'
                } ${isHovered ? 'ring-2 ring-white/70 scale-110' : ''}`}
              />
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <GlassCard
      className="!p-4 sm:!p-5"
      title="Santé des Services"
      subtitle={
        stats.total > 0
          ? `${stats.up}/${stats.total} actifs${stats.avgMs > 0 ? ` · Ping moyen ${stats.avgMs} ms` : ''}`
          : 'Aucune sonde HTTP/TCP configurée'
      }
      icon={<HeartPulse className="w-4 h-4" />}
      draggable={draggable}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {stats.total > 0 && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border ${
                stats.down === 0
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
              }`}
            >
              {stats.down === 0 ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Tous opérationnels
                </>
              ) : (
                <>
                  <XCircle className="w-3.5 h-3.5" /> {stats.down} en panne
                </>
              )}
            </span>
          )}
          <a
            href="/status"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-all"
            title="Ouvrir la page de statut publique"
          >
            <ExternalLink className="w-3 h-3" />
            <span className="hidden sm:inline">Statut</span>
          </a>
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[11px] text-cyan-200 transition-all"
          >
            Gérer <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      }
    >
      {stats.total === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs text-slate-400">
          <span>Ajoutez vos services (HTTP/TCP) pour visualiser leur état de santé en temps réel.</span>
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 font-medium"
          >
            Ajouter un service
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Health progress bar */}
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                stats.down === 0
                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                  : 'bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500'
              }`}
              style={{ width: `${stats.upRatio}%` }}
            />
          </div>

          {/* Separated Internal vs External sections */}
          <div className="grid grid-cols-1 sm:grid-cols-2 uw:grid-cols-3 gap-2.5">
            {renderGroup(
              'Internes',
              <Home className="w-3.5 h-3.5" />,
              internalServices,
              stats.internalUp,
              'text-cyan-300',
            )}
            {renderGroup(
              'Externes',
              <Globe className="w-3.5 h-3.5" />,
              externalServices,
              stats.externalUp,
              'text-violet-300',
            )}
          </div>

          {/* Live detail / legend bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] min-h-[28px]">
            {hovered ? (
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span
                  className={`w-2.5 h-2.5 rounded-[3px] shrink-0 ${
                    hovered.up ? 'bg-emerald-400' : 'bg-rose-500'
                  }`}
                />
                <span className="font-sans font-semibold text-white">{hovered.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] uppercase ${
                    hovered.scope === 'external'
                      ? 'bg-violet-500/15 border-violet-400/30 text-violet-300'
                      : 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
                  }`}
                >
                  {hovered.scope === 'external' ? 'Externe' : 'Interne'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] uppercase text-slate-400">
                  {hovered.type}
                </span>
                <span className={hovered.up ? 'text-emerald-300' : 'text-rose-300 font-semibold'}>
                  {hovered.up ? `Actif · ${hovered.latency_ms} ms` : 'En panne'}
                </span>
                {!hovered.up && hovered.error && (
                  <span className="text-rose-300/80 truncate max-w-[260px]">({hovered.error})</span>
                )}
              </div>
            ) : (
              <span className="text-slate-400">
                Survolez un carré pour les détails · Cliquez pour ouvrir l&apos;historique
              </span>
            )}

            <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]" />
                Actif ({stats.up})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.5)]" />
                En panne ({stats.down})
              </span>
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
};
