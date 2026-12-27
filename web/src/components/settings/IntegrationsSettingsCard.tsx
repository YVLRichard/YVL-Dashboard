import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plug, RefreshCw, Shield, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import type { IntegrationPreset, IntegrationStatsResponse, IntegrationView } from '../../types';
import { GlassCard } from '../GlassCard';

export const IntegrationsSettingsCard: React.FC = () => {
  const { settings } = useSettings();
  const apps = settings.launcher_apps || [];

  const [presets, setPresets] = useState<IntegrationPreset[]>([]);
  const [configured, setConfigured] = useState<IntegrationView[]>([]);
  const [selectedAppId, setSelectedAppId] = useState('');
  const [presetId, setPresetId] = useState('jellyfin');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [extra, setExtra] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<IntegrationStatsResponse | null>(null);
  const [notice, setNotice] = useState('');

  const loadAll = async () => {
    try {
      const [pRes, iRes] = await Promise.all([
        api.listIntegrationPresets(),
        api.listIntegrations(),
      ]);
      setPresets(pRes.presets || []);
      setConfigured(iRes.integrations || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (!selectedAppId && apps.length > 0) {
      setSelectedAppId(apps[0].id);
      setUrl(apps[0].url || '');
    }
  }, [apps, selectedAppId]);

  const currentPreset = useMemo(
    () => presets.find((p) => p.id === presetId) || presets[0],
    [presets, presetId],
  );

  const groupedPresets = useMemo(() => {
    const groups: Record<string, IntegrationPreset[]> = {};
    for (const p of presets) {
      if (!groups[p.category]) groups[p.category] = [];
      groups[p.category].push(p);
    }
    return groups;
  }, [presets]);

  const selectApp = (appId: string) => {
    setSelectedAppId(appId);
    setTestResult(null);
    setSecret('');
    const existing = configured.find((c) => c.app_id === appId);
    if (existing) {
      setPresetId(existing.preset);
      setUrl(existing.url);
      setUsername(existing.username || '');
      setExtra(existing.extra || '');
    } else {
      const app = apps.find((a) => a.id === appId);
      setUrl(app?.url || '');
      setUsername('');
      setExtra('');
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testIntegration({
        app_id: selectedAppId,
        preset: presetId,
        url: url.trim(),
        username: username.trim(),
        secret: secret.trim(),
        extra: extra.trim(),
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        app_id: selectedAppId,
        preset: presetId,
        online: false,
        error: err instanceof Error ? err.message : 'Erreur test',
        stats: [],
        fetched_at: Math.floor(Date.now() / 1000),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppId) return;
    setSaving(true);
    try {
      await api.upsertIntegration(selectedAppId, {
        preset: presetId,
        url: url.trim(),
        username: username.trim(),
        secret: secret.trim(),
        extra: extra.trim(),
        enabled: true,
      });
      setSecret('');
      setNotice('Intégration enregistrée (clé API chiffrée en AES-256-GCM).');
      window.setTimeout(() => setNotice(''), 3500);
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur enregistrement');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (appId: string) => {
    await api.deleteIntegration(appId);
    await loadAll();
    setNotice('Intégration supprimée.');
    window.setTimeout(() => setNotice(''), 2500);
  };

  const existingForSelected = configured.find((c) => c.app_id === selectedAppId);

  return (
    <GlassCard
      title={`Intégrations API du Lanceur (${presets.length} presets)`}
      subtitle="Métriques temps réel sur vos tuiles d'applications · Clés API chiffrées au repos en AES-256-GCM"
      icon={<Plug className="w-4 h-4" />}
    >
      {notice && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="w-3.5 h-3.5 shrink-0" />
          {notice}
        </div>
      )}

      {apps.length === 0 ? (
        <p className="text-xs text-slate-400">
          Ajoutez d&apos;abord des applications dans le Lanceur ci-dessus pour y associer une intégration API.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <form onSubmit={handleSave} className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Application du lanceur</label>
                <select
                  value={selectedAppId}
                  onChange={(e) => selectApp(e.target.value)}
                  className="glass-input rounded-xl px-3 py-2 w-full"
                >
                  {apps.map((a) => (
                    <option key={a.id} value={a.id} className="bg-slate-900">
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Preset API ({presets.length} disponibles)</label>
                <select
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value)}
                  className="glass-input rounded-xl px-3 py-2 w-full"
                >
                  {Object.entries(groupedPresets).map(([cat, items]) => (
                    <optgroup key={cat} label={cat} className="bg-slate-900 text-slate-300">
                      {items.map((p) => (
                        <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                          {p.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">URL interne / API</label>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="http://192.168.1.10:8096"
                className="glass-input rounded-xl px-3 py-2 w-full font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {currentPreset?.fields.some((f) => f.key === 'username') && (
                <div>
                  <label className="block text-slate-400 mb-1">
                    {currentPreset.fields.find((f) => f.key === 'username')?.label || 'Utilisateur'}
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={currentPreset.fields.find((f) => f.key === 'username')?.placeholder}
                    className="glass-input rounded-xl px-3 py-2 w-full"
                  />
                </div>
              )}

              {currentPreset?.fields.some((f) => f.key === 'secret') && (
                <div>
                  <label className="block text-slate-400 mb-1">
                    {currentPreset.fields.find((f) => f.key === 'secret')?.label || 'Clé API / Token'}
                    {existingForSelected?.has_secret && (
                      <span className="ml-1.5 text-[10px] text-emerald-400 font-mono">
                        (chiffrée ✓)
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    placeholder={
                      existingForSelected?.has_secret
                        ? 'Laisser vide pour conserver la clé actuelle'
                        : currentPreset.fields.find((f) => f.key === 'secret')?.placeholder
                    }
                    className="glass-input rounded-xl px-3 py-2 w-full font-mono"
                  />
                </div>
              )}

              {currentPreset?.fields.some((f) => f.key === 'extra') && (
                <div>
                  <label className="block text-slate-400 mb-1">
                    {currentPreset.fields.find((f) => f.key === 'extra')?.label || 'Paramètre'}
                  </label>
                  <input
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                    placeholder={currentPreset.fields.find((f) => f.key === 'extra')?.placeholder}
                    className="glass-input rounded-xl px-3 py-2 w-full font-mono"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={testing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                Tester la connexion
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 font-medium disabled:opacity-50"
              >
                <Shield className="w-3.5 h-3.5" />
                {saving ? 'Chiffrement...' : 'Enregistrer (AES-256-GCM)'}
              </button>
            </div>

            {testResult && (
              <div
                className={`p-3 rounded-xl border text-[11px] ${
                  testResult.online
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                }`}
              >
                {testResult.online ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">Connexion OK :</span>
                    {testResult.stats.map((st, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-black/30 font-mono text-cyan-200"
                      >
                        {st.label}: {st.value}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span>Échec : {testResult.error || 'Injoignable'}</span>
                )}
              </div>
            )}
          </form>

          <div className="lg:col-span-5 space-y-2">
            <div className="text-slate-300 font-medium">
              Intégrations actives ({configured.length})
            </div>
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {configured.map((it) => {
                const app = apps.find((a) => a.id === it.app_id);
                return (
                  <div
                    key={it.app_id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => selectApp(it.app_id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="font-semibold text-white truncate">
                        {app?.name || it.app_id}
                      </div>
                      <div className="text-[10px] font-mono text-cyan-300 truncate">
                        {it.preset} · {it.has_secret ? '🔒 AES-256-GCM' : 'sans clé'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(it.app_id)}
                      className="text-slate-400 hover:text-rose-400 p-1"
                      title="Supprimer l'intégration"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              {configured.length === 0 && (
                <p className="text-slate-500 text-[11px]">Aucune intégration configurée.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
};
