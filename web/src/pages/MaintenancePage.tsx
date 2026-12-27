import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  DownloadCloud,
  KeyRound,
  Power,
  RefreshCw,
  RotateCw,
  Server,
  ShieldAlert,
  Terminal,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassCard } from '../components/GlassCard';
import { useMaintenance } from '../context/MetricsContext';
import type { MaintenanceJob, NodeMaintenanceStatus } from '../types';

export const MaintenancePage: React.FC = () => {
  const { maintenanceLogs, clearMaintenanceLogs, maintenanceTick } = useMaintenance();
  const [nodes, setNodes] = useState<NodeMaintenanceStatus[]>([]);
  const [jobs, setJobs] = useState<MaintenanceJob[]>([]);
  const [installCommand, setInstallCommand] = useState('');
  const [loading, setLoading] = useState(true);
  const [checkingAll, setCheckingAll] = useState(false);
  const [upgradingAll, setUpgradingAll] = useState(false);
  const [expandedNode, setExpandedNode] = useState<string | null>(null);
  const [configNode, setConfigNode] = useState<string | null>(null);
  const [showScript, setShowScript] = useState(false);
  const [dismissedReboot, setDismissedReboot] = useState<Record<string, boolean>>({});
  const [confirmReboot, setConfirmReboot] = useState<string | null>(null);
  const [rebootingNode, setRebootingNode] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  // SSH config form state
  const [sshHost, setSshHost] = useState('');
  const [sshPort, setSshPort] = useState(22);
  const [sshUser, setSshUser] = useState('richard');

  const logEndRef = useRef<HTMLDivElement>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 4000);
  };

  const loadOverview = async () => {
    try {
      const res = await api.maintenanceOverview();
      setNodes(res.nodes || []);
      setJobs(res.jobs || []);
      setInstallCommand(res.install_command || '');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur chargement maintenance');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [maintenanceTick]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [maintenanceLogs]);

  const summary = useMemo(() => {
    let totalPkgs = 0;
    let totalSec = 0;
    let serversWithUpdates = 0;
    let rebootCount = 0;
    let anyUpdating = false;

    for (const n of nodes) {
      totalPkgs += n.total_updates || 0;
      totalSec += n.security_updates || 0;
      if (n.configured && n.total_updates > 0) serversWithUpdates++;
      if (n.reboot_required) rebootCount++;
      if (n.updating) anyUpdating = true;
    }
    return { totalPkgs, totalSec, serversWithUpdates, rebootCount, anyUpdating };
  }, [nodes]);

  const handleCheckAll = async () => {
    setCheckingAll(true);
    try {
      await api.checkMaintenance();
      await loadOverview();
      notify('Vérification des mises à jour terminée.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur vérification');
    } finally {
      setCheckingAll(false);
    }
  };

  const handleCheckOne = async (nodeId: string) => {
    try {
      await api.checkMaintenance(nodeId);
      await loadOverview();
      notify('Vérification terminée.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur');
    }
  };

  const handleUpgradeAll = async () => {
    if (summary.serversWithUpdates === 0) return;
    setUpgradingAll(true);
    try {
      const res = await api.upgradeMaintenance(['*']);
      notify(`Mise à jour lancée sur ${res.started.length} serveur(s) !`);
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lancement mise à jour');
    } finally {
      setUpgradingAll(false);
    }
  };

  const handleUpgradeOne = async (nodeId: string, nodeName: string) => {
    try {
      await api.upgradeMaintenance([nodeId]);
      notify(`Mise à jour démarrée sur ${nodeName}...`);
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur');
    }
  };

  const handleReboot = async (nodeId: string, nodeName: string) => {
    setRebootingNode(nodeId);
    setConfirmReboot(null);
    try {
      await api.rebootMaintenanceNode(nodeId);
      notify(`Redémarrage déclenché sur ${nodeName}. Le serveur reviendra en ligne dans quelques instants.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors du redémarrage');
    } finally {
      setRebootingNode(null);
    }
  };

  const openConfig = (n: NodeMaintenanceStatus) => {
    if (configNode === n.node_id) {
      setConfigNode(null);
      return;
    }
    setConfigNode(n.node_id);
    setSshHost(n.ssh_host || '');
    setSshPort(n.ssh_port || 22);
    setSshUser(n.ssh_user || 'richard');
  };

  const handleSaveSSH = async (e: React.FormEvent, nodeId: string) => {
    e.preventDefault();
    try {
      await api.saveMaintenanceSSH(nodeId, {
        ssh_host: sshHost.trim(),
        ssh_port: Number(sshPort) || 22,
        ssh_user: sshUser.trim(),
      });
      setConfigNode(null);
      notify('Configuration SSH enregistrée. Vérification des mises à jour lancée...');
      window.setTimeout(() => void loadOverview(), 2000);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur sauvegarde SSH');
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="glass-card rounded-xl px-4 py-2.5 border-cyan-400/40 text-xs text-cyan-200">
          {toast}
        </div>
      )}

      {/* Global Action & Fleet KPI Banner */}
      <GlassCard
        title="Centre de Maintenance & Mises à jour OS"
        subtitle="Clé SSH ED25519 chiffrée AES-256-GCM + script verrouillé sans mot de passe"
        icon={<Wrench className="w-4 h-4" />}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowScript(!showScript)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 transition-all"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-300" />
              Script d&apos;installation hôte
            </button>
            <button
              onClick={() => void handleCheckAll()}
              disabled={checkingAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${checkingAll ? 'animate-spin' : ''}`} />
              Vérifier tout
            </button>
            <button
              onClick={() => void handleUpgradeAll()}
              disabled={upgradingAll || summary.serversWithUpdates === 0}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold text-slate-950 bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 transition-all shadow-[0_0_20px_rgba(34,211,238,0.3)] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <DownloadCloud className="w-4 h-4" />
              {summary.serversWithUpdates > 0
                ? `Tout mettre à jour (${summary.serversWithUpdates} srv · ${summary.totalPkgs} paquets)`
                : 'Tous les serveurs sont à jour'}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Paquets en attente</div>
            <div className="text-2xl font-mono font-bold text-cyan-300 tabular-nums mt-0.5">
              {summary.totalPkgs}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Mises à jour sécurité</div>
            <div
              className={`text-2xl font-mono font-bold tabular-nums mt-0.5 ${
                summary.totalSec > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {summary.totalSec}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Serveurs à mettre à jour</div>
            <div className="text-2xl font-mono font-bold text-amber-300 tabular-nums mt-0.5">
              {summary.serversWithUpdates} / {nodes.length}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
            <div className="text-slate-400">Redémarrage requis</div>
            <div
              className={`text-2xl font-mono font-bold tabular-nums mt-0.5 ${
                summary.rebootCount > 0 ? 'text-amber-400' : 'text-slate-300'
              }`}
            >
              {summary.rebootCount}
            </div>
          </div>
        </div>

        {/* Collapsible 1-command host installer */}
        {showScript && (
          <div className="mt-4 p-4 rounded-2xl bg-slate-950/70 border border-cyan-500/30 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-cyan-200">
                  Installation sécurisée sur chaque serveur (local et agents)
                </div>
                <p className="text-[11px] text-slate-400">
                  Exécutez ce bloc une seule fois sur chaque machine Linux : il crée{' '}
                  <code className="text-cyan-300">/usr/local/bin/pulseglass-updater</code>, la règle{' '}
                  <code className="text-cyan-300">sudoers</code> restreinte et verrouille la clé SSH
                  dans <code className="text-cyan-300">~/.ssh/authorized_keys</code> (sans accès shell).
                </p>
              </div>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(installCommand);
                  notify('Script d’installation copié dans le presse-papiers !');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30"
              >
                <Copy className="w-3.5 h-3.5" /> Copier le script
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-black/50 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-56">
              {installCommand}
            </pre>
          </div>
        )}
      </GlassCard>

      {/* Per-Server Maintenance Cards */}
      {loading ? (
        <GlassCard>
          <p className="text-xs text-slate-400 font-mono">Chargement de l&apos;état de la flotte...</p>
        </GlassCard>
      ) : (
        <div className="space-y-3.5">
          {nodes.map((n) => {
            const isExpanded = expandedNode === n.node_id;
            const isConfiguring = configNode === n.node_id;
            return (
              <div key={n.node_id} className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-cyan-400 shrink-0">
                      <Server className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-sm text-white">{n.node_name}</h3>
                        {!n.configured ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-500/20 text-slate-300 border border-slate-500/30">
                            SSH non configuré
                          </span>
                        ) : n.updating ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 animate-pulse">
                            <RotateCw className="w-3 h-3 animate-spin" /> Mise à jour en cours...
                          </span>
                        ) : n.total_updates > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-200 border border-amber-500/30">
                            {n.total_updates} mise(s) à jour
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" /> À jour
                          </span>
                        )}

                        {n.security_updates > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/30">
                            <ShieldAlert className="w-3 h-3" /> {n.security_updates} sécurité
                          </span>
                        )}
                        {n.reboot_required && (
                          <button
                            onClick={() =>
                              setDismissedReboot((prev) => ({ ...prev, [n.node_id]: false }))
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-colors"
                            title="Cliquez pour afficher l'option de redémarrage"
                          >
                            <AlertTriangle className="w-3 h-3" /> Redémarrage requis
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {n.os || 'Linux'} · {n.configured ? `${n.ssh_user}@${n.ssh_host}:${n.ssh_port}` : n.ssh_host || '—'}
                        {n.last_checked && ` · Vérifié : ${new Date(n.last_checked).toLocaleString('fr-FR')}`}
                      </p>
                    </div>
                  </div>

                  {/* Per-node actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => openConfig(n)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300"
                    >
                      {n.configured ? 'SSH' : 'Configurer SSH'}
                    </button>
                    {n.configured && (
                      <button
                        onClick={() => void handleCheckOne(n.node_id)}
                        className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300"
                        title="Vérifier ce serveur"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {n.configured && n.total_updates > 0 && (
                      <>
                        <button
                          onClick={() => setExpandedNode(isExpanded ? null : n.node_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200"
                        >
                          Paquets {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => void handleUpgradeOne(n.node_id, n.node_name)}
                          disabled={n.updating}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 text-xs font-medium disabled:opacity-50"
                        >
                          <DownloadCloud className="w-3.5 h-3.5" /> Mettre à jour
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {n.last_error && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-mono text-rose-200">
                    {n.last_error}
                  </div>
                )}

                {/* Kernel / System Reboot Prompt */}
                {n.reboot_required && !dismissedReboot[n.node_id] && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Power className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-amber-200">
                          Redémarrage nécessaire pour appliquer les mises à jour (noyau / système)
                        </div>
                        <p className="text-[11px] text-amber-200/80 mt-0.5">
                          {n.reboot_reason ||
                            'Un nouveau noyau ou paquet système a été installé et nécessite un redémarrage.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() =>
                          setDismissedReboot((prev) => ({ ...prev, [n.node_id]: true }))
                        }
                        className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300"
                      >
                        Plus tard
                      </button>
                      {confirmReboot === n.node_id ? (
                        <button
                          onClick={() => void handleReboot(n.node_id, n.node_name)}
                          disabled={rebootingNode === n.node_id}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500 text-white font-semibold hover:bg-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.4)] disabled:opacity-50"
                        >
                          <Power className="w-3.5 h-3.5" />
                          {rebootingNode === n.node_id ? 'Redémarrage...' : 'Confirmer le redémarrage'}
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmReboot(n.node_id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/25 text-amber-200 border border-amber-400/50 hover:bg-amber-500/35 font-medium"
                        >
                          <Power className="w-3.5 h-3.5" /> Redémarrer maintenant
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* SSH Configuration inline panel */}
                {isConfiguring && (
                  <form
                    onSubmit={(e) => void handleSaveSSH(e, n.node_id)}
                    className="p-3.5 rounded-xl bg-slate-950/60 border border-white/10 flex flex-wrap items-end gap-2.5 text-xs"
                  >
                    <div className="flex-1 min-w-[140px]">
                      <label className="block text-[11px] text-slate-400 mb-1">IP / Hôte SSH</label>
                      <input
                        value={sshHost}
                        onChange={(e) => setSshHost(e.target.value)}
                        placeholder="192.168.3.82"
                        className="glass-input rounded-xl px-3 py-1.5 w-full font-mono"
                        required
                      />
                    </div>
                    <div className="w-24">
                      <label className="block text-[11px] text-slate-400 mb-1">Port</label>
                      <input
                        type="number"
                        value={sshPort}
                        onChange={(e) => setSshPort(Number(e.target.value))}
                        className="glass-input rounded-xl px-3 py-1.5 w-full font-mono"
                      />
                    </div>
                    <div className="flex-1 min-w-[120px]">
                      <label className="block text-[11px] text-slate-400 mb-1">Utilisateur SSH</label>
                      <input
                        value={sshUser}
                        onChange={(e) => setSshUser(e.target.value)}
                        placeholder="richard"
                        className="glass-input rounded-xl px-3 py-1.5 w-full font-mono"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30 font-medium"
                    >
                      Enregistrer &amp; Tester
                    </button>
                  </form>
                )}

                {/* Expandable Packages Table */}
                {isExpanded && n.packages && n.packages.length > 0 && (
                  <div className="pt-2 border-t border-white/10 overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-400 border-b border-white/10 text-left">
                          <th className="pb-2 pr-3">Paquet</th>
                          <th className="pb-2 pr-3">Actuelle</th>
                          <th className="pb-2 pr-3">Nouvelle version</th>
                          <th className="pb-2 text-right">Type</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono">
                        {n.packages.map((p) => (
                          <tr key={p.name} className="hover:bg-white/[0.03]">
                            <td className="py-1.5 pr-3 text-slate-100 font-sans font-medium">{p.name}</td>
                            <td className="py-1.5 pr-3 text-slate-400">{p.current_version || '—'}</td>
                            <td className="py-1.5 pr-3 text-cyan-300">{p.new_version}</td>
                            <td className="py-1.5 text-right">
                              {p.security ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                                  SÉCURITÉ
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500">standard</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Live Upgrade Console + Recent Jobs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard
          title="Console de mise à jour (Temps réel)"
          icon={<Terminal className="w-4 h-4" />}
          action={
            maintenanceLogs.length > 0 && (
              <button
                onClick={clearMaintenanceLogs}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                Effacer
              </button>
            )
          }
        >
          <div className="rounded-xl bg-slate-950/80 border border-white/10 p-3 h-64 overflow-y-auto font-mono text-[11px] space-y-1">
            {maintenanceLogs.length === 0 ? (
              <div className="text-slate-500">
                Les logs `apt` / `dnf` s&apos;afficheront ici en direct dès qu&apos;une mise à jour sera lancée.
              </div>
            ) : (
              maintenanceLogs.map((l, i) => (
                <div key={i} className="leading-relaxed">
                  <span className="text-slate-500">[{l.ts}]</span>{' '}
                  <span className="text-cyan-400">[{l.nodeName}]</span>{' '}
                  <span className="text-slate-200">{l.line}</span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </GlassCard>

        <GlassCard title="Historique des opérations" icon={<Wrench className="w-4 h-4" />}>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase ${
                      j.status === 'success'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : j.status === 'running'
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {j.status}
                  </span>
                  <span className="font-medium text-slate-100 truncate">{j.node_name}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {new Date(j.started_at).toLocaleString('fr-FR')}
                </span>
              </div>
            ))}
            {jobs.length === 0 && (
              <p className="text-xs text-slate-400">Aucune opération de maintenance effectuée.</p>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
};
