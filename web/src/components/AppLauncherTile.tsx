import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Responsive, WidthProvider, type Layout, type Layouts } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import {
  Activity,
  BookOpen,
  Box,
  Camera,
  Check,
  Cloud,
  Cpu,
  Database,
  ExternalLink,
  Film,
  Folder,
  Globe,
  HardDrive,
  Home,
  LayoutGrid,
  Mail,
  Move,
  Music,
  Palette,
  RotateCcw,
  Router,
  Save,
  Search,
  Server,
  Settings,
  Shield,
  Terminal,
  Tv,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { IntegrationStatsResponse, LauncherApp, PageId, ServiceStatus } from '../types';
import { resolveBreakpoint, updateBreakpointLayout } from '../utils/gridSwap';
import { GlassCard } from './GlassCard';

const ResponsiveGridLayout = WidthProvider(Responsive);

const LAUNCHER_BREAKPOINTS = { uw: 2200, lg: 1024, md: 640, sm: 0 };
const LAUNCHER_COLS = { uw: 36, lg: 24, md: 16, sm: 8 };

export const LAUNCHER_ICON_PRESETS: {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'lucide:globe', label: 'Web', icon: Globe },
  { id: 'lucide:server', label: 'Serveur', icon: Server },
  { id: 'lucide:home', label: 'Domotique', icon: Home },
  { id: 'lucide:film', label: 'Vidéo / Plex', icon: Film },
  { id: 'lucide:tv', label: 'TV / Jellyfin', icon: Tv },
  { id: 'lucide:music', label: 'Musique', icon: Music },
  { id: 'lucide:cloud', label: 'Cloud / Nextcloud', icon: Cloud },
  { id: 'lucide:shield', label: 'Sécurité / AdGuard', icon: Shield },
  { id: 'lucide:router', label: 'Réseau / Routeur', icon: Router },
  { id: 'lucide:box', label: 'Docker / Portainer', icon: Box },
  { id: 'lucide:database', label: 'Base de données', icon: Database },
  { id: 'lucide:hard-drive', label: 'NAS / Stockage', icon: HardDrive },
  { id: 'lucide:terminal', label: 'Terminal / SSH', icon: Terminal },
  { id: 'lucide:camera', label: 'Caméras / NVR', icon: Camera },
  { id: 'lucide:folder', label: 'Fichiers / Dossier', icon: Folder },
  { id: 'lucide:book', label: 'Docs / Wiki', icon: BookOpen },
  { id: 'lucide:mail', label: 'Mail', icon: Mail },
  { id: 'lucide:wrench', label: 'Outils', icon: Wrench },
  { id: 'lucide:cpu', label: 'Système', icon: Cpu },
  { id: 'lucide:activity', label: 'Monitoring', icon: Activity },
];

export const LAUNCHER_COLOR_PRESETS: { hex: string; label: string }[] = [
  { hex: '#22d3ee', label: 'Cyan' },
  { hex: '#34d399', label: 'Émeraude' },
  { hex: '#60a5fa', label: 'Bleu' },
  { hex: '#818cf8', label: 'Indigo' },
  { hex: '#a78bfa', label: 'Violet' },
  { hex: '#e879f9', label: 'Magenta' },
  { hex: '#f43f5e', label: 'Rose' },
  { hex: '#fb923c', label: 'Orange' },
  { hex: '#fbbf24', label: 'Ambre' },
  { hex: '#a3e635', label: 'Citron' },
  { hex: '#f8fafc', label: 'Blanc' },
];

const ICON_MAP = new Map(LAUNCHER_ICON_PRESETS.map((p) => [p.id, p.icon]));

export const LauncherIcon: React.FC<{
  icon?: string;
  name: string;
  className?: string;
}> = ({ icon, name, className = 'w-5 h-5' }) => {
  const [imgError, setImgError] = useState(false);
  const trimmed = (icon || '').trim();

  if (trimmed && !trimmed.startsWith('lucide:') && !imgError) {
    return (
      <img
        src={trimmed}
        alt={name}
        onError={() => setImgError(true)}
        className={`${className} object-contain rounded`}
      />
    );
  }

  const Preset = ICON_MAP.get(trimmed);
  if (Preset) {
    return <Preset className={className} />;
  }

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <span className="font-mono font-bold text-xs text-cyan-200 select-none">
      {initials || 'APP'}
    </span>
  );
};

function buildDefaultLauncherLayouts(appIds: string[], isPortrait: boolean): Layouts {
  const makeBp = (cols: number, tileW: number, tileH: number): Layout[] => {
    const perRow = Math.max(1, Math.floor(cols / tileW));
    return appIds.map((id, idx) => ({
      i: id,
      x: (idx % perRow) * tileW,
      y: Math.floor(idx / perRow) * tileH,
      w: tileW,
      h: tileH,
      minW: 1,
      minH: 1,
    }));
  };

  return {
    uw: makeBp(LAUNCHER_COLS.uw, isPortrait ? 6 : 4, 3),
    lg: makeBp(LAUNCHER_COLS.lg, isPortrait ? 6 : 4, 3),
    md: makeBp(LAUNCHER_COLS.md, 4, 3),
    sm: makeBp(LAUNCHER_COLS.sm, 4, 3),
  };
}

function mergeLauncherLayouts(saved: Layouts | undefined, defaults: Layouts): Layouts {
  if (!saved) return defaults;
  const result: Layouts = {};
  for (const bp of ['uw', 'lg', 'md', 'sm'] as const) {
    const defList = defaults[bp] || [];
    const savedList = Array.isArray(saved[bp]) ? saved[bp] : [];
    const savedById = new Map(savedList.map((item) => [item.i, item]));
    const defIds = new Set(defList.map((item) => item.i));

    const merged: Layout[] = [];
    for (const defItem of defList) {
      const existing = savedById.get(defItem.i);
      if (existing) {
        merged.push({
          ...defItem,
          x: existing.x,
          y: existing.y,
          w: existing.w,
          h: existing.h,
          minW: 1,
          minH: 1,
        });
      } else {
        merged.push(defItem);
      }
    }
    result[bp] = merged.filter((item) => defIds.has(item.i));
  }
  return result;
}

interface AppLauncherTileProps {
  apps: LauncherApp[];
  services: ServiceStatus[];
  onNavigate: (p: PageId) => void;
  draggable?: boolean;
  isPortrait?: boolean;
  fullscreen?: boolean;
  onClose?: () => void;
}

export const AppLauncherTile: React.FC<AppLauncherTileProps> = ({
  apps,
  services,
  onNavigate,
  draggable = false,
  isPortrait = false,
  fullscreen = false,
  onClose,
}) => {
  const { isAdmin } = useAuth();
  const { settings, updateSettings, saveSettingsNow, saveLayoutPatch, flushPendingSaves } =
    useSettings();
  const [query, setQuery] = useState('');
  const [gridEditMode, setGridEditMode] = useState(false);
  const [stylingAppId, setStylingAppId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [integrationStats, setIntegrationStats] = useState<Record<string, IntegrationStatsResponse>>({});

  useEffect(() => {
    let cancelled = false;
    const loadStats = async () => {
      try {
        const res = await api.listIntegrations();
        const enabledList = (res.integrations || []).filter((i) => i.enabled);
        if (enabledList.length === 0 || cancelled) return;
        const settled = await Promise.allSettled(
          enabledList.map((i) => api.getIntegrationStats(i.app_id)),
        );
        if (cancelled) return;
        const next: Record<string, IntegrationStatsResponse> = {};
        settled.forEach((r) => {
          if (r.status === 'fulfilled' && r.value?.app_id) {
            next[r.value.app_id] = r.value;
          }
        });
        setIntegrationStats(next);
      } catch {
        // ignore
      }
    };
    void loadStats();
    const id = window.setInterval(() => void loadStats(), 30000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [apps.length]);
  const editStartLayoutsRef = useRef<Layouts | null>(null);
  const editStartAppsRef = useRef<LauncherApp[] | null>(null);
  const breakpointRef = useRef<string>(
    typeof window !== 'undefined'
      ? resolveBreakpoint(
          isPortrait ? Math.min(window.innerWidth, 980) : window.innerWidth,
          LAUNCHER_BREAKPOINTS,
        )
      : 'lg',
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    breakpointRef.current = resolveBreakpoint(
      isPortrait ? Math.min(window.innerWidth, 980) : window.innerWidth,
      LAUNCHER_BREAKPOINTS,
    );
  }, [isPortrait]);

  const serviceById = useMemo(() => {
    const map = new Map<string, ServiceStatus>();
    for (const s of services) {
      map.set(s.id, s);
    }
    return map;
  }, [services]);

  const appIdsKey = apps.map((a) => a.id).join(',');
  const defaultLayouts = useMemo(
    () => buildDefaultLauncherLayouts(apps.map((a) => a.id), isPortrait),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appIdsKey, isPortrait],
  );

  const gridKey = isPortrait ? 'launcherGridPortrait' : 'launcherGrid';
  const savedLauncherGrid = settings.layout?.[gridKey] as Layouts | undefined;
  const computedLayouts = useMemo(
    () => mergeLauncherLayouts(savedLauncherGrid, defaultLayouts),
    [savedLauncherGrid, defaultLayouts],
  );
  const [layouts, setLayouts] = useState<Layouts>(computedLayouts);

  useEffect(() => {
    if (gridEditMode) {
      if (!editStartLayoutsRef.current) {
        editStartLayoutsRef.current = computedLayouts;
        editStartAppsRef.current = (settings.launcher_apps || apps).map((a) => ({ ...a }));
      }
    } else {
      editStartLayoutsRef.current = null;
      editStartAppsRef.current = null;
      setLayouts(computedLayouts);
    }
  }, [computedLayouts, gridEditMode, settings.launcher_apps, apps]);

  const showNotice = (msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => setSaveNotice(null), 2800);
  };

  const getEffectiveColors = (app: LauncherApp) => ({
    icon_color: app.icon_color,
    border_color: app.border_color,
  });

  const setAppColor = (
    appId: string,
    field: 'icon_color' | 'border_color',
    value: string | undefined,
    immediate = true,
  ) => {
    const cleanVal = value?.trim() || undefined;
    const nextApps = (settings.launcher_apps || apps).map((a) =>
      a.id === appId ? { ...a, [field]: cleanVal } : a,
    );
    if (immediate) {
      setSaving(true);
      void saveSettingsNow({ launcher_apps: nextApps })
        .catch(() => showNotice("Erreur lors de l'enregistrement de la couleur."))
        .finally(() => setSaving(false));
    } else {
      void updateSettings({ launcher_apps: nextApps });
    }
  };

  const persistLauncherLayouts = async (nextLayouts: Layouts, noticeMsg?: string) => {
    setLayouts(nextLayouts);
    setSaving(true);
    try {
      await saveLayoutPatch({ [gridKey]: nextLayouts as unknown as Record<string, unknown> });
      if (noticeMsg) showNotice(noticeMsg);
    } catch {
      showNotice("Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGrid = async () => {
    setSaving(true);
    try {
      await flushPendingSaves();
      editStartLayoutsRef.current = null;
      editStartAppsRef.current = null;
      setStylingAppId(null);
      setGridEditMode(false);
      showNotice('Disposition et couleurs enregistrées !');
    } catch {
      showNotice("Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = async () => {
    const prevLayouts = editStartLayoutsRef.current;
    const prevApps = editStartAppsRef.current;
    editStartLayoutsRef.current = null;
    editStartAppsRef.current = null;
    setStylingAppId(null);
    if (prevLayouts || prevApps) {
      setSaving(true);
      try {
        if (prevLayouts) setLayouts(prevLayouts);
        await saveLayoutPatch(
          prevLayouts ? { [gridKey]: prevLayouts as unknown as Record<string, unknown> } : {},
          prevApps ? { launcher_apps: prevApps } : undefined,
        );
      } catch {
        showNotice("Erreur lors de l'annulation.");
      } finally {
        setSaving(false);
      }
    } else {
      setLayouts(computedLayouts);
    }
    setGridEditMode(false);
  };

  const handleResetGrid = () => {
    void persistLauncherLayouts(defaultLayouts, 'Disposition réinitialisée et enregistrée !');
  };

  const handleDragOrResizeStop = (layout: Layout[]) => {
    if (!gridEditMode) return;
    const nextLayouts = updateBreakpointLayout(layouts, breakpointRef.current, layout);
    void persistLauncherLayouts(nextLayouts);
  };

  const trimmedQuery = query.trim().toLowerCase();
  const filteredApps = useMemo(() => {
    if (!trimmedQuery) return apps;
    return apps.filter(
      (app) =>
        app.name.toLowerCase().includes(trimmedQuery) ||
        (app.description || '').toLowerCase().includes(trimmedQuery) ||
        app.url.toLowerCase().includes(trimmedQuery),
    );
  }, [apps, trimmedQuery]);

  const renderAppTileContent = (app: LauncherApp) => {
    const linkedSvc = app.service_id ? serviceById.get(app.service_id) : undefined;
    const liveInteg = integrationStats[app.id];
    const { icon_color: iconColor, border_color: borderColor } = getEffectiveColors(app);
    const isStyling = gridEditMode && stylingAppId === app.id;

    const iconBoxStyle: React.CSSProperties | undefined = iconColor
      ? {
          color: iconColor,
          backgroundColor: `${iconColor}1a`,
          borderColor: `${iconColor}55`,
        }
      : undefined;

    const tileBorderStyle: React.CSSProperties | undefined = borderColor
      ? {
          borderColor,
          boxShadow: `0 0 14px ${borderColor}26`,
        }
      : undefined;

    const inner = (
      <>
        <div
          className="relative w-9 h-9 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-cyan-300 shrink-0 group-hover:scale-105 transition-transform"
          style={iconBoxStyle}
        >
          <LauncherIcon icon={app.icon} name={app.name} className="w-5 h-5" />
          {linkedSvc && (
            <span
              title={
                linkedSvc.up
                  ? `En ligne (${linkedSvc.latency_ms} ms)`
                  : `Hors ligne${linkedSvc.error ? ` : ${linkedSvc.error}` : ''}`
              }
              className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border border-slate-950 ${
                linkedSvc.up
                  ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                  : 'bg-rose-500 animate-pulse shadow-[0_0_6px_#f43f5e]'
              }`}
            />
          )}
        </div>

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex items-center gap-1">
            <span className="text-xs font-semibold text-slate-100 group-hover:text-white truncate">
              {app.name}
            </span>
            {!gridEditMode && (
              <ExternalLink className="w-2.5 h-2.5 text-slate-500 group-hover:text-cyan-300 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            )}
          </div>
          {liveInteg && liveInteg.online && liveInteg.stats.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1 mt-0.5 overflow-hidden">
              {liveInteg.stats.slice(0, 3).map((st, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[9px] font-mono text-cyan-200 truncate"
                >
                  <span className="text-slate-400">{st.label}:</span>
                  <span>{st.value}</span>
                </span>
              ))}
            </div>
          ) : (
            app.description && (
              <div className="text-[10px] text-slate-400 truncate">{app.description}</div>
            )
          )}
        </div>
      </>
    );

    if (gridEditMode) {
      return (
        <div
          title={`${app.name} — Glisser pour déplacer, coin inférieur droit pour redimensionner`}
          style={tileBorderStyle}
          className={`group relative h-full w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border transition-colors cursor-grab active:cursor-grabbing select-none overflow-hidden ${
            isStyling
              ? 'ring-2 ring-cyan-400/80 border-cyan-400'
              : borderColor
                ? 'border-solid'
                : 'border-dashed border-cyan-400/45 hover:border-cyan-300/80'
          }`}
        >
          {inner}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setStylingAppId(isStyling ? null : app.id);
            }}
            title="Couleur de l'icône et du contour"
            className={`no-drag absolute top-1 right-1 p-1 rounded-lg border transition-all ${
              isStyling
                ? 'bg-cyan-500/30 border-cyan-400/60 text-cyan-100'
                : 'bg-slate-950/75 border-white/15 text-slate-300 hover:text-white hover:border-cyan-400/50'
            }`}
          >
            <Palette className="w-3 h-3" />
          </button>
        </div>
      );
    }

    return (
      <a
        href={app.url}
        target={app.open_in_new_tab !== false ? '_blank' : undefined}
        rel={app.open_in_new_tab !== false ? 'noopener noreferrer' : undefined}
        title={app.description ? `${app.name} — ${app.description}` : `${app.name} (${app.url})`}
        style={tileBorderStyle}
        className="group relative h-full w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.035] hover:bg-white/[0.09] border border-white/10 hover:border-cyan-400/40 transition-all duration-150 hover:shadow-[0_6px_18px_rgba(34,211,238,0.12)] overflow-hidden"
      >
        {inner}
      </a>
    );
  };

  const stylingApp = stylingAppId ? apps.find((a) => a.id === stylingAppId) : undefined;
  const stylingColors = stylingApp ? getEffectiveColors(stylingApp) : null;

  return (
    <GlassCard
      className={fullscreen ? '!p-4 sm:!p-6 h-full' : '!p-4 sm:!p-5'}
      title="Lanceur d'Applications"
      subtitle={
        apps.length > 0
          ? `${apps.length} raccourci${apps.length > 1 ? 's' : ''}`
          : 'Accès rapide style Homarr'
      }
      icon={<LayoutGrid className="w-4 h-4" />}
      draggable={draggable}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {!gridEditMode && (apps.length >= 4 || fullscreen) && apps.length > 0 && (
            <div className={`relative ${fullscreen ? 'block' : 'hidden sm:block'}`}>
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrer..."
                className={`glass-input rounded-xl pl-7 pr-2.5 py-1 text-[11px] transition-all ${
                  fullscreen ? 'w-36 sm:w-52 focus:w-64' : 'w-32 focus:w-44'
                }`}
              />
            </div>
          )}

          {isAdmin && apps.length > 0 && !gridEditMode && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGridEditMode(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[11px] font-medium text-cyan-200 hover:text-white transition-all"
              title="Déplacer et redimensionner librement les tuiles d'applications"
            >
              <Move className="w-3 h-3" />
              <span className="hidden sm:inline">Organiser</span>
            </button>
          )}

          {gridEditMode && (
            <>
              <button
                type="button"
                onClick={handleResetGrid}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-all disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden sm:inline">Réinitialiser</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCancelEdit()}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-[11px] text-slate-300 hover:text-rose-200 transition-all disabled:opacity-50"
              >
                <X className="w-3 h-3" />
                <span>Annuler</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveGrid()}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-[11px] font-semibold text-emerald-200 transition-all disabled:opacity-50"
              >
                <Save className="w-3 h-3" />
                <span>{saving ? 'Enregistrement...' : 'Terminer'}</span>
              </button>
            </>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onNavigate('settings');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-all"
              title="Configurer les applications dans Paramètres"
            >
              <Settings className="w-3 h-3" />
              <span className="hidden sm:inline">Configurer</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={() => {
                void flushPendingSaves().finally(() => onClose());
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-[11px] font-medium text-rose-200 hover:text-white transition-all"
              title="Fermer (Échap)"
            >
              <X className="w-3.5 h-3.5" />
              <span>Fermer</span>
            </button>
          )}
        </div>
      }
    >
      {apps.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs text-slate-400">
          <span>
            Configurez vos applications et raccourcis (style Homarr) dans l&apos;onglet Paramètres.
          </span>
          <button
            type="button"
            onClick={() => {
              onClose?.();
              onNavigate('settings');
            }}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 font-medium"
          >
            Ouvrir Paramètres
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 h-full flex flex-col min-h-0">
          {saveNotice && (
            <div className="shrink-0 rounded-xl px-3 py-2 border border-emerald-400/40 bg-emerald-500/10 text-xs text-emerald-200 flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          {gridEditMode && (
            <div className="shrink-0 rounded-xl px-3 py-2 border border-cyan-400/35 bg-cyan-500/10 text-[11px] text-cyan-100">
              Mode édition libre : glissez chaque tuile où vous voulez, étirez son coin inférieur droit pour la redimensionner, ou cliquez sur l&apos;icône <Palette className="w-3 h-3 inline mx-0.5 text-cyan-300" /> d&apos;une tuile pour personnaliser ses couleurs.
            </div>
          )}

          {gridEditMode && stylingApp && stylingColors && (
            <div className="shrink-0 rounded-xl px-3.5 py-2.5 border border-white/15 bg-slate-950/75 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Palette className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Couleurs de « {stylingApp.name} »</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStylingAppId(null)}
                  className="text-slate-400 hover:text-white inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Fermer
                </button>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 mr-1">Icône :</span>
                  <button
                    type="button"
                    onClick={() => setAppColor(stylingApp.id, 'icon_color', '', true)}
                    className={`px-2 py-0.5 rounded-md border text-[10px] ${
                      !stylingColors.icon_color
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    Défaut
                  </button>
                  {LAUNCHER_COLOR_PRESETS.map((p) => (
                    <button
                      key={`icon-${p.hex}`}
                      type="button"
                      title={p.label}
                      onClick={() => setAppColor(stylingApp.id, 'icon_color', p.hex, true)}
                      className={`w-4 h-4 rounded-full border transition-transform ${
                        stylingColors.icon_color?.toLowerCase() === p.hex.toLowerCase()
                          ? 'scale-115 border-white ring-2 ring-white/40'
                          : 'border-white/25 hover:scale-110'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                  <label
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/5 border border-white/15 text-[10px] text-slate-300 cursor-pointer hover:bg-white/10"
                    title="Couleur personnalisée"
                  >
                    <input
                      type="color"
                      value={stylingColors.icon_color || '#22d3ee'}
                      onChange={(e) => setAppColor(stylingApp.id, 'icon_color', e.target.value, false)}
                      className="w-3.5 h-3.5 cursor-pointer bg-transparent border-0"
                    />
                    <span>Custom</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 mr-1">Contour :</span>
                  <button
                    type="button"
                    onClick={() => setAppColor(stylingApp.id, 'border_color', '', true)}
                    className={`px-2 py-0.5 rounded-md border text-[10px] ${
                      !stylingColors.border_color
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    Défaut
                  </button>
                  {LAUNCHER_COLOR_PRESETS.map((p) => (
                    <button
                      key={`border-${p.hex}`}
                      type="button"
                      title={p.label}
                      onClick={() => setAppColor(stylingApp.id, 'border_color', p.hex, true)}
                      className={`w-4 h-4 rounded-full border transition-transform ${
                        stylingColors.border_color?.toLowerCase() === p.hex.toLowerCase()
                          ? 'scale-115 border-white ring-2 ring-white/40'
                          : 'border-white/25 hover:scale-110'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                  <label
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/5 border border-white/15 text-[10px] text-slate-300 cursor-pointer hover:bg-white/10"
                    title="Couleur personnalisée"
                  >
                    <input
                      type="color"
                      value={stylingColors.border_color || '#22d3ee'}
                      onChange={(e) =>
                        setAppColor(stylingApp.id, 'border_color', e.target.value, false)
                      }
                      className="w-3.5 h-3.5 cursor-pointer bg-transparent border-0"
                    />
                    <span>Custom</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {trimmedQuery ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8 uw:grid-cols-10 gap-2.5 overflow-y-auto pr-1">
              {filteredApps.map((app) => (
                <div key={app.id} className="h-[68px]">
                  {renderAppTileContent(app)}
                </div>
              ))}
              {filteredApps.length === 0 && (
                <div className="col-span-full py-6 text-center text-xs text-slate-400">
                  Aucune application ne correspond à cette recherche.
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <ResponsiveGridLayout
                key={isPortrait ? 'portrait' : 'landscape'}
                className="layout"
                layouts={layouts}
                breakpoints={LAUNCHER_BREAKPOINTS}
                cols={LAUNCHER_COLS}
                rowHeight={24}
                margin={[10, 10]}
                containerPadding={[2, 2]}
                compactType={null}
                allowOverlap={false}
                preventCollision={false}
                isDraggable={gridEditMode}
                isResizable={gridEditMode}
                draggableCancel="button, input, .no-drag"
                onWidthChange={(containerWidth) => {
                  breakpointRef.current = resolveBreakpoint(containerWidth, LAUNCHER_BREAKPOINTS);
                }}
                onBreakpointChange={(bp) => {
                  breakpointRef.current = bp;
                }}
                onDragStop={handleDragOrResizeStop}
                onResizeStop={handleDragOrResizeStop}
              >
                {apps.map((app) => (
                  <div key={app.id}>{renderAppTileContent(app)}</div>
                ))}
              </ResponsiveGridLayout>
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
};
