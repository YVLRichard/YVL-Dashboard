import React, { useEffect, useState } from 'react';
import { Bell, Plus, Send, ShieldAlert, Trash2, Webhook } from 'lucide-react';
import { api } from '../api/client';
import { GlassCard } from '../components/GlassCard';
import { useAuth } from '../context/AuthContext';
import { useMetrics } from '../context/MetricsContext';
import type { AlertEvent, AlertRule, NotificationChannel, NotificationChannelType } from '../types';

export const AlertsPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const { nodes } = useMetrics();
  const [channels, setChannels] = useState<NotificationChannel[]>([]);
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [toast, setToast] = useState('');

  const [chName, setChName] = useState('');
  const [chType, setChType] = useState<NotificationChannelType>('gotify');
  const [chUrl, setChUrl] = useState('');
  const [chToken, setChToken] = useState('');
  const [chTopicOrChat, setChTopicOrChat] = useState('');

  const [rName, setRName] = useState('');
  const [rNode, setRNode] = useState('*');
  const [rMetric, setRMetric] = useState<'cpu' | 'ram' | 'disk' | 'temp' | 'offline'>('cpu');
  const [rThreshold, setRThreshold] = useState(85);
  const [rDuration, setRDuration] = useState(60);
  const [rChannel, setRChannel] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 4000);
  };

  const loadAll = async () => {
    const [ch, rl, ev] = await Promise.all([api.listChannels(), api.listRules(), api.listEvents()]);
    setChannels(ch.channels || []);
    setRules(rl.rules || []);
    setEvents(ev.events || []);
    if (!rChannel && ch.channels && ch.channels.length > 0) {
      setRChannel(ch.channels[0].id);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let config: Record<string, unknown> = { url: chUrl.trim() };
      if (chType === 'gotify') {
        config = { url: chUrl.trim(), token: chToken.trim(), priority: 7 };
      } else if (chType === 'ntfy') {
        config = { url: chUrl.trim() || 'https://ntfy.sh', topic: chTopicOrChat.trim(), token: chToken.trim() };
      } else if (chType === 'discord') {
        config = { webhook_url: chUrl.trim() };
      } else if (chType === 'telegram') {
        config = { bot_token: chToken.trim(), chat_id: chTopicOrChat.trim() };
      }
      await api.createChannel({ name: chName.trim(), type: chType, config });
      setChName('');
      setChUrl('');
      setChToken('');
      setChTopicOrChat('');
      showToast('Canal de notification ajouté (alertes services up↔down incluses).');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur');
    }
  };

  const handleTestChannel = async (id: string) => {
    try {
      await api.testChannel(id);
      showToast('Notification de test envoyée avec succès !');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Échec du test');
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rChannel) {
      showToast('Créez d’abord un canal de notification.');
      return;
    }
    try {
      await api.createRule({
        name: rName.trim(),
        node_id: rNode,
        metric: rMetric,
        threshold: Number(rThreshold),
        duration_sec: Number(rDuration),
        channel_id: rChannel,
      });
      setRName('');
      showToast('Règle d’alerte créée.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur');
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="glass-card rounded-xl px-4 py-2.5 border-cyan-400/40 text-xs text-cyan-200">
          {toast}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard
          title="Canaux de notification"
          subtitle="ntfy, Discord, Gotify, Telegram & Webhooks (transitions services auto)"
          icon={<Webhook className="w-4 h-4" />}
        >
          {isAdmin && (
          <form onSubmit={handleAddChannel} className="space-y-2.5 mb-4">
            <div className="grid grid-cols-2 gap-2">
              <input
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder="Nom (ex: Mon Discord / ntfy)"
                className="glass-input rounded-xl px-3 py-2 text-xs"
                required
              />
              <select
                value={chType}
                onChange={(e) => setChType(e.target.value as NotificationChannelType)}
                className="glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="ntfy" className="bg-slate-900">ntfy</option>
                <option value="discord" className="bg-slate-900">Discord</option>
                <option value="gotify" className="bg-slate-900">Gotify</option>
                <option value="telegram" className="bg-slate-900">Telegram</option>
                <option value="webhook" className="bg-slate-900">Webhook JSON</option>
              </select>
            </div>
            {chType !== 'telegram' && (
              <input
                value={chUrl}
                onChange={(e) => setChUrl(e.target.value)}
                placeholder={
                  chType === 'gotify'
                    ? 'https://gotify.example.com'
                    : chType === 'ntfy'
                      ? 'https://ntfy.sh'
                      : chType === 'discord'
                        ? 'https://discord.com/api/webhooks/...'
                        : 'https://hooks.example.com/...'
                }
                className="glass-input rounded-xl px-3 py-2 text-xs w-full"
                required
              />
            )}
            {(chType === 'ntfy' || chType === 'telegram') && (
              <input
                value={chTopicOrChat}
                onChange={(e) => setChTopicOrChat(e.target.value)}
                placeholder={chType === 'ntfy' ? 'Topic ntfy (ex: pulseglass)' : 'Chat ID Telegram (ex: -100123456)'}
                className="glass-input rounded-xl px-3 py-2 text-xs w-full font-mono"
                required
              />
            )}
            {(chType === 'gotify' || chType === 'ntfy' || chType === 'telegram') && (
              <input
                value={chToken}
                onChange={(e) => setChToken(e.target.value)}
                placeholder={
                  chType === 'gotify'
                    ? 'App Token Gotify'
                    : chType === 'telegram'
                      ? 'Bot Token Telegram (123456:ABC...)'
                      : 'Bearer Token ntfy (optionnel)'
                }
                className="glass-input rounded-xl px-3 py-2 text-xs w-full font-mono"
                required={chType !== 'ntfy'}
              />
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Ajouter le canal
            </button>
          </form>
          )}

          <div className="space-y-2">
            {channels.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
              >
                <div>
                  <div className="font-medium text-slate-100">{c.name}</div>
                  <div className="text-[10px] font-mono uppercase text-cyan-300">{c.type}</div>
                </div>
                {isAdmin && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleTestChannel(c.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 text-[11px]"
                  >
                    <Send className="w-3 h-3" /> Tester
                  </button>
                  <button
                    onClick={() => api.deleteChannel(c.id).then(loadAll)}
                    className="text-slate-400 hover:text-rose-400"
                    title="Supprimer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                )}
              </div>
            ))}
            {channels.length === 0 && (
              <p className="text-xs text-slate-400">Aucun canal configuré.</p>
            )}
          </div>
        </GlassCard>

        <GlassCard
          title="Règles d’alertes"
          subtitle="Seuils CPU, RAM, Disque, Température ou Hors-ligne"
          icon={<Bell className="w-4 h-4" />}
        >
          {isAdmin && (
          <form onSubmit={handleAddRule} className="space-y-2.5 mb-4">
            <input
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              placeholder="Nom de la règle (ex: CPU Critique)"
              className="glass-input rounded-xl px-3 py-2 text-xs w-full"
              required
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={rNode}
                onChange={(e) => setRNode(e.target.value)}
                className="glass-input rounded-xl px-2.5 py-2 text-xs"
              >
                <option value="*" className="bg-slate-900">Tous les serveurs</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id} className="bg-slate-900">
                    {n.name}
                  </option>
                ))}
              </select>
              <select
                value={rMetric}
                onChange={(e) => setRMetric(e.target.value as 'cpu' | 'ram' | 'disk' | 'temp' | 'offline')}
                className="glass-input rounded-xl px-2.5 py-2 text-xs"
              >
                <option value="cpu" className="bg-slate-900">CPU (%)</option>
                <option value="ram" className="bg-slate-900">RAM (%)</option>
                <option value="disk" className="bg-slate-900">Disque (%)</option>
                <option value="temp" className="bg-slate-900">Temp (°C)</option>
                <option value="offline" className="bg-slate-900">Hors ligne</option>
              </select>
              <input
                type="number"
                value={rThreshold}
                disabled={rMetric === 'offline'}
                onChange={(e) => setRThreshold(Number(e.target.value))}
                placeholder="Seuil"
                className="glass-input rounded-xl px-2.5 py-2 text-xs font-mono"
              />
              <input
                type="number"
                value={rDuration}
                disabled={rMetric === 'offline'}
                onChange={(e) => setRDuration(Number(e.target.value))}
                placeholder="Durée (s)"
                className="glass-input rounded-xl px-2.5 py-2 text-xs font-mono"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={rChannel}
                onChange={(e) => setRChannel(e.target.value)}
                className="glass-input rounded-xl px-3 py-2 text-xs flex-1"
                required
              >
                <option value="" className="bg-slate-900">Sélectionner un canal...</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900">
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Créer
              </button>
            </div>
          </form>
          )}

          <div className="space-y-2">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
              >
                <div>
                  <div className="font-medium text-slate-100">{r.name}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {r.metric === 'offline'
                      ? `Serveur ${r.node_id} hors ligne`
                      : `${r.metric.toUpperCase()} ≥ ${r.threshold} pendant ${r.duration_sec}s (${r.node_id})`}
                  </div>
                </div>
                {isAdmin && (
                <button
                  onClick={() => api.deleteRule(r.id).then(loadAll)}
                  className="text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                )}
              </div>
            ))}
            {rules.length === 0 && <p className="text-xs text-slate-400">Aucune règle configurée.</p>}
          </div>
        </GlassCard>
      </div>

      <GlassCard title="Journal des alertes" icon={<ShieldAlert className="w-4 h-4" />}>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase ${
                    ev.severity === 'critical'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {ev.severity}
                </span>
                <span className="text-slate-200">{ev.message}</span>
              </div>
              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                {new Date(ev.triggered_at).toLocaleString('fr-FR')}
              </span>
            </div>
          ))}
          {events.length === 0 && (
            <p className="text-xs text-slate-400">Aucune alerte déclenchée pour le moment.</p>
          )}
        </div>
      </GlassCard>
    </div>
  );
};
