import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { useMaintenance } from '../context/MetricsContext';
import type { NodeMaintenanceStatus, PageId } from '../types';
import { GlassCard } from './GlassCard';

interface MaintenanceUpdatesTileProps {
  onNavigate: (p: PageId) => void;
  draggable?: boolean;
}

export const MaintenanceUpdatesTile: React.FC<MaintenanceUpdatesTileProps> = ({
  onNavigate,
  draggable = false,
}) => {
  const { maintenanceTick } = useMaintenance();
  const [nodes, setNodes] = useState<NodeMaintenanceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await api.maintenanceOverview();
      setNodes(res.nodes || []);
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, maintenanceTick]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadOverview();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadOverview]);

  const handleCheckAll = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const res = await api.checkMaintenance();
      if (res.nodes) {
        setNodes(res.nodes);
      } else {
        await loadOverview();
      }
    } catch {
      // ignore
    } finally {
      setChecking(false);
    }
  };

  const summary = useMemo(() => {
    const configured = nodes.filter((n) => n.configured);
    const withUpdates = configured.filter((n) => n.total_updates > 0);
    const withSecurity = configured.filter((n) => n.security_updates > 0);
    const withReboot = configured.filter((n) => n.reboot_required);
    const updating = configured.filter((n) => n.updating);
    const totalUpdates = configured.reduce((acc, n) => acc + (n.total_updates || 0), 0);
    const securityUpdates = configured.reduce((acc, n) => acc + (n.security_updates || 0), 0);

    const attentionNodes = configured
      .filter((n) => n.total_updates > 0 || n.reboot_required || n.updating)
      .sort((a, b) => {
        if (a.security_updates !== b.security_updates) return b.security_updates - a.security_updates;
        if (a.reboot_required !== b.reboot_required) return a.reboot_required ? -1 : 1;
        return b.total_updates - a.total_updates;
      });

    let severity: 'unconfigured' | 'ok' | 'warning' | 'critical' = 'ok';
    if (configured.length === 0) {
      severity = 'unconfigured';
    } else if (securityUpdates > 0 || withReboot.length > 0) {
      severity = 'critical';
    } else if (totalUpdates > 0) {
      severity = 'warning';
    }

    return {
      configuredCount: configured.length,
      totalNodes: nodes.length,
      withUpdatesCount: withUpdates.length,
      withSecurityCount: withSecurity.length,
      withRebootCount: withReboot.length,
      updatingCount: updating.length,
      totalUpdates,
      securityUpdates,
      attentionNodes,
      severity,
    };
  }, [nodes]);

  const cardHighlight =
    summary.severity === 'critical'
      ? '!border-rose-400/60 bg-gradient-to-br from-rose-500/[0.15] via-amber-500/[0.08] to-transparent shadow-[0_0_28px_rgba(244,63,94,0.22)] relative'
      : summary.severity === 'warning'
        ? '!border-amber-400/55 bg-gradient-to-br from-amber-500/[0.13] via-orange-500/[0.05] to-transparent shadow-[0_0_24px_rgba(245,158,11,0.18)] relative'
        : 'relative';

  const subtitle = loading
    ? 'Chargement...'
    : summary.severity === 'unconfigured'
      ? 'Aucune machine configurée en SSH'
      : summary.totalUpdates > 0 || summary.withRebootCount > 0
        ? `${summary.withUpdatesCount}/${summary.configuredCount} machine(s) à mettre à jour${
            summary.withRebootCount > 0 ? ` · ${summary.withRebootCount} redémarrage(s)` : ''
          }`
        : `${summary.configuredCount} machine(s) supervisée(s) · Tout est à jour`;

  const headerIcon =
    summary.severity === 'critical' ? (
      <ShieldAlert className="w-4 h-4 text-rose-300 animate-pulse" />
    ) : summary.severity === 'warning' ? (
      <Download className="w-4 h-4 text-amber-300 animate-bounce" />
    ) : (
      <Wrench className="w-4 h-4 text-emerald-400" />
    );

  return (
    <GlassCard
      className={`!p-4 sm:!p-5 ${cardHighlight}`}
      title="Mises à jour Système"
      subtitle={subtitle}
      icon={headerIcon}
      draggable={draggable}
      action={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCheckAll()}
            disabled={checking || summary.configuredCount === 0}
            title="Vérifier les mises à jour"
            className="inline-flex items-center justify-center p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-all disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin text-cyan-300' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('maintenance')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-all ${
              summary.severity === 'critical'
                ? 'bg-rose-500/25 hover:bg-rose-500/35 border-rose-400/50 text-rose-100'
                : summary.severity === 'warning'
                  ? 'bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/50 text-amber-100'
                  : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/30 text-cyan-200'
            }`}
          >
            Maintenance <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      }
    >
      {/* Animated top attention strip when updates/reboots are pending */}
      {(summary.severity === 'critical' || summary.severity === 'warning') && (
        <div
          className={`absolute top-0 left-0 right-0 h-[2.5px] ${
            summary.severity === 'critical'
              ? 'bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500 animate-pulse'
              : 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500'
          }`}
        />
      )}

      <div className="flex flex-col h-full gap-2.5">
        {/* Status Banner / Summary Badges */}
        {summary.severity === 'unconfigured' ? (
          <div className="flex flex-col justify-center h-full gap-2 text-xs text-slate-400">
            <p>Configurez l&apos;accès SSH dans Maintenance pour suivre les mises à jour de vos serveurs.</p>
          </div>
        ) : summary.severity === 'ok' ? (
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
            <div className="flex items-center gap-2 text-emerald-300 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Toutes les machines sont à jour</span>
            </div>
            <span className="font-mono text-[11px] text-emerald-200/80 tabular-nums shrink-0">
              {summary.configuredCount} hôte(s)
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {summary.totalUpdates > 0 && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${
                    summary.severity === 'critical'
                      ? 'bg-rose-500/20 text-rose-200 border-rose-400/45'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full animate-pulse ${
                      summary.severity === 'critical' ? 'bg-rose-400' : 'bg-amber-400'
                    }`}
                  />
                  {summary.totalUpdates} paquet(s) dispo
                </span>
              )}
              {summary.securityUpdates > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-rose-500/25 text-rose-200 border border-rose-400/50 animate-pulse">
                  <AlertTriangle className="w-3 h-3" />
                  {summary.securityUpdates} sécurité
                </span>
              )}
              {summary.withRebootCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/40">
                  <RotateCw className="w-3 h-3" />
                  {summary.withRebootCount} reboot requis
                </span>
              )}
            </div>

            {/* Affected machines list */}
            <div className="space-y-1.5 overflow-y-auto flex-1 min-h-0 pr-1">
              {summary.attentionNodes.map((n) => (
                <button
                  key={n.node_id}
                  type="button"
                  onClick={() => onNavigate('maintenance')}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/40 hover:bg-slate-950/60 border border-white/10 text-xs transition-colors text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        n.security_updates > 0 || n.reboot_required
                          ? 'bg-rose-400 shadow-[0_0_8px_#fb7185] animate-pulse'
                          : 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
                      }`}
                    />
                    <span className="font-medium text-slate-100 truncate">{n.node_name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums shrink-0">
                    {n.updating && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                        MAJ...
                      </span>
                    )}
                    {n.total_updates > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                        {n.total_updates} MAJ
                      </span>
                    )}
                    {n.security_updates > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 border border-rose-400/45">
                        {n.security_updates} sécu
                      </span>
                    )}
                    {n.reboot_required && (
                      <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/35">
                        Reboot
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </GlassCard>
  );
};
