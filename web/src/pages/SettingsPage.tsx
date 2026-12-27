import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  Key,
  LayoutGrid,
  Lock,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  LAUNCHER_COLOR_PRESETS,
  LAUNCHER_ICON_PRESETS,
  LauncherIcon,
} from '../components/AppLauncherTile';
import { BACKGROUND_ANIMATION_OPTIONS } from '../components/BackgroundAnimation';
import { GlassCard } from '../components/GlassCard';
import { AutoBackupSettingsCard } from '../components/settings/AutoBackupSettingsCard';
import { IntegrationsSettingsCard } from '../components/settings/IntegrationsSettingsCard';
import { useAuth } from '../context/AuthContext';
import { useMetrics } from '../context/MetricsContext';
import { useSettings } from '../context/SettingsContext';
import type {
  AccentColorId,
  BackgroundAnimationId,
  BackupRestoreSummary,
  EncryptedBackupEnvelope,
  EnrollmentToken,
  LauncherApp,
  ThemeId,
} from '../types';
import { ACCENT_PALETTE } from '../utils/format';

const WIDGET_LABELS: { id: string; label: string }[] = [
  { id: 'app_launcher', label: "Lanceur d'Applications (Vue Flotte)" },
  { id: 'clock', label: 'Horloge & Date (responsive 1×1)' },
  { id: 'weather', label: 'Météo (responsive 1×1)' },
  { id: 'cpu_ram', label: 'Graphique CPU & Mémoire' },
  { id: 'network', label: 'Graphique Réseau & Ping' },
  { id: 'storage', label: 'Disques & Stockage' },
  { id: 'docker', label: 'Résumé Docker' },
  { id: 'services', label: 'Services (Sondes HTTP / TCP)' },
  { id: 'ups', label: 'Onduleurs (UPS)' },
  { id: 'maintenance', label: 'Mises à jour Système (Maintenance)' },
];

export const SettingsPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const { settings, updateSettings, saveSettingsNow, reloadSettings } = useSettings();
  const { nodes, services, refreshNodes } = useMetrics();

  const [tokens, setTokens] = useState<EnrollmentToken[]>([]);
  const [newAgentName, setNewAgentName] = useState('');
  const [createdToken, setCreatedToken] = useState<EnrollmentToken | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [bgAnimOpen, setBgAnimOpen] = useState(false);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingNodeName, setEditingNodeName] = useState('');

  // App Launcher (Homarr-style) form state
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [appName, setAppName] = useState('');
  const [appUrl, setAppUrl] = useState('');
  const [appIcon, setAppIcon] = useState('lucide:globe');
  const [appIconColor, setAppIconColor] = useState('');
  const [appBorderColor, setAppBorderColor] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [appServiceId, setAppServiceId] = useState('');
  const [appNewTab, setAppNewTab] = useState(true);
  const [appSaving, setAppSaving] = useState(false);

  // Backup export / import state
  const [exportPass, setExportPass] = useState('');
  const [exportPassConfirm, setExportPassConfirm] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const [importFileName, setImportFileName] = useState('');
  const [importEnvelope, setImportEnvelope] = useState<EncryptedBackupEnvelope | null>(null);
  const [importPass, setImportPass] = useState('');
  const [importConfirmed, setImportConfirmed] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [restoreSummary, setRestoreSummary] = useState<BackupRestoreSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 3500);
  };

  const loadTokens = () => {
    api
      .listTokens()
      .then((r) => setTokens(r.tokens || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (isAdmin) {
      loadTokens();
    }
  }, [isAdmin]);

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { url } = await api.uploadBackground(file);
      await saveSettingsNow({ background_mode: 'image', background_url: url });
      notify('Image de fond mise à jour !');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur upload');
    }
  };

  const toggleWidget = (id: string) => {
    const hidden = new Set(settings.hidden_widgets || []);
    if (hidden.has(id)) hidden.delete(id);
    else hidden.add(id);
    void saveSettingsNow({ hidden_widgets: Array.from(hidden) }).catch(() =>
      notify("Erreur lors de l'enregistrement des widgets."),
    );
  };

  const resetLauncherForm = () => {
    setEditingAppId(null);
    setAppName('');
    setAppUrl('');
    setAppIcon('lucide:globe');
    setAppIconColor('');
    setAppBorderColor('');
    setAppDescription('');
    setAppServiceId('');
    setAppNewTab(true);
  };

  const handleEditLauncherApp = (app: LauncherApp) => {
    setEditingAppId(app.id);
    setAppName(app.name);
    setAppUrl(app.url);
    setAppIcon(app.icon || 'lucide:globe');
    setAppIconColor(app.icon_color || '');
    setAppBorderColor(app.border_color || '');
    setAppDescription(app.description || '');
    setAppServiceId(app.service_id || '');
    setAppNewTab(app.open_in_new_tab !== false);
  };

  const handleSaveLauncherApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = appName.trim();
    const url = appUrl.trim();
    if (!name || !url) return;

    const current = settings.launcher_apps || [];
    const newItem: LauncherApp = {
      id: editingAppId || `app-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      url,
      icon: appIcon.trim() || 'lucide:globe',
      icon_color: appIconColor.trim() || undefined,
      border_color: appBorderColor.trim() || undefined,
      category: '',
      description: appDescription.trim(),
      service_id: appServiceId.trim(),
      open_in_new_tab: appNewTab,
    };

    const nextApps = editingAppId
      ? current.map((a) => (a.id === editingAppId ? newItem : a))
      : [...current, newItem];

    setAppSaving(true);
    try {
      await saveSettingsNow({ launcher_apps: nextApps });
      notify(editingAppId ? `Application « ${name} » mise à jour !` : `Application « ${name} » ajoutée !`);
      resetLauncherForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erreur lors de l'enregistrement");
    } finally {
      setAppSaving(false);
    }
  };

  const handleDeleteLauncherApp = async (id: string, name: string) => {
    const nextApps = (settings.launcher_apps || []).filter((a) => a.id !== id);
    try {
      await saveSettingsNow({ launcher_apps: nextApps });
      if (editingAppId === id) resetLauncherForm();
      notify(`Application « ${name} » supprimée.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors de la suppression');
    }
  };

  const handleMoveLauncherApp = async (index: number, delta: -1 | 1) => {
    const list = [...(settings.launcher_apps || [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    try {
      await saveSettingsNow({ launcher_apps: list });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur réorganisation');
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentName.trim()) return;
    try {
      const tok = await api.createToken(newAgentName.trim(), 120);
      setCreatedToken(tok);
      setNewAgentName('');
      loadTokens();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur');
    }
  };

  const handleRenameNode = async (id: string) => {
    const trimmed = editingNodeName.trim();
    if (!trimmed) return;
    try {
      await api.renameNode(id, trimmed);
      setEditingNodeId(null);
      setEditingNodeName('');
      await refreshNodes();
      notify(`Serveur renommé en « ${trimmed} » !`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur lors du renommage');
    }
  };

  const handleExportBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError('');
    if (exportPass.length < 8) {
      setExportError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (exportPass !== exportPassConfirm) {
      setExportError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setExporting(true);
    try {
      const envelope = await api.exportBackup(exportPass);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pulseglass-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportPass('');
      setExportPassConfirm('');
      notify('Sauvegarde chiffrée exportée avec succès !');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Erreur lors de l'export");
    } finally {
      setExporting(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setImportError('');
    setRestoreSummary(null);
    if (!file) {
      setImportFileName('');
      setImportEnvelope(null);
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<EncryptedBackupEnvelope>;
      if (parsed.format !== 'pulseglass-backup' || !parsed.ciphertext || !parsed.nonce || !parsed.kdf) {
        setImportError('Ce fichier ne correspond pas à une sauvegarde PulseGlass chiffrée valide.');
        setImportFileName('');
        setImportEnvelope(null);
        return;
      }
      setImportFileName(file.name);
      setImportEnvelope(parsed as EncryptedBackupEnvelope);
    } catch {
      setImportError('Impossible de lire ce fichier JSON.');
      setImportFileName('');
      setImportEnvelope(null);
    }
  };

  const handleImportBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');
    setRestoreSummary(null);
    if (!importEnvelope) {
      setImportError('Veuillez sélectionner un fichier de sauvegarde chiffré (.json).');
      return;
    }
    if (!importPass) {
      setImportError('Veuillez saisir le mot de passe de déchiffrement.');
      return;
    }
    if (!importConfirmed) {
      setImportError('Veuillez confirmer le remplacement de la configuration actuelle.');
      return;
    }
    setImporting(true);
    try {
      const res = await api.importBackup(importPass, importEnvelope);
      setRestoreSummary(res.summary);
      setImportPass('');
      setImportConfirmed(false);
      setImportFileName('');
      setImportEnvelope(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([reloadSettings(), refreshNodes()]);
      notify('Configuration globale restaurée avec succès !');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Erreur lors de la restauration');
    } finally {
      setImporting(false);
    }
  };

  const hubOrigin = window.location.origin;

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="glass-card rounded-xl px-4 py-2.5 border-cyan-400/40 text-xs text-cyan-200">
          {statusMsg}
        </div>
      )}

      <GlassCard
        title="Apparence & Glassmorphism"
        subtitle="Personnalisez le thème, la transparence, le flou et la palette d'accents"
        icon={<Palette className="w-4 h-4" />}
      >
        {!isAdmin && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs text-amber-100">
            Vous êtes connecté avec le rôle <strong>Viewer (lecture seule)</strong>. Les modifications de configuration sont réservées aux administrateurs.
          </div>
        )}
        {/* Visual Theme Selector */}
        <div className="mb-5">
          <label className="block text-xs text-slate-300 mb-2 font-medium">Thème d&apos;interface</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {(
              [
                {
                  id: 'aurora' as ThemeId,
                  name: 'Par défaut (Aurora)',
                  desc: 'Aurores néon vibrantes & verre profond',
                  previewBg: 'linear-gradient(135deg, #050816 0%, #0e2439 50%, #2a1036 100%)',
                  dots: ['#22d3ee', '#10b981', '#ec4899'],
                },
                {
                  id: 'oled' as ThemeId,
                  name: 'OLED Noir pur',
                  desc: 'Fond #000000 absolu & contrastes nets',
                  previewBg: 'linear-gradient(180deg, #000000 0%, #050507 100%)',
                  dots: ['#22d3ee', '#ffffff', '#64748b'],
                },
                {
                  id: 'catppuccin-mocha' as ThemeId,
                  name: 'Catppuccin Mocha',
                  desc: 'Pastels chaleureux sur fond lavande sombre',
                  previewBg: 'linear-gradient(135deg, #11111b 0%, #1e1e2e 100%)',
                  dots: ['#cba6f7', '#89b4fa', '#a6e3a1'],
                },
                {
                  id: 'nord' as ThemeId,
                  name: 'Nord',
                  desc: 'Bleus arctiques doux & lisibilité polaire',
                  previewBg: 'linear-gradient(135deg, #242933 0%, #2e3440 100%)',
                  dots: ['#88c0d0', '#81a1c1', '#a3be8c'],
                },
                {
                  id: 'tokyo-night' as ThemeId,
                  name: 'Tokyo Night',
                  desc: 'Bleu nuit profond & néons urbains',
                  previewBg: 'linear-gradient(135deg, #16161e 0%, #1a1b26 100%)',
                  dots: ['#7aa2f7', '#bb9af7', '#7dcfff'],
                },
                {
                  id: 'dracula' as ThemeId,
                  name: 'Dracula',
                  desc: 'Anthracite violet, rose & vert acide',
                  previewBg: 'linear-gradient(135deg, #1e1f29 0%, #282a36 100%)',
                  dots: ['#bd93f9', '#ff79c6', '#50fa7b'],
                },
                {
                  id: 'obsidian' as ThemeId,
                  name: 'Obsidian Glass',
                  desc: 'Verre fumé carbone & micro-grille',
                  previewBg: 'linear-gradient(180deg, #161822 0%, #07080b 100%)',
                  dots: ['#93c5fd', '#6ee7b7', '#c4b5fd'],
                },
              ]
            ).map((t) => {
              const active = (settings.theme || 'aurora') === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void saveSettingsNow({ theme: t.id })}
                  className={`group text-left rounded-2xl p-3 border transition-all flex items-center gap-3.5 ${
                    active
                      ? 'border-white/40 bg-white/[0.08] shadow-[0_0_24px_var(--accent-glow)]'
                      : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/20'
                  }`}
                >
                  <div
                    className="w-16 h-12 rounded-xl border border-white/15 shrink-0 p-1.5 flex flex-col justify-between overflow-hidden"
                    style={{ background: t.previewBg }}
                  >
                    <div className="flex items-center gap-1">
                      {t.dots.map((hex) => (
                        <span
                          key={hex}
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="h-2.5 rounded bg-white/10 border border-white/10" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{t.name}</span>
                      {active && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/15 text-white border border-white/20">
                          Actif
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{t.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <div className="space-y-3">
            <div>
              <label className="block text-slate-300 mb-1">Titre du dashboard</label>
              <input
                value={settings.title}
                onChange={(e) => void updateSettings({ title: e.target.value })}
                className="glass-input rounded-xl px-3 py-2 w-full"
              />
            </div>

            <div>
              <label className="block text-slate-300 mb-1">URL du logo (optionnel)</label>
              <input
                value={settings.logo_url}
                onChange={(e) => void updateSettings({ logo_url: e.target.value })}
                placeholder="https://..."
                className="glass-input rounded-xl px-3 py-2 w-full"
              />
            </div>

            <div>
              <label className="block text-slate-300 mb-1.5">Arrière-plan</label>
              <div className="flex gap-2 mb-2">
                {(['gradient', 'image', 'solid'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => void saveSettingsNow({ background_mode: m })}
                    className={`px-3 py-1.5 rounded-xl border capitalize ${
                      settings.background_mode === m
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    {m === 'gradient' ? 'Dégradé animé' : m === 'image' ? 'Image custom' : 'Sombre uni'}
                  </button>
                ))}
              </div>
              {settings.background_mode === 'image' && (
                <div className="flex gap-2">
                  <input
                    value={settings.background_url}
                    onChange={(e) => void updateSettings({ background_url: e.target.value })}
                    placeholder="URL d'image ou upload..."
                    className="glass-input rounded-xl px-3 py-2 flex-1"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Upload
                    <input type="file" accept="image/*" className="hidden" onChange={handleUploadBg} />
                  </label>
                </div>
              )}
            </div>

            <div>
              <label className="block text-slate-300 mb-1.5">Animation de fond</label>
              <button
                type="button"
                onClick={() => setBgAnimOpen((v) => !v)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-all ${
                  bgAnimOpen || (settings.background_animation && settings.background_animation !== 'none')
                    ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-100'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>
                    Animation de fond :{' '}
                    <strong className="text-white">
                      {BACKGROUND_ANIMATION_OPTIONS.find(
                        (o) => o.id === (settings.background_animation || 'none'),
                      )?.label || 'Aucune'}
                    </strong>
                  </span>
                </span>
                <span className="text-[10px] font-mono text-cyan-300 shrink-0">
                  {bgAnimOpen ? 'Masquer' : 'Choisir'}
                </span>
              </button>

              {bgAnimOpen && (
                <div className="mt-2 p-2.5 rounded-xl bg-slate-950/65 border border-white/10 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {BACKGROUND_ANIMATION_OPTIONS.map((opt) => {
                    const active = (settings.background_animation || 'none') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void saveSettingsNow({
                            background_animation: opt.id as BackgroundAnimationId,
                          })
                        }
                        title={opt.description}
                        className={`text-left px-2.5 py-2 rounded-lg border transition-all ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-400/55 text-white shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-medium truncate">{opt.label}</span>
                          {active && <Check className="w-3 h-3 text-cyan-300 shrink-0" />}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {opt.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {(settings.background_animation || 'none') !== 'none' && (
                <div className="mt-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Opacité de l&apos;animation</span>
                      <span className="font-mono text-cyan-300">
                        {Math.round((settings.background_animation_opacity ?? 0.75) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round((settings.background_animation_opacity ?? 0.75) * 100)}
                      onChange={(e) =>
                        void updateSettings({
                          background_animation_opacity: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-slate-300">Couleur de l&apos;animation</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {settings.background_animation_color
                          ? settings.background_animation_color.toUpperCase()
                          : 'Auto (thème)'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void saveSettingsNow({ background_animation_color: '' })}
                        className={`px-2 py-1 rounded-lg border text-[11px] transition-all ${
                          !settings.background_animation_color
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        Auto
                      </button>
                      {[
                        { hex: '#22d3ee', label: 'Cyan' },
                        { hex: '#10b981', label: 'Émeraude' },
                        { hex: '#60a5fa', label: 'Bleu' },
                        { hex: '#a78bfa', label: 'Violet' },
                        { hex: '#ec4899', label: 'Rose' },
                        { hex: '#f59e0b', label: 'Ambre' },
                        { hex: '#ef4444', label: 'Rouge' },
                        { hex: '#f8fafc', label: 'Blanc' },
                      ].map((c) => {
                        const active =
                          (settings.background_animation_color || '').toLowerCase() === c.hex;
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.label}
                            onClick={() =>
                              void saveSettingsNow({ background_animation_color: c.hex })
                            }
                            className={`w-6 h-6 rounded-lg border transition-transform ${
                              active
                                ? 'border-white scale-110 ring-2 ring-cyan-400/60'
                                : 'border-white/20 hover:scale-105'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        );
                      })}
                      <label
                        title="Couleur personnalisée"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-slate-300 cursor-pointer"
                      >
                        <input
                          type="color"
                          value={settings.background_animation_color || '#22d3ee'}
                          onChange={(e) =>
                            void updateSettings({
                              background_animation_color: e.target.value.toLowerCase(),
                            })
                          }
                          className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                        />
                        <span>Libre</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Vitesse (défilement / descente)</span>
                      <span className="font-mono text-cyan-300">
                        {(settings.background_animation_speed ?? 1).toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={3}
                      step={0.1}
                      value={settings.background_animation_speed ?? 1}
                      onChange={(e) =>
                        void updateSettings({
                          background_animation_speed: Number(e.target.value),
                        })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Densité / Intensité</span>
                      <span className="font-mono text-cyan-300">
                        {Math.round((settings.background_animation_density ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={200}
                      step={10}
                      value={Math.round((settings.background_animation_density ?? 1) * 100)}
                      onChange={(e) =>
                        void updateSettings({
                          background_animation_density: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>

                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        void saveSettingsNow({
                          background_animation_opacity: 0.75,
                          background_animation_color: '',
                          background_animation_speed: 1,
                          background_animation_density: 1,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-all"
                    >
                      <RotateCcw className="w-3 h-3" /> Réinitialiser l&apos;animation
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Flou des cartes (backdrop-blur)</span>
                <span className="font-mono text-cyan-300">{settings.card_blur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                value={settings.card_blur}
                onChange={(e) => void updateSettings({ card_blur: Number(e.target.value) })}
                className="w-full accent-cyan-400"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Opacité du fond des cartes (0 % – 100 %)</span>
                <span className="font-mono text-cyan-300">{Math.round(settings.card_opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.card_opacity * 100)}
                onChange={(e) => void updateSettings({ card_opacity: Number(e.target.value) / 100 })}
                className="w-full accent-cyan-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 mb-2">Couleur d&apos;accentuation</label>
              <div className="flex flex-wrap gap-2">
                {Object.entries(ACCENT_PALETTE).map(([key, val]) => (
                  <button
                    key={key}
                    onClick={() =>
                      void saveSettingsNow({
                        accent_color: key as AccentColorId,
                      })
                    }
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                      settings.accent_color === key
                        ? 'border-white/50 bg-white/10 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: val.hex }} />
                    {val.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard title="Préférences & Unités" icon={<Sliders className="w-4 h-4" />}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Température</label>
              <select
                value={settings.temp_unit}
                onChange={(e) => void saveSettingsNow({ temp_unit: e.target.value as 'C' | 'F' })}
                className="glass-input rounded-xl px-3 py-2 w-full"
              >
                <option value="C" className="bg-slate-900">Celsius (°C)</option>
                <option value="F" className="bg-slate-900">Fahrenheit (°F)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Débit réseau</label>
              <select
                value={settings.net_unit}
                onChange={(e) => void saveSettingsNow({ net_unit: e.target.value as 'bps' | 'Bps' })}
                className="glass-input rounded-xl px-3 py-2 w-full"
              >
                <option value="bps" className="bg-slate-900">bits/s (Mbps)</option>
                <option value="Bps" className="bg-slate-900">octets/s (Mo/s)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Rafraîchissement</label>
              <select
                value={settings.refresh_sec}
                onChange={(e) =>
                  void saveSettingsNow({ refresh_sec: Number(e.target.value) as 0.5 | 1 | 2 | 5 })
                }
                className="glass-input rounded-xl px-3 py-2 w-full"
              >
                <option value={0.5} className="bg-slate-900">0,5 seconde (Ultra fluide)</option>
                <option value={1} className="bg-slate-900">1 seconde (Fluide)</option>
                <option value={2} className="bg-slate-900">2 secondes</option>
                <option value={5} className="bg-slate-900">5 secondes</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Rétention SQLite (jours)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.retention_days}
                onChange={(e) => void updateSettings({ retention_days: Number(e.target.value) })}
                className="glass-input rounded-xl px-3 py-2 w-full font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-slate-400 mb-1">Ville pour le widget Météo</label>
              <input
                value={settings.weather_city || 'Paris'}
                onChange={(e) => void updateSettings({ weather_city: e.target.value })}
                placeholder="ex: Paris, Lyon, Montréal..."
                className="glass-input rounded-xl px-3 py-2 w-full"
              />
            </div>
          </div>
        </GlassCard>

        <GlassCard
          title="Widgets de la Vue Globale"
          subtitle="S'applique à la Vue Flotte (Tous) et au Focus Serveur"
          icon={<Eye className="w-4 h-4" />}
          action={
            <button
              onClick={() =>
                void saveSettingsNow({ layout: {}, hidden_widgets: [] }).then(() =>
                  notify('Grilles et widgets réinitialisés !'),
                )
              }
              className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
            >
              <RotateCcw className="w-3 h-3" /> Réinitialiser
            </button>
          }
        >
          <div className="space-y-2">
            {WIDGET_LABELS.map((w) => {
              const hidden = (settings.hidden_widgets || []).includes(w.id);
              return (
                <button
                  key={w.id}
                  onClick={() => toggleWidget(w.id)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.06] text-xs"
                >
                  <span className={hidden ? 'text-slate-500 line-through' : 'text-slate-200'}>
                    {w.label}
                  </span>
                  {hidden ? (
                    <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                  )}
                </button>
              );
            })}
          </div>
        </GlassCard>
      </div>

      <GlassCard
        title="Lanceur d'Applications (style Homarr)"
        subtitle="Gérez les raccourcis affichés sur la Vue Flotte (Tous) — vous pouvez ensuite placer et redimensionner librement chaque tuile"
        icon={<LayoutGrid className="w-4 h-4" />}
      >
        <form
          onSubmit={(e) => void handleSaveLauncherApp(e)}
          className="p-4 rounded-2xl bg-white/[0.025] border border-white/10 space-y-3 text-xs mb-5"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">
              {editingAppId ? "Modifier l'application" : 'Ajouter un raccourci'}
            </span>
            {editingAppId && (
              <button
                type="button"
                onClick={resetLauncherForm}
                className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Annuler l&apos;édition
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Nom *</label>
              <input
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="ex: Portainer, Jellyfin, Proxmox..."
                className="glass-input rounded-xl px-3 py-2 w-full"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">URL *</label>
              <input
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                placeholder="https://portainer.local ou http://192.168.1.10:9000"
                className="glass-input rounded-xl px-3 py-2 w-full font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Description (optionnel)</label>
              <input
                value={appDescription}
                onChange={(e) => setAppDescription(e.target.value)}
                placeholder="ex: Gestion des conteneurs"
                className="glass-input rounded-xl px-3 py-2 w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Icône (URL d&apos;image ou icône intégrée)
              </label>
              <div className="flex items-center gap-2">
                <div
                  className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-cyan-300 shrink-0"
                  style={
                    appIconColor
                      ? {
                          color: appIconColor,
                          backgroundColor: `${appIconColor}1a`,
                          borderColor: `${appIconColor}55`,
                        }
                      : undefined
                  }
                >
                  <LauncherIcon icon={appIcon} name={appName || 'App'} className="w-5 h-5" />
                </div>
                <input
                  value={appIcon}
                  onChange={(e) => setAppIcon(e.target.value)}
                  placeholder="https://... ou lucide:server"
                  className="glass-input rounded-xl px-3 py-2 w-full font-mono text-[11px]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Sonde liée (pastille statut live)
              </label>
              <select
                value={appServiceId}
                onChange={(e) => setAppServiceId(e.target.value)}
                className="glass-input rounded-xl px-3 py-2 w-full"
              >
                <option value="" className="bg-slate-900">
                  Aucune sonde liée
                </option>
                {services.map((s) => (
                  <option key={s.id} value={s.id} className="bg-slate-900">
                    {s.name} ({s.scope === 'external' ? 'Externe' : 'Interne'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-[11px] text-slate-400 mb-1.5">Icônes rapides :</span>
            <div className="flex flex-wrap gap-1.5">
              {LAUNCHER_ICON_PRESETS.map((preset) => {
                const IconComp = preset.icon;
                const active = appIcon === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAppIcon(preset.id)}
                    title={preset.label}
                    className={`p-1.5 rounded-lg border transition-all ${
                      active
                        ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <IconComp className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
            <div>
              <span className="block text-[11px] text-slate-400 mb-1.5">
                Couleur de l&apos;icône :
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAppIconColor('')}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] ${
                    !appIconColor
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  Défaut
                </button>
                {LAUNCHER_COLOR_PRESETS.map((preset) => (
                  <button
                    key={`app-icon-${preset.hex}`}
                    type="button"
                    title={preset.label}
                    onClick={() => setAppIconColor(preset.hex)}
                    className={`w-5 h-5 rounded-full border transition-transform ${
                      appIconColor.toLowerCase() === preset.hex.toLowerCase()
                        ? 'scale-110 border-white ring-2 ring-white/40'
                        : 'border-white/25 hover:scale-110'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/15 text-[10px] text-slate-300 cursor-pointer hover:bg-white/10"
                  title="Couleur personnalisée"
                >
                  <input
                    type="color"
                    value={appIconColor || '#22d3ee'}
                    onChange={(e) => setAppIconColor(e.target.value)}
                    className="w-4 h-4 cursor-pointer bg-transparent border-0"
                  />
                  <span>Custom</span>
                </label>
              </div>
            </div>

            <div>
              <span className="block text-[11px] text-slate-400 mb-1.5">
                Couleur du contour de la tuile :
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAppBorderColor('')}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] ${
                    !appBorderColor
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  Défaut
                </button>
                {LAUNCHER_COLOR_PRESETS.map((preset) => (
                  <button
                    key={`app-border-${preset.hex}`}
                    type="button"
                    title={preset.label}
                    onClick={() => setAppBorderColor(preset.hex)}
                    className={`w-5 h-5 rounded-full border transition-transform ${
                      appBorderColor.toLowerCase() === preset.hex.toLowerCase()
                        ? 'scale-110 border-white ring-2 ring-white/40'
                        : 'border-white/25 hover:scale-110'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/15 text-[10px] text-slate-300 cursor-pointer hover:bg-white/10"
                  title="Couleur personnalisée"
                >
                  <input
                    type="color"
                    value={appBorderColor || '#22d3ee'}
                    onChange={(e) => setAppBorderColor(e.target.value)}
                    className="w-4 h-4 cursor-pointer bg-transparent border-0"
                  />
                  <span>Custom</span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={appNewTab}
                onChange={(e) => setAppNewTab(e.target.checked)}
                className="rounded accent-cyan-400"
              />
              <span>Ouvrir dans un nouvel onglet</span>
            </label>
            <button
              type="submit"
              disabled={appSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 font-semibold transition-all disabled:opacity-50"
            >
              {editingAppId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {appSaving
                ? 'Enregistrement...'
                : editingAppId
                  ? 'Mettre à jour'
                  : "Ajouter l'application"}
            </button>
          </div>
        </form>

        {(settings.launcher_apps || []).length === 0 ? (
          <p className="text-xs text-slate-400">
            Aucun raccourci configuré. Ajoutez vos services auto-hébergés ci-dessus pour les afficher sur la Vue Flotte.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {(settings.launcher_apps || []).map((app, idx) => {
              const linked = app.service_id ? services.find((s) => s.id === app.service_id) : undefined;

              return (
                <div
                  key={app.id}
                  style={
                    app.border_color
                      ? {
                          borderColor: app.border_color,
                          boxShadow: `0 0 12px ${app.border_color}20`,
                        }
                      : undefined
                  }
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.05] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-cyan-300 shrink-0"
                      style={
                        app.icon_color
                          ? {
                              color: app.icon_color,
                              backgroundColor: `${app.icon_color}1a`,
                              borderColor: `${app.icon_color}55`,
                            }
                          : undefined
                      }
                    >
                      <LauncherIcon icon={app.icon} name={app.name} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-white truncate">{app.name}</span>
                        {linked && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[10px] text-emerald-300 font-mono">
                            Sonde : {linked.name}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 truncate flex items-center gap-1">
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{app.url}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleMoveLauncherApp(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Monter"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMoveLauncherApp(idx, 1)}
                      disabled={idx === (settings.launcher_apps || []).length - 1}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white disabled:opacity-30"
                      title="Descendre"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditLauncherApp(app)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-slate-400 hover:text-cyan-300"
                      title="Modifier"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteLauncherApp(app.id, app.name)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      <GlassCard
        title="Serveurs & Agents distants"
        subtitle="Générez un token d’enrôlement pour connecter un serveur Linux ou Raspberry Pi"
        icon={<Server className="w-4 h-4" />}
      >
        <form onSubmit={handleCreateToken} className="flex flex-wrap gap-2 mb-4">
          <input
            value={newAgentName}
            onChange={(e) => setNewAgentName(e.target.value)}
            placeholder="Nom du futur serveur (ex: raspberry-pi-4)"
            className="glass-input rounded-xl px-3 py-2 text-xs flex-1 min-w-[200px]"
            required
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 text-xs font-medium"
          >
            <Key className="w-3.5 h-3.5" /> Générer un token d&apos;enrôlement
          </button>
        </form>

        {createdToken?.token && (
          <div className="mb-4 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-300">
                Token généré pour « {createdToken.name} » (affiché une seule fois)
              </span>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(
                    `docker run -d --name pulseglass-agent --restart unless-stopped --pid=host -v /proc:/host/proc:ro -v /sys:/host/sys:ro -v /var/run/docker.sock:/var/run/docker.sock:ro -e HOST_PROC=/host/proc -e HOST_SYS=/host/sys ghcr.io/yvlrichard/yvl-dashboard:latest --mode=agent --hub=${hubOrigin} --token=${createdToken.token} --name=${createdToken.name}`,
                  );
                  notify('Commande Docker copiée dans le presse-papiers !');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
              >
                <Copy className="w-3 h-3" /> Copier la commande Docker
              </button>
            </div>
            <pre className="p-2.5 rounded-xl bg-slate-950/80 text-[11px] font-mono text-slate-200 overflow-x-auto">
{`./pulseglass --mode=agent \\
  --hub=${hubOrigin} \\
  --token=${createdToken.token} \\
  --name="${createdToken.name}"`}
            </pre>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <h4 className="text-slate-400 font-medium mb-2">Serveurs enregistrés ({nodes.length})</h4>
            <div className="space-y-2">
              {nodes.map((n) => {
                const isEditing = editingNodeId === n.id;
                return (
                  <div
                    key={n.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5"
                  >
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameNode(n.id);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            value={editingNodeName}
                            onChange={(e) => setEditingNodeName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setEditingNodeId(null);
                                setEditingNodeName('');
                              }
                            }}
                            maxLength={64}
                            autoFocus
                            className="glass-input rounded-lg px-2 py-1 text-xs flex-1 min-w-0"
                            required
                          />
                          <button
                            type="submit"
                            className="p-1 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                            title="Valider"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNodeId(null);
                              setEditingNodeName('');
                            }}
                            className="p-1 rounded-lg bg-white/5 text-slate-400 hover:text-white"
                            title="Annuler"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="font-medium text-slate-100 truncate">
                            {n.name}{' '}
                            {n.is_local && <span className="text-[10px] text-cyan-300">(Local)</span>}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {n.ip_lan || '—'} · {n.status}
                          </div>
                        </>
                      )}
                    </div>
                    {!isEditing && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => {
                            setEditingNodeId(n.id);
                            setEditingNodeName(n.name);
                          }}
                          className="text-slate-400 hover:text-cyan-300 transition-colors"
                          title="Renommer le serveur"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {!n.is_local && (
                          <button
                            onClick={() => api.deleteNode(n.id).then(refreshNodes)}
                            className="text-slate-400 hover:text-rose-400 transition-colors"
                            title="Supprimer le serveur"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h4 className="text-slate-400 font-medium mb-2">Tokens d&apos;enrôlement récents</h4>
            <div className="space-y-2">
              {tokens.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5"
                >
                  <div>
                    <div className="font-medium text-slate-200">{t.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {t.used ? 'Utilisé' : `Expire: ${new Date(t.expires_at).toLocaleString('fr-FR')}`}
                    </div>
                  </div>
                  <button
                    onClick={() => api.deleteToken(t.id).then(loadTokens)}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {tokens.length === 0 && <p className="text-slate-400">Aucun token créé.</p>}
            </div>
          </div>
        </div>
      </GlassCard>

      <GlassCard
        title="Sauvegarde & Restauration (JSON chiffré)"
        subtitle="Exportez et restaurez toute votre configuration globale avec chiffrement Argon2id + AES-256-GCM"
        icon={<ShieldCheck className="w-4 h-4" />}
      >
        <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] text-slate-300 leading-relaxed">
          <span className="font-semibold text-cyan-200">Contenu sauvegardé :</span> apparence, disposition des grilles,
          serveurs enregistrés, sondes de services, canaux &amp; règles d&apos;alertes, configurations SSH et clé SSH de
          maintenance. Les historiques de métriques et les comptes utilisateurs ne sont pas modifiés.
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          {/* Export Block */}
          <form
            onSubmit={(e) => void handleExportBackup(e)}
            className="rounded-2xl bg-white/[0.025] border border-white/10 p-4 space-y-3 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Download className="w-4 h-4 text-cyan-400" />
                <span>Exporter la configuration</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Choisissez un mot de passe robuste (8 caractères min.) pour chiffrer le fichier JSON. Il sera requis pour
                toute restauration ultérieure.
              </p>

              <div>
                <label className="block text-slate-300 mb-1">Mot de passe de chiffrement</label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={exportPass}
                    onChange={(e) => setExportPass(e.target.value)}
                    placeholder="Minimum 8 caractères"
                    autoComplete="new-password"
                    className="glass-input rounded-xl pl-8 pr-3 py-2 w-full"
                    required
                    minLength={8}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Confirmer le mot de passe</label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={exportPassConfirm}
                    onChange={(e) => setExportPassConfirm(e.target.value)}
                    placeholder="Répétez le mot de passe"
                    autoComplete="new-password"
                    className="glass-input rounded-xl pl-8 pr-3 py-2 w-full"
                    required
                    minLength={8}
                  />
                </div>
              </div>

              {exportError && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[11px]">
                  {exportError}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={exporting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 font-semibold transition-all disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Chiffrement en cours...' : 'Télécharger la sauvegarde chiffrée (.json)'}
            </button>
          </form>

          {/* Import / Restore Block */}
          <form
            onSubmit={(e) => void handleImportBackup(e)}
            className="rounded-2xl bg-white/[0.025] border border-white/10 p-4 space-y-3 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Upload className="w-4 h-4 text-amber-400" />
                <span>Restaurer une configuration</span>
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Fichier de sauvegarde (.json)</label>
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 cursor-pointer transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileJson className="w-4 h-4 text-cyan-300 shrink-0" />
                    <span className="truncate text-slate-200">
                      {importFileName || 'Choisir un fichier pulseglass-backup-*.json'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-cyan-300 shrink-0">Parcourir</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => void handleSelectBackupFile(e)}
                  />
                </label>
                {importEnvelope && (
                  <p className="text-[10px] font-mono text-emerald-300 mt-1">
                    Sauvegarde valide (v{importEnvelope.version}) · créée le{' '}
                    {new Date(importEnvelope.created_at).toLocaleString('fr-FR')}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Mot de passe de déchiffrement</label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={importPass}
                    onChange={(e) => setImportPass(e.target.value)}
                    placeholder="Mot de passe utilisé lors de l'export"
                    autoComplete="current-password"
                    className="glass-input rounded-xl pl-8 pr-3 py-2 w-full"
                    required
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importConfirmed}
                  onChange={(e) => setImportConfirmed(e.target.checked)}
                  className="mt-0.5 accent-amber-400"
                />
                <span className="text-[11px] text-amber-100 leading-snug">
                  <AlertTriangle className="w-3 h-3 inline mr-1 text-amber-300" />
                  Je confirme vouloir remplacer la configuration globale actuelle par celle de cette sauvegarde.
                </span>
              </label>

              {importError && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[11px]">
                  {importError}
                </div>
              )}

              {restoreSummary && (
                <div className="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" /> Restauration terminée :
                  </div>
                  <div className="font-mono text-[10px] text-emerald-100/90">
                    {restoreSummary.nodes} serveur(s) · {restoreSummary.monitored_services} service(s) ·{' '}
                    {restoreSummary.notification_channels} canal(aux) · {restoreSummary.alert_rules} règle(s) ·{' '}
                    {restoreSummary.maintenance_configs} config(s) SSH
                    {restoreSummary.ssh_key_restored ? ' · Clé SSH restaurée' : ''}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={importing || !importEnvelope || !importConfirmed}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 font-semibold transition-all disabled:opacity-40"
            >
              <Upload className="w-4 h-4" />
              {importing ? 'Déchiffrement & restauration...' : 'Restaurer la configuration'}
            </button>
          </form>
        </div>
      </GlassCard>

      <IntegrationsSettingsCard />

      <AutoBackupSettingsCard />
    </div>
  );
};
