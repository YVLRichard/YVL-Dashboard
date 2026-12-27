import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  HeartPulse,
  Home,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassCard } from '../components/GlassCard';
import { HeartbeatBar } from '../components/HeartbeatBar';
import { AreaChart } from '../components/charts/AreaChart';
import { useAuth } from '../context/AuthContext';
import { useMetrics } from '../context/MetricsContext';
import type { ServiceCheck, ServiceScope, ServiceSummary } from '../types';

const SELECTED_SERVICE_KEY = 'pulseglass.selectedServiceId';

function getInitialSelectedService(): string {
  try {
    return window.localStorage.getItem(SELECTED_SERVICE_KEY) || '';
  } catch {
    return '';
  }
}

function uptimeBadgeClass(pct: number): string {
  if (pct >= 99) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35';
  if (pct >= 95) return 'bg-amber-500/20 text-amber-300 border-amber-500/35';
  return 'bg-rose-500/20 text-rose-300 border-rose-500/35';
}

export const ServicesPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const { services: liveStatuses } = useMetrics();
  const [summaries, setSummaries] = useState<ServiceSummary[]>([]);
  const [selectedId, setSelectedIdState] = useState<string>(getInitialSelectedService);
  const [range, setRange] = useState<'1h' | '24h' | '7d'>('1h');
  const [historyPoints, setHistoryPoints] = useState<ServiceCheck[]>([]);
  const [incidents, setIncidents] = useState<ServiceCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  const [svcName, setSvcName] = useState('');
  const [svcType, setSvcType] = useState<'http' | 'tcp'>('http');
  const [svcScope, setSvcScope] = useState<ServiceScope>('internal');
  const [svcTarget, setSvcTarget] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<'http' | 'tcp'>('http');
  const [editScope, setEditScope] = useState<ServiceScope>('internal');
  const [editTarget, setEditTarget] = useState('');
  const [editInterval, setEditInterval] = useState(30);
  const [editEnabled, setEditEnabled] = useState(true);
  const [toast, setToast] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const setSelectedId = useCallback((id: string) => {
    setSelectedIdState(id);
    try {
      window.localStorage.setItem(SELECTED_SERVICE_KEY, id);
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadSummaries = useCallback(async () => {
    try {
      const res = await api.listServices();
      const list = res.summaries || [];
      setSummaries(list);
      if (list.length > 0) {
        setSelectedIdState((cur) => {
          if (cur && list.some((s) => s.service.id === cur)) return cur;
          const first = list[0].service.id;
          try {
            window.localStorage.setItem(SELECTED_SERVICE_KEY, first);
          } catch {
            // ignore
          }
          return first;
        });
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummaries();
  }, [loadSummaries]);

  // Refresh summaries whenever live WebSocket services update arrives
  useEffect(() => {
    if (liveStatuses.length > 0) {
      void loadSummaries();
    }
  }, [liveStatuses, loadSummaries]);

  const loadHistory = useCallback(async () => {
    if (!selectedId) {
      setHistoryPoints([]);
      setIncidents([]);
      return;
    }
    try {
      const res = await api.serviceHistory(selectedId, range);
      setHistoryPoints(res.points || []);
      setIncidents(res.incidents || []);
    } catch {
      setHistoryPoints([]);
      setIncidents([]);
    }
  }, [selectedId, range]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, liveStatuses]);

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim() || !svcTarget.trim()) return;
    try {
      const created = await api.createService({
        name: svcName.trim(),
        type: svcType,
        target: svcTarget.trim(),
        scope: svcScope,
      });
      setSvcName('');
      setSvcTarget('');
      setSvcScope('internal');
      setShowAddForm(false);
      setSelectedId(created.id);
      notify(`Service « ${created.name} » (${created.scope === 'external' ? 'Externe' : 'Interne'}) ajouté !`);
      await loadSummaries();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur création service');
    }
  };

  const startEditService = (svc: ServiceSummary['service']) => {
    setEditingId(svc.id);
    setEditName(svc.name);
    setEditType(svc.type);
    setEditScope(svc.scope === 'external' ? 'external' : 'internal');
    setEditTarget(svc.target);
    setEditInterval(svc.interval_sec || 30);
    setEditEnabled(svc.enabled);
  };

  const handleSaveEditService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim() || !editTarget.trim()) return;
    try {
      await api.updateService(editingId, {
        name: editName.trim(),
        type: editType,
        target: editTarget.trim(),
        scope: editScope,
        interval_sec: Math.max(10, Number(editInterval) || 30),
        enabled: editEnabled,
      });
      setEditingId(null);
      notify(`Service « ${editName.trim()} » mis à jour !`);
      await loadSummaries();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur modification service');
    }
  };

  const handleToggleScope = async (id: string, currentScope?: ServiceScope) => {
    const nextScope: ServiceScope = currentScope === 'external' ? 'internal' : 'external';
    try {
      await api.updateServiceScope(id, nextScope);
      notify(`Service classé en « ${nextScope === 'external' ? 'Externe' : 'Interne'} ».`);
      await loadSummaries();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur mise à jour');
    }
  };

  const handleDeleteService = async (id: string, name: string) => {
    try {
      await api.deleteService(id);
      notify(`Service « ${name} » supprimé.`);
      if (selectedId === id) setSelectedId('');
      await loadSummaries();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur suppression');
    }
  };

  const mergedSummaries = useMemo(() => {
    return summaries.map((s) => {
      const live = liveStatuses.find((x) => x.id === s.service.id);
      return {
        ...s,
        current: live || s.current,
      };
    });
  }, [summaries, liveStatuses]);

  const selected = useMemo(
    () => mergedSummaries.find((s) => s.service.id === selectedId) || mergedSummaries[0] || null,
    [mergedSummaries, selectedId],
  );

  const kpis = useMemo(() => {
    const total = mergedSummaries.length;
    const up = mergedSummaries.filter((s) => s.current?.up).length;
    const down = mergedSummaries.filter((s) => s.current && !s.current.up).length;
    const avgUptime =
      total > 0
        ? mergedSummaries.reduce((acc, s) => acc + (s.uptime_24h || 0), 0) / total
        : 100;
    const latencies = mergedSummaries
      .map((s) => s.current?.up ? s.current.latency_ms : s.avg_latency_ms)
      .filter((v) => v > 0);
    const avgPing =
      latencies.length > 0
        ? latencies.reduce((a, b) => a + b, 0) / latencies.length
        : 0;
    return { total, up, down, avgUptime, avgPing };
  }, [mergedSummaries]);

  const chartData = useMemo(() => {
    return {
      labels: historyPoints.map((p) =>
        new Date(p.checked_at * 1000).toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      ),
      latency: historyPoints.map((p) => (p.up ? p.latency_ms : 0)),
    };
  }, [historyPoints]);

  return (
    <div className="space-y-5">
      {toast && (
        <div className="glass-card rounded-xl px-4 py-2.5 border-cyan-400/40 text-xs text-cyan-200">
          {toast}
        </div>
      )}

      {/* Global Uptime Kuma-style KPI Banner */}
      <GlassCard
        title="Services surveillés & Disponibilité"
        subtitle="Monitoring continu HTTP / TCP, historique des heartbeats et courbe de latence"
        icon={<HeartPulse className="w-4 h-4" />}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/status"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 text-xs font-medium transition-all"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Page de statut
            </a>
            <button
              onClick={() => void loadSummaries()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              Actualiser
            </button>
            {isAdmin && (
              <button
                onClick={() => setShowAddForm(!showAddForm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-950 bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 transition-all shadow-[0_0_20px_rgba(34,211,238,0.25)]"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau service
              </button>
            )}
          </div>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">En ligne</div>
            <div className="text-2xl font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
              {kpis.up} / {kpis.total}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Hors ligne</div>
            <div
              className={`text-2xl font-mono font-bold tabular-nums mt-0.5 ${
                kpis.down > 0 ? 'text-rose-400' : 'text-slate-300'
              }`}
            >
              {kpis.down}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Disponibilité (24h)</div>
            <div className="text-2xl font-mono font-bold text-cyan-300 tabular-nums mt-0.5">
              {kpis.total > 0 ? `${kpis.avgUptime.toFixed(2)}%` : '—'}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Ping moyen</div>
            <div className="text-2xl font-mono font-bold text-amber-300 tabular-nums mt-0.5">
              {kpis.avgPing > 0 ? `${kpis.avgPing.toFixed(0)} ms` : '—'}
            </div>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddService}
            className="mt-4 p-4 rounded-2xl bg-slate-950/70 border border-cyan-500/30 flex flex-wrap items-end gap-3 text-xs"
          >
            <div className="flex-1 min-w-[160px]">
              <label className="block text-[11px] text-slate-400 mb-1">Nom du service</label>
              <input
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                placeholder="ex: Nextcloud, Reverse Proxy, DNS..."
                className="glass-input rounded-xl px-3 py-2 w-full"
                required
              />
            </div>
            <div className="w-28">
              <label className="block text-[11px] text-slate-400 mb-1">Protocole</label>
              <select
                value={svcType}
                onChange={(e) => setSvcType(e.target.value as 'http' | 'tcp')}
                className="glass-input rounded-xl px-3 py-2 w-full"
              >
                <option value="http" className="bg-slate-900">HTTP(S)</option>
                <option value="tcp" className="bg-slate-900">TCP</option>
              </select>
            </div>
            <div className="w-36">
              <label className="block text-[11px] text-slate-400 mb-1">Portée</label>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-white/5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setSvcScope('internal')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium transition-all ${
                    svcScope === 'internal'
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Home className="w-3 h-3" />
                  Interne
                </button>
                <button
                  type="button"
                  onClick={() => setSvcScope('external')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium transition-all ${
                    svcScope === 'external'
                      ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  Externe
                </button>
              </div>
            </div>
            <div className="flex-1 min-w-[220px]">
              <label className="block text-[11px] text-slate-400 mb-1">Cible (URL ou IP:Port)</label>
              <input
                value={svcTarget}
                onChange={(e) => setSvcTarget(e.target.value)}
                placeholder={svcType === 'http' ? 'https://mon-service.local' : '192.168.1.1:53'}
                className="glass-input rounded-xl px-3 py-2 w-full font-mono"
                required
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30 font-medium"
            >
              Enregistrer
            </button>
          </form>
        )}
      </GlassCard>

      {/* Uptime Kuma 2-column split */}
      {loading ? (
        <GlassCard>
          <p className="text-xs text-slate-400 font-mono">Chargement des sondes...</p>
        </GlassCard>
      ) : mergedSummaries.length === 0 ? (
        <GlassCard>
          <div className="py-8 text-center space-y-2">
            <HeartPulse className="w-8 h-8 text-cyan-400/60 mx-auto" />
            <p className="text-sm text-slate-200 font-medium">Aucun service surveillé</p>
            <p className="text-xs text-slate-400">
              Cliquez sur « Nouveau service » pour commencer le monitoring HTTP ou TCP.
            </p>
          </div>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left column: Monitor list */}
          <div className="lg:col-span-4 space-y-2.5">
            {mergedSummaries.map((item) => {
              const isSelected = selected?.service.id === item.service.id;
              const isUp = item.current ? item.current.up : true;
              return (
                <button
                  key={item.service.id}
                  onClick={() => setSelectedId(item.service.id)}
                  className={`w-full text-left glass-card rounded-2xl p-3.5 transition-all space-y-2.5 ${
                    isSelected
                      ? 'border-cyan-400/60 bg-white/[0.08] shadow-[0_0_20px_rgba(34,211,238,0.12)]'
                      : 'hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border shrink-0 ${uptimeBadgeClass(
                          item.uptime_24h,
                        )}`}
                      >
                        {item.uptime_24h.toFixed(1)}%
                      </span>
                      <span className="font-semibold text-xs sm:text-sm text-white truncate">
                        {item.service.name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase border shrink-0 ${
                          item.service.scope === 'external'
                            ? 'bg-violet-500/15 text-violet-300 border-violet-400/30'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                        }`}
                      >
                        {item.service.scope === 'external' ? 'Ext' : 'Int'}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        item.current
                          ? isUp
                            ? 'text-cyan-300'
                            : 'text-rose-400 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      {item.current ? (isUp ? `${item.current.latency_ms} ms` : 'DOWN') : '...'}
                    </span>
                  </div>
                  <HeartbeatBar beats={item.heartbeats} maxBars={30} size="sm" />
                </button>
              );
            })}
          </div>

          {/* Right column: Selected monitor details */}
          {selected && (
            <div className="lg:col-span-8 space-y-5">
              <GlassCard
                title={selected.service.name}
                subtitle={`[${selected.service.type.toUpperCase()}] ${selected.service.target}`}
                icon={<Globe className="w-4 h-4" />}
                action={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleScope(selected.service.id, selected.service.scope)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium border transition-all ${
                        selected.service.scope === 'external'
                          ? 'bg-violet-500/15 text-violet-200 border-violet-400/35 hover:bg-violet-500/25'
                          : 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35 hover:bg-cyan-500/25'
                      }`}
                      title="Cliquer pour basculer entre Interne et Externe"
                    >
                      {selected.service.scope === 'external' ? (
                        <>
                          <Globe className="w-3 h-3" /> Externe
                        </>
                      ) : (
                        <>
                          <Home className="w-3 h-3" /> Interne
                        </>
                      )}
                    </button>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border ${
                        selected.current?.up
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : selected.current
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                      }`}
                    >
                      {selected.current?.up ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> UP
                        </>
                      ) : selected.current ? (
                        <>
                          <XCircle className="w-3.5 h-3.5" /> DOWN
                        </>
                      ) : (
                        'EN ATTENTE'
                      )}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          editingId === selected.service.id
                            ? setEditingId(null)
                            : startEditService(selected.service)
                        }
                        className={`p-1.5 rounded-xl border transition-all ${
                          editingId === selected.service.id
                            ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                            : 'bg-white/5 hover:bg-cyan-500/15 border-white/10 hover:border-cyan-400/40 text-slate-400 hover:text-cyan-200'
                        }`}
                        title="Modifier ce service"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        onClick={() => void handleDeleteService(selected.service.id, selected.service.name)}
                        className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-all"
                        title="Supprimer ce service"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                }
              >
                {editingId === selected.service.id && isAdmin && (
                  <form
                    onSubmit={handleSaveEditService}
                    className="mb-4 p-3.5 rounded-2xl bg-slate-950/75 border border-cyan-500/35 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-cyan-200">Modifier le service</span>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Nom</label>
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="glass-input rounded-xl px-3 py-1.5 w-full"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Protocole</label>
                        <select
                          value={editType}
                          onChange={(e) => setEditType(e.target.value as 'http' | 'tcp')}
                          className="glass-input rounded-xl px-3 py-1.5 w-full"
                        >
                          <option value="http" className="bg-slate-900">HTTP(S)</option>
                          <option value="tcp" className="bg-slate-900">TCP</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Portée</label>
                        <select
                          value={editScope}
                          onChange={(e) => setEditScope(e.target.value as ServiceScope)}
                          className="glass-input rounded-xl px-3 py-1.5 w-full"
                        >
                          <option value="internal" className="bg-slate-900">Interne</option>
                          <option value="external" className="bg-slate-900">Externe</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Intervalle (s)</label>
                        <input
                          type="number"
                          min={10}
                          value={editInterval}
                          onChange={(e) => setEditInterval(Number(e.target.value))}
                          className="glass-input rounded-xl px-3 py-1.5 w-full font-mono"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[220px]">
                        <label className="block text-[11px] text-slate-400 mb-1">Cible (URL ou IP:Port)</label>
                        <input
                          value={editTarget}
                          onChange={(e) => setEditTarget(e.target.value)}
                          className="glass-input rounded-xl px-3 py-1.5 w-full font-mono"
                          required
                        />
                      </div>
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editEnabled}
                          onChange={(e) => setEditEnabled(e.target.checked)}
                          className="accent-cyan-400"
                        />
                        <span className="text-slate-200">Actif</span>
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30 font-medium"
                      >
                        <Save className="w-3.5 h-3.5" /> Enregistrer
                      </button>
                    </div>
                  </form>
                )}

                {/* Heartbeat timeline */}
                <div className="mb-5">
                  <HeartbeatBar beats={selected.heartbeats} maxBars={50} size="lg" showFooter />
                </div>

                {/* 4 Uptime Kuma stat tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
                    <div className="text-slate-400">Ping actuel</div>
                    <div className="text-lg font-mono font-bold text-cyan-300 tabular-nums mt-0.5">
                      {selected.current
                        ? selected.current.up
                          ? `${selected.current.latency_ms} ms`
                          : 'DOWN'
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
                    <div className="text-slate-400">Ping moyen (24h)</div>
                    <div className="text-lg font-mono font-bold text-slate-100 tabular-nums mt-0.5">
                      {selected.avg_latency_ms > 0 ? `${selected.avg_latency_ms} ms` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
                    <div className="text-slate-400">Disponibilité (24h)</div>
                    <div className="text-lg font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                      {selected.uptime_24h.toFixed(2)}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
                    <div className="text-slate-400">Disponibilité (7j)</div>
                    <div className="text-lg font-mono font-bold text-emerald-300 tabular-nums mt-0.5">
                      {selected.uptime_7d.toFixed(2)}%
                    </div>
                  </div>
                </div>
              </GlassCard>

              {/* Latency Chart */}
              <GlassCard
                title="Courbe de latence (Ping)"
                subtitle={`Temps de réponse sur ${range}`}
                icon={<Activity className="w-4 h-4" />}
                action={
                  <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
                    {(['1h', '24h', '7d'] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => setRange(r)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all ${
                          range === r
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                }
              >
                {chartData.labels.length > 0 ? (
                  <div className="h-56">
                    <AreaChart
                      labels={chartData.labels}
                      series={[
                        {
                          name: 'Latence',
                          data: chartData.latency,
                          color: '#22d3ee',
                        },
                      ]}
                      unit=" ms"
                      height={220}
                    />
                  </div>
                ) : (
                  <div className="h-44 flex items-center justify-center text-xs font-mono text-slate-500">
                    Collecte de l&apos;historique en cours...
                  </div>
                )}
              </GlassCard>

              {/* Recent Incidents */}
              <GlassCard
                title="Incidents récents"
                subtitle="Dernières interruptions détectées"
                icon={<AlertTriangle className="w-4 h-4" />}
              >
                {incidents.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-300/90 py-1">
                    <CheckCircle2 className="w-4 h-4" />
                    Aucun incident enregistré pour ce service.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {incidents.map((inc, idx) => (
                      <div
                        key={inc.id || idx}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-500/25 text-rose-200 shrink-0">
                            DOWN
                          </span>
                          <span className="text-slate-200 truncate font-mono text-[11px]">
                            {inc.error || 'Service injoignable'}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 shrink-0">
                          <Clock className="w-3 h-3" />
                          {new Date(inc.checked_at * 1000).toLocaleString('fr-FR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
