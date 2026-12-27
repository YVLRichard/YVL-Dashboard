import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Responsive, WidthProvider, type Layout, type Layouts } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import {
  ArrowDown,
  ArrowUp,
  Box,
  Check,
  Cpu,
  Globe,
  HardDrive,
  HeartPulse,
  LayoutGrid,
  Layers,
  RotateCcw,
  Save,
  Server,
  Thermometer,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { DashboardTabsBar } from '../components/DashboardTabsBar';
import { FleetView } from '../components/FleetView';
import { GlassCard } from '../components/GlassCard';
import { ServicesHealthTile } from '../components/ServicesHealthTile';
import { AreaChart } from '../components/charts/AreaChart';
import { ClockWidget } from '../components/widgets/ClockWidget';
import { WeatherWidget } from '../components/widgets/WeatherWidget';
import { useMetrics } from '../context/MetricsContext';
import { useSettings } from '../context/SettingsContext';
import type { DashboardTab, MetricHistoryPoint, PageId } from '../types';
import { formatBytes, formatNetRate, formatTemp, formatTimeShort, formatUptime } from '../utils/format';
import {
  extractBreakpointLayouts,
  findSwapTarget,
  resolveBreakpoint,
  swapLayoutItems,
  updateBreakpointLayout,
} from '../utils/gridSwap';

const FOCUS_BREAKPOINTS = { uw: 2200, lg: 1100, md: 768, sm: 480 };
const FOCUS_PORTRAIT_BREAKPOINTS = { uw: 2200, lg: 900, md: 680, sm: 480 };
const FOCUS_COLS = { uw: 24, lg: 12, md: 12, sm: 6 };

const ResponsiveGridLayout = WidthProvider(Responsive);

const ALL_FOCUS_WIDGET_IDS = ['clock', 'weather', 'cpu_ram', 'network', 'storage', 'docker', 'services'];

const DEFAULT_LAYOUTS: Layouts = {
  uw: [
    { i: 'clock', x: 0, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 4, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 12, h: 10, minW: 1, minH: 1 },
    { i: 'network', x: 12, y: 4, w: 12, h: 10, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 14, w: 8, h: 9, minW: 1, minH: 1 },
    { i: 'docker', x: 8, y: 14, w: 8, h: 9, minW: 1, minH: 1 },
    { i: 'services', x: 16, y: 14, w: 8, h: 9, minW: 1, minH: 1 },
  ],
  lg: [
    { i: 'clock', x: 0, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 3, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'network', x: 6, y: 4, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 13, w: 4, h: 8, minW: 1, minH: 1 },
    { i: 'docker', x: 4, y: 13, w: 4, h: 8, minW: 1, minH: 1 },
    { i: 'services', x: 8, y: 13, w: 4, h: 8, minW: 1, minH: 1 },
  ],
  md: [
    { i: 'clock', x: 0, y: 0, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 6, y: 0, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'network', x: 6, y: 4, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 13, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'docker', x: 6, y: 13, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'services', x: 0, y: 21, w: 12, h: 7, minW: 1, minH: 1 },
  ],
  sm: [
    { i: 'clock', x: 0, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 3, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'network', x: 0, y: 12, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 20, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'docker', x: 0, y: 27, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'services', x: 0, y: 34, w: 6, h: 7, minW: 1, minH: 1 },
  ],
};

const DEFAULT_PORTRAIT_LAYOUTS: Layouts = {
  uw: [
    { i: 'clock', x: 0, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 12, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 24, h: 10, minW: 1, minH: 1 },
    { i: 'network', x: 0, y: 14, w: 24, h: 10, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 24, w: 12, h: 9, minW: 1, minH: 1 },
    { i: 'docker', x: 12, y: 24, w: 12, h: 9, minW: 1, minH: 1 },
    { i: 'services', x: 0, y: 33, w: 24, h: 9, minW: 1, minH: 1 },
  ],
  lg: [
    { i: 'clock', x: 0, y: 0, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 6, y: 0, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 12, h: 10, minW: 1, minH: 1 },
    { i: 'network', x: 0, y: 14, w: 12, h: 10, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 24, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'docker', x: 6, y: 24, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'services', x: 0, y: 33, w: 12, h: 9, minW: 1, minH: 1 },
  ],
  md: [
    { i: 'clock', x: 0, y: 0, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 6, y: 0, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 12, h: 10, minW: 1, minH: 1 },
    { i: 'network', x: 0, y: 14, w: 12, h: 10, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 24, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'docker', x: 6, y: 24, w: 6, h: 9, minW: 1, minH: 1 },
    { i: 'services', x: 0, y: 33, w: 12, h: 9, minW: 1, minH: 1 },
  ],
  sm: [
    { i: 'clock', x: 0, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'weather', x: 3, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'cpu_ram', x: 0, y: 4, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'network', x: 0, y: 12, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'storage', x: 0, y: 20, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'docker', x: 0, y: 27, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'services', x: 0, y: 34, w: 6, h: 7, minW: 1, minH: 1 },
  ],
};

interface OverviewPageProps {
  onNavigate: (p: PageId) => void;
  viewMode?: 'fleet' | 'focus';
  onViewModeChange?: (mode: 'fleet' | 'focus') => void;
}

const VIEW_MODE_STORAGE_KEY = 'pulseglass.overview.viewMode';

function getInitialViewMode(): 'fleet' | 'focus' {
  try {
    const stored = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (stored === 'fleet' || stored === 'focus') return stored;
  } catch {
    // ignore storage errors
  }
  return 'fleet';
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  onNavigate,
  viewMode: controlledViewMode,
  onViewModeChange,
}) => {
  const { nodes, snapshots, liveSeries, services, selectedNodeId, setSelectedNodeId } = useMetrics();
  const {
    settings,
    orientation,
    editMode,
    setEditMode,
    registerEditSaveHandler,
    finishEditMode,
    updateSettings,
    saveLayoutPatch,
    flushPendingSaves,
  } = useSettings();

  // Contextual tabs (drag-and-drop reorder & move widgets between tabs)
  const effectiveTabs = useMemo<DashboardTab[]>(() => {
    const saved = settings.dashboard_tabs;
    if (saved && saved.length > 0) {
      // Ensure any newly introduced widget (like clock/weather) appears in first tab if unassigned
      const assigned = new Set(saved.flatMap((t) => t.widgets));
      const missing = ALL_FOCUS_WIDGET_IDS.filter((id) => !assigned.has(id));
      if (missing.length > 0) {
        return [
          { ...saved[0], widgets: [...saved[0].widgets, ...missing] },
          ...saved.slice(1),
        ];
      }
      return saved;
    }
    return [{ id: 'main', name: 'Principal', widgets: [...ALL_FOCUS_WIDGET_IDS] }];
  }, [settings.dashboard_tabs]);

  const [activeTabId, setActiveTabId] = useState<string>('main');
  const activeTab = useMemo(
    () => effectiveTabs.find((t) => t.id === activeTabId) || effectiveTabs[0],
    [effectiveTabs, activeTabId],
  );
  const activeTabWidgets = useMemo(
    () => new Set(activeTab?.widgets || ALL_FOCUS_WIDGET_IDS),
    [activeTab],
  );

  const handleChangeTabs = (nextTabs: DashboardTab[]) => {
    void updateSettings({ dashboard_tabs: nextTabs });
  };

  const handleMoveWidgetToTab = (widgetId: string, targetTabId: string) => {
    const next = effectiveTabs.map((t) => {
      const filtered = t.widgets.filter((w) => w !== widgetId);
      if (t.id === targetTabId) {
        return { ...t, widgets: [...filtered, widgetId] };
      }
      return { ...t, widgets: filtered };
    });
    void updateSettings({ dashboard_tabs: next });
    setSaveNotice(`Widget déplacé vers l'onglet « ${next.find((t) => t.id === targetTabId)?.name || ''} ».`);
    window.setTimeout(() => setSaveNotice(null), 2500);
  };

  const renderWidgetMoveChip = (widgetId: string) => {
    if (!editMode || effectiveTabs.length < 2) return null;
    return (
      <span
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.setData('application/x-pulseglass-widget', widgetId);
          e.dataTransfer.effectAllowed = 'move';
        }}
        title="Glisser sur un onglet en haut pour déplacer ce widget"
        className="no-drag inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/45 text-[10px] font-mono text-violet-200 cursor-grab active:cursor-grabbing"
      >
        ⇄ Onglet
      </span>
    );
  };
  const isPortrait = orientation === 'portrait';
  const activeBreakpoints = isPortrait ? FOCUS_PORTRAIT_BREAKPOINTS : FOCUS_BREAKPOINTS;
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 1080,
  );
  const [internalViewMode, setInternalViewMode] = useState<'fleet' | 'focus'>(getInitialViewMode);
  const viewMode = controlledViewMode ?? internalViewMode;
  const setViewMode = (mode: 'fleet' | 'focus') => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [range, setRange] = useState<'live' | '1h' | '24h' | '7d'>('live');
  const [history, setHistory] = useState<MetricHistoryPoint[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const editStartLayoutsRef = useRef<Layouts | null>(null);
  const breakpointRef = useRef<string>(
    typeof window !== 'undefined'
      ? resolveBreakpoint(window.innerWidth, activeBreakpoints)
      : 'lg',
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    breakpointRef.current = resolveBreakpoint(window.innerWidth, activeBreakpoints);
  }, [isPortrait, activeBreakpoints]);
  const dragSnapshotRef = useRef<Layout[] | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // ignore storage errors
    }
  }, [viewMode]);

  const activeSnap = snapshots[selectedNodeId] || Object.values(snapshots)[0];
  const livePts = liveSeries[activeSnap?.node_id || selectedNodeId] || [];

  useEffect(() => {
    if (viewMode !== 'focus' || range === 'live' || !activeSnap?.node_id) return;
    api
      .nodeHistory(activeSnap.node_id, range)
      .then((res) => setHistory(res.points || []))
      .catch(() => setHistory([]));
  }, [viewMode, range, activeSnap?.node_id]);

  const activeDefaultLayouts = isPortrait ? DEFAULT_PORTRAIT_LAYOUTS : DEFAULT_LAYOUTS;
  const savedLayouts = useMemo<Layouts>(() => {
    const bps = ['uw', 'lg', 'md', 'sm'] as const;
    if (isPortrait) {
      const savedPortrait = settings.layout?.focusGridPortrait as Record<string, unknown> | undefined;
      return extractBreakpointLayouts(savedPortrait, DEFAULT_PORTRAIT_LAYOUTS, bps);
    }
    return extractBreakpointLayouts(settings.layout, DEFAULT_LAYOUTS, bps);
  }, [settings.layout, isPortrait]);

  const [focusLayouts, setFocusLayouts] = useState<Layouts>(savedLayouts);

  useEffect(() => {
    if (editMode) {
      if (!editStartLayoutsRef.current) {
        editStartLayoutsRef.current = savedLayouts;
      }
    } else {
      editStartLayoutsRef.current = null;
      setFocusLayouts(savedLayouts);
    }
  }, [savedLayouts, editMode]);

  const hiddenSet = useMemo(() => new Set(settings.hidden_widgets || []), [settings.hidden_widgets]);

  const showNotice = (msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => setSaveNotice(null), 3000);
  };

  const persistFocusLayouts = async (nextLayouts: Layouts, noticeMsg?: string) => {
    setFocusLayouts(nextLayouts);
    setSaving(true);
    try {
      await saveLayoutPatch(
        isPortrait
          ? { focusGridPortrait: nextLayouts as unknown as Record<string, unknown> }
          : (nextLayouts as unknown as Record<string, unknown>),
      );
      if (noticeMsg) showNotice(noticeMsg);
    } catch {
      showNotice("Erreur lors de l'enregistrement de la disposition.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFocusLayouts = async () => {
    setSaving(true);
    try {
      await flushPendingSaves();
      editStartLayoutsRef.current = null;
      setEditMode(false);
      showNotice('Disposition enregistrée !');
    } catch {
      showNotice("Erreur lors de l'enregistrement de la disposition.");
    } finally {
      setSaving(false);
    }
  };

  const saveFocusRef = useRef(handleSaveFocusLayouts);
  saveFocusRef.current = handleSaveFocusLayouts;

  useEffect(() => {
    if (viewMode !== 'focus') return;
    registerEditSaveHandler(() => saveFocusRef.current());
    return () => registerEditSaveHandler(null);
  }, [viewMode, registerEditSaveHandler]);

  const switchViewMode = async (next: 'fleet' | 'focus') => {
    if (next === viewMode) return;
    if (editMode) {
      await finishEditMode();
    }
    setViewMode(next);
  };

  const handleCancelFocusEdit = async () => {
    const previous = editStartLayoutsRef.current;
    editStartLayoutsRef.current = null;
    if (previous) {
      await persistFocusLayouts(previous);
    } else {
      setFocusLayouts(savedLayouts);
    }
    setEditMode(false);
  };

  const handleResetFocusLayouts = () => {
    void persistFocusLayouts(activeDefaultLayouts, 'Disposition réinitialisée et enregistrée !');
  };

  const handleFocusDragStart = (layout: Layout[]) => {
    dragSnapshotRef.current = layout.map((it) => ({ ...it }));
    setIsDragging(true);
    setSwapTargetId(null);
  };

  const handleFocusDrag = (_layout: Layout[], _oldItem: Layout, newItem: Layout) => {
    const snap = dragSnapshotRef.current;
    if (!snap) return;
    const target = findSwapTarget(snap, newItem);
    setSwapTargetId(target ? target.i : null);
  };

  const handleFocusDragStop = (layout: Layout[], _oldItem: Layout, newItem: Layout) => {
    const snap = dragSnapshotRef.current;
    const activeBp = breakpointRef.current;
    dragSnapshotRef.current = null;
    setIsDragging(false);
    setSwapTargetId(null);
    if (!editMode) return;

    const target = snap ? findSwapTarget(snap, newItem) : null;
    const nextBpLayout = target && snap ? swapLayoutItems(snap, newItem.i, target.i) : layout;
    const nextLayouts = updateBreakpointLayout(focusLayouts, activeBp, nextBpLayout);
    void persistFocusLayouts(nextLayouts);
  };

  const handleFocusResizeStop = (layout: Layout[]) => {
    if (!editMode) return;
    const nextLayouts = updateBreakpointLayout(focusLayouts, breakpointRef.current, layout);
    void persistFocusLayouts(nextLayouts);
  };

  const focusTileClass = (id: string) =>
    `${editMode ? 'cursor-grab active:cursor-grabbing' : ''} ${
      swapTargetId === id
        ? 'ring-2 ring-cyan-400/80 rounded-2xl shadow-[0_0_25px_rgba(34,211,238,0.35)] transition-shadow'
        : ''
    }`;

  const chartData = useMemo(() => {
    const mult = settings.net_unit === 'bps' ? 8 / 1_000_000 : 1 / 1_048_576;
    if (range === 'live') {
      return {
        labels: livePts.map((p) => formatTimeShort(p.ts)),
        cpu: livePts.map((p) => Number(p.cpu.toFixed(1))),
        ram: livePts.map((p) => Number(p.ram.toFixed(1))),
        rx: livePts.map((p) => Number((p.rx * mult).toFixed(2))),
        tx: livePts.map((p) => Number((p.tx * mult).toFixed(2))),
      };
    }
    return {
      labels: history.map((p) =>
        new Date(p.timestamp * 1000).toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      ),
      cpu: history.map((p) => Number(p.cpu_percent.toFixed(1))),
      ram: history.map((p) => Number(p.ram_percent.toFixed(1))),
      rx: history.map((p) => Number((p.net_rx_bps * mult).toFixed(2))),
      tx: history.map((p) => Number((p.net_tx_bps * mult).toFixed(2))),
    };
  }, [range, livePts, history, settings.net_unit]);

  const netUnitLabel = settings.net_unit === 'bps' ? ' Mbps' : ' Mo/s';

  const portraitFocusRowHeight = useMemo(() => {
    if (!isPortrait) return 34;
    const bpLayout = focusLayouts[breakpointRef.current] || focusLayouts.lg || [];
    const maxRowEnd = bpLayout.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);
    if (maxRowEnd <= 0) return 34;
    const marginY = 12;
    const chromeHeight = 250;
    const available = Math.max(0, viewportHeight - chromeHeight);
    const computed = Math.floor((available - (maxRowEnd - 1) * marginY) / maxRowEnd);
    return Math.max(28, Math.min(50, computed));
  }, [isPortrait, focusLayouts, viewportHeight]);

  return (
    <div className="space-y-2.5">
      {/* View Mode Switcher + App Launcher trigger on the same row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-card">
          <button
            onClick={() => void switchViewMode('fleet')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              viewMode === 'fleet'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Vue Flotte (Tous)
          </button>
          <button
            onClick={() => void switchViewMode('focus')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              viewMode === 'focus'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Focus Serveur (Widgets)
          </button>
        </div>

        {viewMode === 'fleet' ? (
          !hiddenSet.has('app_launcher') && (
            <button
              type="button"
              onClick={() => setLauncherOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl glass-card border-cyan-400/35 hover:border-cyan-400/65 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-semibold text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.16)] transition-all"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-cyan-300" />
              <span>Lanceurs d&apos;applications</span>
              {(settings.launcher_apps || []).length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/25 border border-cyan-400/30 text-[10px] font-mono text-cyan-200 tabular-nums">
                  {(settings.launcher_apps || []).length}
                </span>
              )}
            </button>
          )
        ) : (
          <span className="text-[11px] font-mono text-slate-400">
            Focus : {activeSnap?.node_name || 'Local'}
          </span>
        )}
      </div>

      {viewMode === 'fleet' ? (
        <FleetView
          onNavigate={onNavigate}
          launcherOpen={launcherOpen}
          onCloseLauncher={() => setLauncherOpen(false)}
        />
      ) : (
        <div className="space-y-5">
          {saveNotice && (
            <div className="glass-card rounded-xl px-4 py-2.5 border-emerald-400/40 bg-emerald-500/10 text-xs text-emerald-200 flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          {editMode && (
            <div className="glass-card rounded-2xl px-4 py-3 border-cyan-400/40 bg-cyan-500/10 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-cyan-100">
                <span className="font-semibold">Mode édition actif</span>
                <span className="text-slate-300 ml-2 hidden sm:inline">
                  Glissez les tuiles pour les déplacer ou étirez leur coin inférieur droit pour les redimensionner.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetFocusLayouts}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Réinitialiser
                </button>
                <button
                  type="button"
                  onClick={() => void handleCancelFocusEdit()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-xs text-slate-300 hover:text-rose-200 transition-all disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveFocusLayouts()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-semibold text-emerald-200 transition-all disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Enregistrement...' : 'Terminer'}
                </button>
              </div>
            </div>
          )}
          <div
            className={`grid grid-cols-1 ${
              isPortrait
                ? 'gap-2.5 sm:grid-cols-2 lg:grid-cols-3'
                : 'gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 uw:grid-cols-6'
            }`}
          >
            {(nodes.length > 0 ? nodes : activeSnap ? [{
              id: activeSnap.node_id,
              name: activeSnap.node_name,
              hostname: activeSnap.hostname,
              ip_lan: activeSnap.network?.ip_lan || '',
              ip_wan: activeSnap.network?.ip_wan || '',
              os: activeSnap.platform,
              kernel: activeSnap.kernel,
              is_local: true,
              status: 'online' as const,
            }] : []).map((node) => {
              const snap = snapshots[node.id];
              const isSelected = node.id === (activeSnap?.node_id || selectedNodeId);
              return (
                <button
                  key={node.id}
                  onClick={() => setSelectedNodeId(node.id)}
                  className={`glass-card text-left rounded-2xl p-4 transition-all ${
                    isSelected ? 'ring-1 ring-cyan-400/60 shadow-[0_0_25px_rgba(34,211,238,0.14)]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-cyan-400 shrink-0">
                        <Server className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-white truncate">{node.name}</span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              node.status === 'online'
                                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                                : 'bg-rose-500'
                            }`}
                          />
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
                          {snap?.network?.ip_lan || node.ip_lan || '127.0.0.1'} · {snap?.platform || node.os || 'Linux'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      ↑ {formatUptime(snap?.uptime || 0)}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                      <div className="text-[10px] text-slate-400">CPU</div>
                      <div className="text-sm font-mono font-bold text-cyan-300 tabular-nums">
                        {snap ? `${snap.cpu_percent.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                      <div className="text-[10px] text-slate-400">RAM</div>
                      <div className="text-sm font-mono font-bold text-emerald-300 tabular-nums">
                        {snap ? `${snap.ram_percent.toFixed(1)}%` : '—'}
                      </div>
                      {snap && (
                        <div className="text-[9px] font-mono text-slate-400 tabular-nums truncate">
                          {formatBytes(snap.ram_used, 1)}/{formatBytes(snap.ram_total, 0)}
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                      <div className="text-[10px] text-slate-400 flex items-center justify-center gap-0.5">
                        <Thermometer className="w-2.5 h-2.5" /> Temp
                      </div>
                      <div className="text-sm font-mono font-bold text-amber-300 tabular-nums">
                        {snap ? formatTemp(snap.temp_celsius, settings.temp_unit) : '—'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                      <div className="text-[10px] text-slate-400">Load</div>
                      <div className="text-sm font-mono font-bold text-fuchsia-300 tabular-nums">
                        {snap ? snap.load_1.toFixed(2) : '—'}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <DashboardTabsBar
            tabs={effectiveTabs}
            activeTabId={activeTab?.id || 'main'}
            editMode={editMode}
            onSelectTab={setActiveTabId}
            onChangeTabs={handleChangeTabs}
            onMoveWidgetToTab={handleMoveWidgetToTab}
          />

          <ResponsiveGridLayout
            key={`${orientation}-${activeTab?.id || 'main'}`}
            className="layout -mx-2"
            layouts={focusLayouts}
            breakpoints={activeBreakpoints}
            cols={FOCUS_COLS}
            rowHeight={portraitFocusRowHeight}
            compactType={isDragging ? null : 'vertical'}
            allowOverlap={isDragging}
            isDraggable={editMode}
            isResizable={editMode}
            draggableCancel="button, a, input, select, textarea, .no-drag"
            onWidthChange={(containerWidth) => {
              breakpointRef.current = resolveBreakpoint(containerWidth, activeBreakpoints);
            }}
            onBreakpointChange={(bp) => {
              breakpointRef.current = bp;
            }}
            onDragStart={handleFocusDragStart}
            onDrag={handleFocusDrag}
            onDragStop={handleFocusDragStop}
            onResizeStop={handleFocusResizeStop}
            margin={isPortrait ? [12, 12] : [16, 16]}
          >
            {!hiddenSet.has('clock') && activeTabWidgets.has('clock') && (
              <div key="clock" className={focusTileClass('clock')}>
                <div className="relative h-full">
                  {editMode && effectiveTabs.length >= 2 && (
                    <div className="absolute top-1.5 right-8 z-30">{renderWidgetMoveChip('clock')}</div>
                  )}
                  <ClockWidget draggable={editMode} tileId="clock" />
                </div>
              </div>
            )}

            {!hiddenSet.has('weather') && activeTabWidgets.has('weather') && (
              <div key="weather" className={focusTileClass('weather')}>
                <div className="relative h-full">
                  {editMode && effectiveTabs.length >= 2 && (
                    <div className="absolute top-1.5 right-8 z-30">{renderWidgetMoveChip('weather')}</div>
                  )}
                  <WeatherWidget draggable={editMode} tileId="weather" />
                </div>
              </div>
            )}

            {!hiddenSet.has('cpu_ram') && activeTabWidgets.has('cpu_ram') && (
              <div key="cpu_ram" className={focusTileClass('cpu_ram')}>
                <GlassCard
                  tileId="cpu_ram"
                  title="Processeur & Mémoire"
                  subtitle={activeSnap?.cpu_model || 'En attente de télémétrie...'}
                  icon={<Cpu className="w-4 h-4" />}
                  draggable={editMode}
                  action={
                    <div className="flex items-center gap-1.5">
                      {renderWidgetMoveChip('cpu_ram')}
                      <div className="flex items-center gap-1 bg-white/5 rounded-lg p-0.5 border border-white/10">
                        {(['live', '1h', '24h', '7d'] as const).map((r) => (
                          <button
                            key={r}
                            onClick={() => setRange(r)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase transition-all ${
                              range === r
                                ? 'bg-cyan-500/25 text-cyan-200 font-semibold'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  }
                >
                  <AreaChart
                    labels={chartData.labels}
                    max={100}
                    unit="%"
                    series={[
                      { name: 'CPU %', data: chartData.cpu, color: '#22d3ee' },
                      { name: 'RAM %', data: chartData.ram, color: '#10b981' },
                    ]}
                  />
                </GlassCard>
              </div>
            )}

            {!hiddenSet.has('network') && activeTabWidgets.has('network') && (
              <div key="network" className={focusTileClass('network')}>
                <GlassCard
                  tileId="network"
                  title="Réseau & Latence"
                  subtitle={`LAN ${activeSnap?.network?.ip_lan || '—'} · WAN ${activeSnap?.network?.ip_wan || '—'}`}
                  icon={<Globe className="w-4 h-4" />}
                  draggable={editMode}
                  action={
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                      {renderWidgetMoveChip('network')}
                      <span className="inline-flex items-center gap-1 text-cyan-300">
                        <ArrowDown className="w-3 h-3" />
                        {formatNetRate(activeSnap?.network?.rx_bps || 0, settings.net_unit)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-fuchsia-300">
                        <ArrowUp className="w-3 h-3" />
                        {formatNetRate(activeSnap?.network?.tx_bps || 0, settings.net_unit)}
                      </span>
                    </div>
                  }
                >
                  <div className="flex flex-col h-full">
                    <div className="flex-1 min-h-0">
                      <AreaChart
                        labels={chartData.labels}
                        unit={netUnitLabel}
                        series={[
                          { name: 'Download', data: chartData.rx, color: '#22d3ee' },
                          { name: 'Upload', data: chartData.tx, color: '#ec4899' },
                        ]}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 mt-1 border-t border-white/5 text-[11px] font-mono tabular-nums">
                      <div className="text-slate-400">
                        GW:{' '}
                        <span className="text-slate-100">
                          {activeSnap?.network?.ping_gw_ms ? `${activeSnap.network.ping_gw_ms} ms` : '—'}
                        </span>
                      </div>
                      <div className="text-slate-400">
                        1.1.1.1:{' '}
                        <span className="text-emerald-300">
                          {activeSnap?.network?.ping_dns_ms ? `${activeSnap.network.ping_dns_ms} ms` : '—'}
                        </span>
                      </div>
                      <div className="text-slate-400 text-right">
                        Gigue:{' '}
                        <span className="text-amber-300">
                          {activeSnap?.network?.ping_jitter_ms
                            ? `±${activeSnap.network.ping_jitter_ms} ms`
                            : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                </GlassCard>
              </div>
            )}

            {!hiddenSet.has('storage') && activeTabWidgets.has('storage') && (
              <div key="storage" className={focusTileClass('storage')}>
                <GlassCard
                  tileId="storage"
                  title="Stockage"
                  subtitle={`${activeSnap?.disks?.length || 0} partition(s) détectée(s)`}
                  icon={<HardDrive className="w-4 h-4" />}
                  draggable={editMode}
                  action={renderWidgetMoveChip('storage')}
                >
                  <div className="space-y-3 overflow-y-auto max-h-full pr-1">
                    {(activeSnap?.disks || []).map((d) => (
                      <div key={d.device + d.mountpoint} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-slate-200 truncate" title={d.device}>
                            {d.mountpoint}{' '}
                            <span className="text-[10px] text-slate-400">({d.fstype})</span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
                            {formatBytes(d.used)} / {formatBytes(d.total)} ({d.used_percent.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(100, d.used_percent)}%`,
                              background:
                                d.used_percent > 85
                                  ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                                  : 'linear-gradient(90deg, #22d3ee, #10b981)',
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                          <span>
                            R: {formatBytes(d.read_bps)}/s · W: {formatBytes(d.write_bps)}/s
                          </span>
                          <span>SMART: {d.smart_status}</span>
                        </div>
                      </div>
                    ))}
                    {(!activeSnap?.disks || activeSnap.disks.length === 0) && (
                      <p className="text-xs text-slate-400">Aucun disque remonté.</p>
                    )}
                  </div>
                </GlassCard>
              </div>
            )}

            {!hiddenSet.has('docker') && activeTabWidgets.has('docker') && (
              <div key="docker" className={focusTileClass('docker')}>
                <GlassCard
                  tileId="docker"
                  title="Docker"
                  subtitle={
                    activeSnap?.docker?.available
                      ? `${activeSnap.docker.running} actifs / ${activeSnap.docker.total} total`
                      : 'Socket Docker non monté'
                  }
                  icon={<Box className="w-4 h-4" />}
                  draggable={editMode}
                  action={
                    <div className="flex items-center gap-1.5">
                      {renderWidgetMoveChip('docker')}
                      <button
                        onClick={() => onNavigate('docker')}
                        className="text-[11px] text-cyan-300 hover:text-cyan-200 transition-colors"
                      >
                        Voir tout →
                      </button>
                    </div>
                  }
                >
                  <div className="space-y-2 overflow-y-auto max-h-full pr-1">
                    {(activeSnap?.docker?.containers || []).slice(0, 6).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              c.state === 'running' ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                          <span className="font-medium text-slate-200 truncate">{c.name}</span>
                        </div>
                        <div className="flex items-center gap-2.5 font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                          <span className="text-cyan-300">{c.cpu_percent.toFixed(1)}%</span>
                          <span>{formatBytes(c.mem_usage, 0)}</span>
                        </div>
                      </div>
                    ))}
                    {(!activeSnap?.docker?.available || activeSnap.docker.total === 0) && (
                      <div className="text-xs text-slate-400 py-4 text-center">
                        Aucun conteneur détecté.
                      </div>
                    )}
                  </div>
                </GlassCard>
              </div>
            )}

            {(!hiddenSet.has('services') || !hiddenSet.has('ups')) && activeTabWidgets.has('services') && (
              <div key="services" className={focusTileClass('services')}>
                <GlassCard
                  tileId="services"
                  title={
                    !hiddenSet.has('services') && !hiddenSet.has('ups')
                      ? 'Services & Énergie'
                      : !hiddenSet.has('services')
                        ? 'Services'
                        : 'Onduleur (UPS)'
                  }
                  subtitle={
                    !hiddenSet.has('services')
                      ? `${services.filter((s) => s.up).length}/${services.length} services en ligne`
                      : activeSnap?.ups?.available
                        ? `${activeSnap.ups.status} · ${activeSnap.ups.battery_percent}%`
                        : 'Prêt (NUT / Plugin)'
                  }
                  icon={
                    !hiddenSet.has('services') ? (
                      <HeartPulse className="w-4 h-4" />
                    ) : (
                      <Zap className="w-4 h-4 text-amber-400" />
                    )
                  }
                  draggable={editMode}
                  action={
                    <div className="flex items-center gap-1.5">
                      {renderWidgetMoveChip('services')}
                      {!hiddenSet.has('services') && (
                        <button
                          onClick={() => onNavigate('services')}
                          className="text-[11px] text-cyan-300 hover:text-cyan-200 transition-colors"
                        >
                          Gérer →
                        </button>
                      )}
                    </div>
                  }
                >
                  <div className="space-y-3 overflow-y-auto max-h-full pr-1">
                    {!hiddenSet.has('services') && (
                      <>
                        {services.length > 0 && (
                          <div className="pb-2.5 border-b border-white/10">
                            <ServicesHealthTile services={services} onNavigate={onNavigate} compact />
                          </div>
                        )}
                        {services.map((svc) => (
                          <div
                            key={svc.id}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  svc.up ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-500'
                                }`}
                              />
                              <span className="text-slate-200 truncate">{svc.name}</span>
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-slate-400">
                              {svc.up ? `${svc.latency_ms} ms` : 'DOWN'}
                            </span>
                          </div>
                        ))}

                        {services.length === 0 && (
                          <p className="text-xs text-slate-400">
                            Ajoutez des sondes HTTP/TCP dans l&apos;onglet Services.
                          </p>
                        )}
                      </>
                    )}

                    {!hiddenSet.has('ups') && (
                      <div
                        className={`${
                          !hiddenSet.has('services') ? 'mt-3 pt-2.5 border-t border-white/10' : ''
                        } flex items-center justify-between text-xs`}
                      >
                        <div className="flex items-center gap-2 text-amber-300">
                          <Zap className="w-3.5 h-3.5" />
                          <span className="font-medium">Onduleur (UPS)</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {activeSnap?.ups?.available
                            ? `${activeSnap.ups.status} · ${activeSnap.ups.battery_percent}%`
                            : 'Prêt (NUT / Plugin)'}
                        </span>
                      </div>
                    )}
                  </div>
                </GlassCard>
              </div>
            )}
          </ResponsiveGridLayout>
        </div>
      )}
    </div>
  );
};
