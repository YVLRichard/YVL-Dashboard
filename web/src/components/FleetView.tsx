import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Responsive, WidthProvider, type Layout, type Layouts } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Box,
  Check,
  Cpu,
  Globe,
  HardDrive,
  HeartPulse,
  MemoryStick,
  RotateCcw,
  Save,
  Server,
  Thermometer,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { AppLauncherTile } from './AppLauncherTile';
import { GlassCard } from './GlassCard';
import { MaintenanceUpdatesTile } from './MaintenanceUpdatesTile';
import { ServicesHealthTile } from './ServicesHealthTile';
import { AreaChart, type ChartSeries, type TimeChartSeries } from './charts/AreaChart';
import { SparklineChart } from './charts/SparklineChart';
import { useMetrics } from '../context/MetricsContext';
import { useSettings } from '../context/SettingsContext';
import type { MetricHistoryPoint, NodeInfo, PageId } from '../types';
import { formatBytes, formatNetRate, formatTemp, formatTimeShort, formatUptime } from '../utils/format';
import { resolveBreakpoint, updateBreakpointLayout } from '../utils/gridSwap';

const FLEET_BREAKPOINTS = { uw: 2200, lg: 1100, md: 768, sm: 0 };
const FLEET_PORTRAIT_BREAKPOINTS = { uw: 2200, lg: 900, md: 680, sm: 0 };
const FLEET_COLS = { uw: 60, lg: 60, md: 12, sm: 6 };

const ResponsiveGridLayout = WidthProvider(Responsive);

const NODE_COLORS = ['#22d3ee', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#38bdf8'];

function buildDefaultLayouts(nodeIds: string[]): Layouts {
  // uw (21:9 3440x1440 ultrawide) uses 60 cols with panoramic single-screen density
  const uw: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 12, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 24, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 36, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 48, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 4, w: 22, h: 6, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 22, y: 4, w: 20, h: 6, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 42, y: 4, w: 18, h: 6, minW: 1, minH: 1 },
  ];

  let uwY = 10;
  const uwPerRow = nodeIds.length <= 3 ? Math.max(1, nodeIds.length) : 4;
  const uwServerW = Math.floor(60 / uwPerRow);
  nodeIds.forEach((id, idx) => {
    const col = idx % uwPerRow;
    const row = Math.floor(idx / uwPerRow);
    uw.push({
      i: `server_${id}`,
      x: col * uwServerW,
      y: uwY + row * 10,
      w: uwServerW,
      h: 10,
      minW: 1,
      minH: 1,
    });
  });
  uwY += Math.ceil(nodeIds.length / uwPerRow) * 10;

  uw.push(
    { i: 'chart_cpu', x: 0, y: uwY, w: 20, h: 9, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 20, y: uwY, w: 20, h: 9, minW: 1, minH: 1 },
    { i: 'chart_net', x: 40, y: uwY, w: 20, h: 9, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: uwY + 9, w: 30, h: 7, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 30, y: uwY + 9, w: 30, h: 7, minW: 1, minH: 1 },
  );

  // lg uses 60 cols (divisible by 5, 3, 2, 1) for perfectly aligned KPIs, servers, and charts
  const lg: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 12, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 24, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 36, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 48, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 4, w: 25, h: 6, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 25, y: 4, w: 20, h: 6, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 45, y: 4, w: 15, h: 6, minW: 1, minH: 1 },
  ];

  let curY = 10;
  nodeIds.forEach((id, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    lg.push({
      i: `server_${id}`,
      x: col * 20,
      y: curY + row * 10,
      w: 20,
      h: 10,
      minW: 1,
      minH: 1,
    });
  });
  const serverRowsLg = Math.ceil(nodeIds.length / 3);
  curY += serverRowsLg * 10;

  lg.push(
    { i: 'chart_cpu', x: 0, y: curY, w: 20, h: 9, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 20, y: curY, w: 20, h: 9, minW: 1, minH: 1 },
    { i: 'chart_net', x: 40, y: curY, w: 20, h: 9, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: curY + 9, w: 30, h: 8, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 30, y: curY + 9, w: 30, h: 8, minW: 1, minH: 1 },
  );

  // md uses 12 cols
  const md: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 4, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 8, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 0, y: 4, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 6, y: 4, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 8, w: 7, h: 6, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 7, y: 8, w: 5, h: 6, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 0, y: 14, w: 12, h: 5, minW: 1, minH: 1 },
  ];
  let mdY = 19;
  nodeIds.forEach((id, idx) => {
    md.push({
      i: `server_${id}`,
      x: (idx % 2) * 6,
      y: mdY + Math.floor(idx / 2) * 10,
      w: 6,
      h: 10,
      minW: 1,
      minH: 1,
    });
  });
  mdY += Math.ceil(nodeIds.length / 2) * 10;
  md.push(
    { i: 'chart_cpu', x: 0, y: mdY, w: 12, h: 8, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 0, y: mdY + 8, w: 12, h: 8, minW: 1, minH: 1 },
    { i: 'chart_net', x: 0, y: mdY + 16, w: 12, h: 8, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: mdY + 24, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 6, y: mdY + 24, w: 6, h: 8, minW: 1, minH: 1 },
  );

  // sm uses 6 cols (mobile)
  const sm: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 3, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 0, y: 4, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 3, y: 4, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 0, y: 8, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 12, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 0, y: 19, w: 6, h: 6, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 0, y: 25, w: 6, h: 5, minW: 1, minH: 1 },
  ];
  let smY = 30;
  nodeIds.forEach((id) => {
    sm.push({ i: `server_${id}`, x: 0, y: smY, w: 6, h: 10, minW: 1, minH: 1 });
    smY += 10;
  });
  sm.push(
    { i: 'chart_cpu', x: 0, y: smY, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 0, y: smY + 8, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'chart_net', x: 0, y: smY + 16, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: smY + 24, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 0, y: smY + 31, w: 6, h: 7, minW: 1, minH: 1 },
  );

  return { uw, lg, md, sm };
}

function buildPortraitLayouts(nodeIds: string[]): Layouts {
  // Portrait QHD (1440x2560) & FHD (1080x1920) optimized layouts:
  // 60-col precision grid fills the full portrait viewport with zero wasted margins
  const lg: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 12, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 24, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 36, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 48, y: 0, w: 12, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 4, w: 26, h: 7, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 26, y: 4, w: 20, h: 7, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 46, y: 4, w: 14, h: 7, minW: 1, minH: 1 },
  ];
  let curY = 11;
  const lgPerRow =
    nodeIds.length <= 1 ? 1 : nodeIds.length === 3 || nodeIds.length === 6 ? 3 : 2;
  const lgServerW = Math.floor(60 / lgPerRow);
  nodeIds.forEach((id, idx) => {
    lg.push({
      i: `server_${id}`,
      x: (idx % lgPerRow) * lgServerW,
      y: curY + Math.floor(idx / lgPerRow) * 11,
      w: lgServerW,
      h: 11,
      minW: 1,
      minH: 1,
    });
  });
  curY += Math.ceil(nodeIds.length / lgPerRow) * 11;
  lg.push(
    { i: 'chart_cpu', x: 0, y: curY, w: 30, h: 10, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 30, y: curY, w: 30, h: 10, minW: 1, minH: 1 },
    { i: 'chart_net', x: 0, y: curY + 10, w: 60, h: 9, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: curY + 19, w: 30, h: 9, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 30, y: curY + 19, w: 30, h: 9, minW: 1, minH: 1 },
  );

  const md: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 4, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 8, y: 0, w: 4, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 0, y: 4, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 6, y: 4, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 8, w: 12, h: 6, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 0, y: 14, w: 7, h: 5, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 7, y: 14, w: 5, h: 5, minW: 1, minH: 1 },
  ];
  let mdY = 19;
  nodeIds.forEach((id, idx) => {
    md.push({
      i: `server_${id}`,
      x: (idx % 2) * 6,
      y: mdY + Math.floor(idx / 2) * 10,
      w: 6,
      h: 10,
      minW: 1,
      minH: 1,
    });
  });
  mdY += Math.ceil(nodeIds.length / 2) * 10;
  md.push(
    { i: 'chart_cpu', x: 0, y: mdY, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 6, y: mdY, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'chart_net', x: 0, y: mdY + 7, w: 12, h: 7, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: mdY + 14, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 6, y: mdY + 14, w: 6, h: 7, minW: 1, minH: 1 },
  );

  const sm: Layout[] = [
    { i: 'kpi_online', x: 0, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_cpu', x: 3, y: 0, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_ram', x: 0, y: 4, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_storage', x: 3, y: 4, w: 3, h: 4, minW: 1, minH: 1 },
    { i: 'kpi_docker', x: 0, y: 8, w: 6, h: 4, minW: 1, minH: 1 },
    { i: 'services_health', x: 0, y: 12, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'maintenance_updates', x: 0, y: 19, w: 6, h: 6, minW: 1, minH: 1 },
    { i: 'ups_fleet', x: 0, y: 25, w: 6, h: 5, minW: 1, minH: 1 },
  ];
  let smY = 30;
  nodeIds.forEach((id) => {
    sm.push({ i: `server_${id}`, x: 0, y: smY, w: 6, h: 10, minW: 1, minH: 1 });
    smY += 10;
  });
  sm.push(
    { i: 'chart_cpu', x: 0, y: smY, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'chart_ram', x: 0, y: smY + 8, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'chart_net', x: 0, y: smY + 16, w: 6, h: 8, minW: 1, minH: 1 },
    { i: 'disks_fleet', x: 0, y: smY + 24, w: 6, h: 7, minW: 1, minH: 1 },
    { i: 'attention_fleet', x: 0, y: smY + 31, w: 6, h: 7, minW: 1, minH: 1 },
  );

  return { uw: lg.map((it) => ({ ...it })), lg, md, sm };
}

function mergeSavedLayouts(saved: Layouts | undefined, defaults: Layouts): Layouts {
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
        });
      } else {
        merged.push(defItem);
      }
    }
    // Keep only items that still exist
    result[bp] = merged.filter((item) => defIds.has(item.i));
  }
  return result;
}

interface FleetViewProps {
  onNavigate: (p: PageId) => void;
  launcherOpen?: boolean;
  onCloseLauncher?: () => void;
}

export const FleetView: React.FC<FleetViewProps> = ({
  onNavigate,
  launcherOpen = false,
  onCloseLauncher,
}) => {
  const { nodes, snapshots, liveSeries, services, setSelectedNodeId } = useMetrics();
  const {
    settings,
    orientation,
    editMode,
    setEditMode,
    registerEditSaveHandler,
    saveLayoutPatch,
    flushPendingSaves,
  } = useSettings();
  const isPortrait = orientation === 'portrait';
  const activeBreakpoints = isPortrait ? FLEET_PORTRAIT_BREAKPOINTS : FLEET_BREAKPOINTS;
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 1080,
  );
  const [range, setRange] = useState<'live' | '1h' | '24h' | '7d'>('live');
  const [histories, setHistories] = useState<Record<string, MetricHistoryPoint[]>>({});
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

  const hiddenSet = useMemo(() => new Set(settings.hidden_widgets || []), [settings.hidden_widgets]);
  const showCpuRam = !hiddenSet.has('cpu_ram');
  const showNetwork = !hiddenSet.has('network');
  const showStorage = !hiddenSet.has('storage');
  const showDocker = !hiddenSet.has('docker');
  const showServices = !hiddenSet.has('services');
  const showUps = !hiddenSet.has('ups');
  const showMaintenance = !hiddenSet.has('maintenance');
  const showAppLauncher = !hiddenSet.has('app_launcher');
  const showAttention = showDocker || showServices;

  // Build unified node list (fallback to snapshot keys if nodes API hasn't populated yet)
  const allNodes = useMemo<NodeInfo[]>(() => {
    if (nodes.length > 0) return nodes;
    return Object.values(snapshots).map((s) => ({
      id: s.node_id,
      name: s.node_name,
      hostname: s.hostname,
      ip_lan: s.network?.ip_lan || '',
      ip_wan: s.network?.ip_wan || '',
      os: s.platform,
      kernel: s.kernel,
      is_local: s.node_id === 'local',
      status: 'online' as const,
    }));
  }, [nodes, snapshots]);

  const nodeIdsKey = allNodes.map((n) => n.id).join(',');
  const defaultLayouts = useMemo(
    () =>
      isPortrait
        ? buildPortraitLayouts(allNodes.map((n) => n.id))
        : buildDefaultLayouts(allNodes.map((n) => n.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodeIdsKey, isPortrait],
  );

  const savedFleetGrid = (
    isPortrait ? settings.layout?.fleetGridPortrait : settings.layout?.fleetGrid
  ) as Layouts | undefined;
  const computedLayouts = useMemo(
    () => mergeSavedLayouts(savedFleetGrid, defaultLayouts),
    [savedFleetGrid, defaultLayouts],
  );
  const [layouts, setLayouts] = useState<Layouts>(computedLayouts);

  useEffect(() => {
    if (editMode) {
      if (!editStartLayoutsRef.current) {
        editStartLayoutsRef.current = computedLayouts;
      }
    } else {
      editStartLayoutsRef.current = null;
      setLayouts(computedLayouts);
    }
  }, [computedLayouts, editMode]);

  const showNotice = (msg: string) => {
    setSaveNotice(msg);
    window.setTimeout(() => setSaveNotice(null), 3000);
  };

  const persistFleetLayouts = async (nextLayouts: Layouts, noticeMsg?: string) => {
    setLayouts(nextLayouts);
    setSaving(true);
    try {
      const gridKey = isPortrait ? 'fleetGridPortrait' : 'fleetGrid';
      await saveLayoutPatch({
        [gridKey]: nextLayouts as unknown as Record<string, unknown>,
      });
      if (noticeMsg) showNotice(noticeMsg);
    } catch {
      showNotice("Erreur lors de l'enregistrement de la disposition.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFleetGrid = async () => {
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

  const saveFleetRef = useRef(handleSaveFleetGrid);
  saveFleetRef.current = handleSaveFleetGrid;

  useEffect(() => {
    registerEditSaveHandler(() => saveFleetRef.current());
    return () => registerEditSaveHandler(null);
  }, [registerEditSaveHandler]);

  const handleCancelFleetEdit = async () => {
    const previous = editStartLayoutsRef.current;
    editStartLayoutsRef.current = null;
    if (previous) {
      await persistFleetLayouts(previous);
    } else {
      setLayouts(computedLayouts);
    }
    setEditMode(false);
  };

  const handleDragStop = (layout: Layout[]) => {
    if (!editMode) return;
    const nextLayouts = updateBreakpointLayout(layouts, breakpointRef.current, layout);
    void persistFleetLayouts(nextLayouts);
  };

  const handleResizeStop = (layout: Layout[]) => {
    if (!editMode) return;
    const nextLayouts = updateBreakpointLayout(layouts, breakpointRef.current, layout);
    void persistFleetLayouts(nextLayouts);
  };

  const resetFleetGrid = () => {
    void persistFleetLayouts(defaultLayouts, 'Disposition réinitialisée et enregistrée !');
  };

  useEffect(() => {
    if (range === 'live' || allNodes.length === 0) return;
    let cancelled = false;
    Promise.all(
      allNodes.map((n) =>
        api
          .nodeHistory(n.id, range)
          .then((r) => [n.id, r.points || []] as const)
          .catch(() => [n.id, [] as MetricHistoryPoint[]] as const),
      ),
    ).then((entries) => {
      if (!cancelled) {
        setHistories(Object.fromEntries(entries));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [range, allNodes]);

  useEffect(() => {
    if (!launcherOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void flushPendingSaves().finally(() => onCloseLauncher?.());
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [launcherOpen, onCloseLauncher, flushPendingSaves]);

  // 1. Aggregated Fleet KPIs
  const fleet = useMemo(() => {
    let onlineCount = 0;
    let totalCores = 0;
    let weightedCpuSum = 0;
    let totalRamUsed = 0;
    let totalRam = 0;
    let totalDiskUsed = 0;
    let totalDisk = 0;
    let maxDisk = { percent: 0, mount: '', nodeName: '' };
    let dockerRunning = 0;
    let dockerTotal = 0;

    const allDisks: {
      nodeId: string;
      nodeName: string;
      mount: string;
      device: string;
      used: number;
      total: number;
      percent: number;
    }[] = [];

    const stoppedContainers: {
      nodeId: string;
      nodeName: string;
      name: string;
      image: string;
      status: string;
    }[] = [];

    for (const n of allNodes) {
      if (n.status === 'online') onlineCount++;
      const snap = snapshots[n.id];
      if (!snap) continue;

      const cores = snap.cpu_cores || 1;
      totalCores += cores;
      weightedCpuSum += snap.cpu_percent * cores;

      totalRamUsed += snap.ram_used || 0;
      totalRam += snap.ram_total || 0;

      if (snap.docker?.available) {
        dockerRunning += snap.docker.running || 0;
        dockerTotal += snap.docker.total || 0;
        for (const c of snap.docker.containers || []) {
          if (c.state !== 'running') {
            stoppedContainers.push({
              nodeId: n.id,
              nodeName: n.name,
              name: c.name,
              image: c.image,
              status: c.status,
            });
          }
        }
      }

      for (const d of snap.disks || []) {
        totalDiskUsed += d.used || 0;
        totalDisk += d.total || 0;
        if (d.used_percent > maxDisk.percent) {
          maxDisk = { percent: d.used_percent, mount: d.mountpoint, nodeName: n.name };
        }
        allDisks.push({
          nodeId: n.id,
          nodeName: n.name,
          mount: d.mountpoint,
          device: d.device,
          used: d.used,
          total: d.total,
          percent: d.used_percent,
        });
      }
    }

    allDisks.sort((a, b) => b.percent - a.percent);

    return {
      onlineCount,
      totalNodes: allNodes.length,
      avgCpu: totalCores > 0 ? weightedCpuSum / totalCores : 0,
      totalCores,
      totalRamUsed,
      totalRam,
      ramPercent: totalRam > 0 ? (totalRamUsed / totalRam) * 100 : 0,
      totalDiskUsed,
      totalDisk,
      maxDisk,
      dockerRunning,
      dockerTotal,
      allDisks: allDisks.slice(0, 8),
      stoppedContainers: stoppedContainers.slice(0, 8),
    };
  }, [allNodes, snapshots]);

  // 2. Multi-server comparative chart series
  const comparative = useMemo(() => {
    const mult = settings.net_unit === 'bps' ? 8 / 1_000_000 : 1 / 1_048_576;
    const cpuSeries: ChartSeries[] = [];
    const ramSeries: ChartSeries[] = [];
    const netSeries: ChartSeries[] = [];
    const cpuTimeSeries: TimeChartSeries[] = [];
    const ramTimeSeries: TimeChartSeries[] = [];
    const netTimeSeries: TimeChartSeries[] = [];
    let labels: string[] = [];

    if (range === 'live') {
      let longest = 0;
      for (const n of allNodes) {
        const pts = liveSeries[n.id] || [];
        if (pts.length > longest) {
          longest = pts.length;
          labels = pts.map((p) => formatTimeShort(p.ts));
        }
      }
      allNodes.forEach((n, idx) => {
        const pts = liveSeries[n.id] || [];
        const color = NODE_COLORS[idx % NODE_COLORS.length];
        cpuSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => Number(p.cpu.toFixed(1))),
        });
        ramSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => Number(p.ram.toFixed(1))),
        });
        netSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => Number(((p.rx + p.tx) * mult).toFixed(2))),
        });
        cpuTimeSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => [p.tsMs, Number(p.cpu.toFixed(1))]),
        });
        ramTimeSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => [p.tsMs, Number(p.ram.toFixed(1))]),
        });
        netTimeSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => [p.tsMs, Number(((p.rx + p.tx) * mult).toFixed(2))]),
        });
      });
    } else {
      let longest = 0;
      for (const n of allNodes) {
        const pts = histories[n.id] || [];
        if (pts.length > longest) {
          longest = pts.length;
          labels = pts.map((p) =>
            new Date(p.timestamp * 1000).toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          );
        }
      }
      allNodes.forEach((n, idx) => {
        const pts = histories[n.id] || [];
        const color = NODE_COLORS[idx % NODE_COLORS.length];
        cpuSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => Number(p.cpu_percent.toFixed(1))),
        });
        ramSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => Number(p.ram_percent.toFixed(1))),
        });
        netSeries.push({
          name: n.name,
          color,
          data: pts.map((p) => Number(((p.net_rx_bps + p.net_tx_bps) * mult).toFixed(2))),
        });
      });
    }

    return {
      labels,
      cpuSeries,
      ramSeries,
      netSeries,
      cpuTimeSeries,
      ramTimeSeries,
      netTimeSeries,
    };
  }, [range, allNodes, liveSeries, histories, settings.net_unit]);

  const netUnitLabel = settings.net_unit === 'bps' ? ' Mbps' : ' Mo/s';
  const servicesUp = services.filter((s) => s.up).length;
  const downServices = useMemo(() => services.filter((s) => !s.up), [services]);
  const sortedServices = useMemo(
    () => [...services].sort((a, b) => Number(a.up) - Number(b.up)),
    [services],
  );
  const refreshMs = Math.max(500, Math.round((settings.refresh_sec || 1) * 1000));

  const fleetUps = useMemo(() => {
    return allNodes.map((n) => {
      const snap = snapshots[n.id];
      return {
        nodeId: n.id,
        nodeName: n.name,
        ups: snap?.ups,
      };
    });
  }, [allNodes, snapshots]);
  const upsAvailableCount = fleetUps.filter((u) => u.ups?.available).length;

  const inspectNode = (nodeId: string, page: PageId = 'detail') => {
    setSelectedNodeId(nodeId);
    onNavigate(page);
  };

  const tileClass = (_id: string) =>
    editMode ? 'cursor-grab active:cursor-grabbing' : '';

  const portraitGridRowHeight = useMemo(() => {
    if (!isPortrait) return 28;
    const bpLayout = layouts[breakpointRef.current] || layouts.lg || [];
    const maxRowEnd = bpLayout.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);
    if (maxRowEnd <= 0) return 32;
    const marginY = 12;
    const chromeHeight = 120;
    const available = Math.max(0, viewportHeight - chromeHeight);
    const computed = Math.floor((available - (maxRowEnd - 1) * marginY) / maxRowEnd);
    return Math.max(24, Math.min(48, computed));
  }, [isPortrait, layouts, viewportHeight]);

  return (
    <div className="space-y-2.5">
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
              onClick={resetFleetGrid}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Réinitialiser
            </button>
            <button
              type="button"
              onClick={() => void handleCancelFleetEdit()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-xs text-slate-300 hover:text-rose-200 transition-all disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              Annuler
            </button>
            <button
              type="button"
              onClick={() => void handleSaveFleetGrid()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-semibold text-emerald-200 transition-all disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Enregistrement...' : 'Terminer'}
            </button>
          </div>
        </div>
      )}

      <ResponsiveGridLayout
        key={orientation}
        className="layout"
        layouts={layouts}
        breakpoints={activeBreakpoints}
        cols={FLEET_COLS}
        rowHeight={portraitGridRowHeight}
        margin={[12, 12]}
        containerPadding={[0, 0]}
        compactType={null}
        allowOverlap={false}
        preventCollision={false}
        isDraggable={editMode}
        isResizable={editMode}
        draggableCancel="button, a, input, select, textarea, .no-drag"
        onWidthChange={(containerWidth) => {
          breakpointRef.current = resolveBreakpoint(containerWidth, activeBreakpoints);
        }}
        onBreakpointChange={(bp) => {
          breakpointRef.current = bp;
        }}
        onDragStop={handleDragStop}
        onResizeStop={handleResizeStop}
      >
        {/* KPI 1: Online Servers */}
        <div key="kpi_online" className={tileClass('kpi_online')}>
          <GlassCard className={isPortrait ? '!p-3.5' : '!p-4'}>
            <div className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Serveurs en ligne</span>
                <Server className="w-3.5 h-3.5 text-cyan-400" />
              </div>
              <div className="flex items-baseline gap-2 my-1">
                <span className="text-2xl font-mono font-bold text-white tabular-nums">
                  {fleet.onlineCount} / {fleet.totalNodes}
                </span>
                <span
                  className={`w-2 h-2 rounded-full ${
                    fleet.onlineCount === fleet.totalNodes && fleet.totalNodes > 0
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                      : 'bg-rose-500 animate-pulse'
                  }`}
                />
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {fleet.onlineCount === fleet.totalNodes ? 'Flotte opérationnelle' : 'Nœud(s) hors ligne'}
              </div>
            </div>
          </GlassCard>
        </div>

        {/* KPI 2: CPU Fleet */}
        <div key="kpi_cpu" className={tileClass('kpi_cpu')}>
          <GlassCard className={isPortrait ? '!p-3.5' : '!p-4'}>
            <div className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>CPU Flotte</span>
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              </div>
              <div className="text-2xl font-mono font-bold text-cyan-300 tabular-nums my-1">
                {fleet.avgCpu.toFixed(1)}%
              </div>
              <div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                    style={{ width: `${Math.min(100, fleet.avgCpu)}%` }}
                  />
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-1 tabular-nums">
                  {fleet.totalCores} cœurs cumulés
                </div>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* KPI 3: RAM Fleet */}
        <div key="kpi_ram" className={tileClass('kpi_ram')}>
          <GlassCard className={isPortrait ? '!p-3.5' : '!p-4'}>
            <div className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>RAM Flotte</span>
                <MemoryStick className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="text-2xl font-mono font-bold text-emerald-300 tabular-nums my-1">
                {fleet.ramPercent.toFixed(1)}%
              </div>
              <div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500"
                    style={{ width: `${Math.min(100, fleet.ramPercent)}%` }}
                  />
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-1 tabular-nums truncate">
                  {formatBytes(fleet.totalRamUsed, 1)} / {formatBytes(fleet.totalRam, 1)}
                </div>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* KPI 4: Storage Fleet */}
        <div key="kpi_storage" className={tileClass('kpi_storage')}>
          <GlassCard className={isPortrait ? '!p-3.5' : '!p-4'}>
            <div className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Stockage Flotte</span>
                <HardDrive className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-2xl font-mono font-bold text-amber-300 tabular-nums my-1">
                {fleet.maxDisk.percent > 0 ? `${fleet.maxDisk.percent.toFixed(0)}%` : '—'}
              </div>
              <div>
                <div className="text-[10px] font-mono text-slate-300 truncate">
                  Max: {fleet.maxDisk.nodeName || '—'} ({fleet.maxDisk.mount || '/'})
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums truncate">
                  {formatBytes(fleet.totalDiskUsed, 0)} / {formatBytes(fleet.totalDisk, 0)}
                </div>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* KPI 5: Docker & Services */}
        <div key="kpi_docker" className={tileClass('kpi_docker')}>
          <GlassCard className={isPortrait ? '!p-3.5' : '!p-4'}>
            <div className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Docker &amp; Services</span>
                <Box className="w-3.5 h-3.5 text-fuchsia-400" />
              </div>
              <div className="text-2xl font-mono font-bold text-fuchsia-300 tabular-nums my-1">
                {fleet.dockerRunning} / {fleet.dockerTotal}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                Conteneurs actifs · {servicesUp}/{services.length} sondes UP
              </div>
            </div>
          </GlassCard>
        </div>

        {/* Services Health Matrix Tile */}
        {showServices && (
          <div key="services_health" className={tileClass('services_health')}>
            <ServicesHealthTile services={services} onNavigate={onNavigate} draggable={editMode} />
          </div>
        )}

        {/* Maintenance Updates Tile */}
        {showMaintenance && (
          <div key="maintenance_updates" className={tileClass('maintenance_updates')}>
            <MaintenanceUpdatesTile onNavigate={onNavigate} draggable={editMode} />
          </div>
        )}

        {/* Fleet UPS / Energy Tile */}
        {showUps && (
          <div key="ups_fleet" className={tileClass('ups_fleet')}>
            <GlassCard
              title="Onduleurs (UPS)"
              subtitle={
                upsAvailableCount > 0
                  ? `${upsAvailableCount}/${fleetUps.length} serveur(s) protégé(s)`
                  : 'Prêt (NUT / Plugin)'
              }
              icon={<Zap className="w-4 h-4 text-amber-400" />}
              draggable={editMode}
            >
              <div className="space-y-2 overflow-y-auto max-h-full pr-1">
                {fleetUps.map(({ nodeId, nodeName, ups }) => (
                  <div
                    key={nodeId}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-200 truncate">{nodeName}</div>
                      {ups?.available && ups.model && (
                        <div className="text-[10px] text-slate-400 truncate">{ups.model}</div>
                      )}
                    </div>
                    {ups?.available ? (
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]">
                          {ups.status}
                        </span>
                        <span className="text-amber-300 font-semibold">
                          {ups.battery_percent.toFixed(0)}%
                        </span>
                        {ups.load_percent > 0 && (
                          <span className="text-slate-400">{ups.load_percent.toFixed(0)}% ch.</span>
                        )}
                      </div>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        Prêt (NUT)
                      </span>
                    )}
                  </div>
                ))}
                {fleetUps.length === 0 && (
                  <p className="text-xs text-slate-400">Aucun serveur détecté.</p>
                )}
              </div>
            </GlassCard>
          </div>
        )}

        {/* Independent Server Tiles */}
        {allNodes.map((node, idx) => {
          const snap = snapshots[node.id];
          const pts = liveSeries[node.id] || [];
          const color = NODE_COLORS[idx % NODE_COLORS.length];
          const topDisk = (snap?.disks || []).reduce(
            (max, d) => (d.used_percent > max.used_percent ? d : max),
            { used_percent: 0, mountpoint: '/', used: 0, total: 0 },
          );

          return (
            <div key={`server_${node.id}`} className={tileClass(`server_${node.id}`)}>
              <div
                className={`glass-card rounded-2xl flex flex-col justify-between h-full relative overflow-hidden ${
                  isPortrait ? 'p-3.5 gap-2' : 'p-4 sm:p-5 gap-3'
                }`}
              >
                <div
                  className="absolute top-0 left-0 right-0 h-[2px] opacity-80"
                  style={{ background: `linear-gradient(90deg, ${color}, transparent)` }}
                />

                {/* Header */}
                <div className="flex items-start justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0"
                      style={{ color }}
                    >
                      <Server className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-sm text-white truncate">{node.name}</h3>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono uppercase shrink-0 ${
                            node.status === 'online'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              node.status === 'online' ? 'bg-emerald-400' : 'bg-rose-400'
                            }`}
                          />
                          {node.status === 'online' ? 'UP' : 'OFF'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
                        {node.ip_lan || snap?.network?.ip_lan || '—'} ·{' '}
                        {node.os || snap?.platform || 'Linux'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => inspectNode(node.id, 'detail')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-all shrink-0"
                  >
                    Inspecter <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {/* Live Sparkline */}
                <div
                  className={`rounded-xl bg-slate-950/40 border border-white/5 px-2 pt-1.5 pb-1 ${
                    isPortrait ? 'flex-1 min-h-[76px] flex flex-col' : 'shrink-0'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-0.5 px-1 shrink-0">
                    <span>CPU &amp; RAM (Live)</span>
                    <span className="tabular-nums">↑ {formatUptime(snap?.uptime || 0)}</span>
                  </div>
                  <SparklineChart
                    cpuData={pts.map((p) => [p.tsMs, Number(p.cpu.toFixed(1))])}
                    ramData={pts.map((p) => [p.tsMs, Number(p.ram.toFixed(1))])}
                    accentColor={color}
                    refreshMs={refreshMs}
                    windowMs={60_000}
                    className={isPortrait ? 'w-full flex-1 min-h-[56px]' : 'w-full h-14'}
                  />
                </div>

                {/* CPU / RAM / Disk Bars */}
                <div className="space-y-2 text-xs shrink-0">
                  <div>
                    <div className="flex justify-between font-mono text-[11px] tabular-nums mb-1">
                      <span className="text-slate-400">
                        CPU ({snap?.cpu_cores || '—'}c · Load {snap ? snap.load_1.toFixed(2) : '—'})
                      </span>
                      <span className="font-semibold" style={{ color }}>
                        {snap ? `${snap.cpu_percent.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, snap?.cpu_percent || 0)}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between font-mono text-[11px] tabular-nums mb-1">
                      <span className="text-slate-400">
                        RAM ({snap ? `${formatBytes(snap.ram_used, 1)} / ${formatBytes(snap.ram_total, 1)}` : '—'})
                      </span>
                      <span className="font-semibold text-emerald-300">
                        {snap ? `${snap.ram_percent.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                        style={{ width: `${Math.min(100, snap?.ram_percent || 0)}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between font-mono text-[11px] tabular-nums mb-1">
                      <span className="text-slate-400 truncate">Disque ({topDisk.mountpoint})</span>
                      <span className="font-semibold text-amber-300">
                        {topDisk.used_percent > 0 ? `${topDisk.used_percent.toFixed(0)}%` : '—'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, topDisk.used_percent)}%`,
                          background:
                            topDisk.used_percent > 85
                              ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                              : 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Footer mini-stats */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px] font-mono tabular-nums shrink-0">
                  <div className="flex items-center gap-1 text-slate-300 truncate">
                    <Thermometer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{snap ? formatTemp(snap.temp_celsius, settings.temp_unit) : '—'}</span>
                  </div>
                  <div className="flex items-center gap-1 text-slate-300 truncate">
                    <ArrowDown className="w-3 h-3 text-cyan-400 shrink-0" />
                    <span className="truncate">
                      {snap ? formatNetRate(snap.network.rx_bps, settings.net_unit) : '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => inspectNode(node.id, 'docker')}
                    className="flex items-center justify-end gap-1 text-fuchsia-300 hover:text-fuchsia-200 transition-colors"
                  >
                    <Box className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {snap?.docker?.available ? `${snap.docker.running}/${snap.docker.total}` : '—'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Comparative Chart 1: CPU */}
        {showCpuRam && (
          <div key="chart_cpu" className={tileClass('chart_cpu')}>
            <GlassCard
              title="CPU Comparatif (Flotte)"
              subtitle="Superposition temps réel de tous les serveurs"
              icon={<Activity className="w-4 h-4" />}
              draggable={editMode}
              action={
                <div className="flex items-center gap-1 bg-white/5 rounded-lg p-0.5 border border-white/10">
                  {(['live', '1h', '24h', '7d'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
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
              }
            >
              <AreaChart
                labels={comparative.labels}
                series={comparative.cpuSeries}
                timeSeries={range === 'live' ? comparative.cpuTimeSeries : undefined}
                smoothLive={range === 'live'}
                refreshMs={refreshMs}
                windowMs={60_000}
                max={100}
                unit="%"
                height="100%"
              />
            </GlassCard>
          </div>
        )}

        {/* Comparative Chart 2: RAM */}
        {showCpuRam && (
          <div key="chart_ram" className={tileClass('chart_ram')}>
            <GlassCard
              title="RAM Comparatif (Flotte)"
              subtitle="Superposition temps réel de la mémoire par serveur"
              icon={<MemoryStick className="w-4 h-4 text-emerald-400" />}
              draggable={editMode}
              action={
                <div className="flex items-center gap-1 bg-white/5 rounded-lg p-0.5 border border-white/10">
                  {(['live', '1h', '24h', '7d'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase transition-all ${
                        range === r
                          ? 'bg-emerald-500/25 text-emerald-200 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              }
            >
              <AreaChart
                labels={comparative.labels}
                series={comparative.ramSeries}
                timeSeries={range === 'live' ? comparative.ramTimeSeries : undefined}
                smoothLive={range === 'live'}
                refreshMs={refreshMs}
                windowMs={60_000}
                max={100}
                unit="%"
                height="100%"
              />
            </GlassCard>
          </div>
        )}

        {/* Comparative Chart 2: Network */}
        {showNetwork && (
          <div key="chart_net" className={tileClass('chart_net')}>
            <GlassCard
              title="Trafic Réseau Comparatif (Flotte)"
              subtitle="Débit cumulé (Download + Upload) par serveur"
              icon={<Globe className="w-4 h-4" />}
              draggable={editMode}
            >
              <AreaChart
                labels={comparative.labels}
                series={comparative.netSeries}
                timeSeries={range === 'live' ? comparative.netTimeSeries : undefined}
                smoothLive={range === 'live'}
                refreshMs={refreshMs}
                windowMs={60_000}
                unit={netUnitLabel}
                height="100%"
              />
            </GlassCard>
          </div>
        )}

        {/* Attention 1: Top Disks */}
        {showStorage && (
          <div key="disks_fleet" className={tileClass('disks_fleet')}>
            <GlassCard
              title="Partitions les plus remplies (Flotte)"
              subtitle="Tous serveurs confondus, triées par taux d'occupation"
              icon={<HardDrive className="w-4 h-4" />}
              draggable={editMode}
            >
              <div className="space-y-3 overflow-y-auto max-h-full pr-1">
                {fleet.allDisks.map((d) => (
                  <div key={`${d.nodeId}-${d.device}-${d.mount}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] font-medium text-cyan-200 shrink-0">
                          {d.nodeName}
                        </span>
                        <span className="font-mono text-slate-200 truncate">{d.mount}</span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-300 shrink-0">
                        {formatBytes(d.used)} / {formatBytes(d.total)} ({d.percent.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, d.percent)}%`,
                          background:
                            d.percent > 85
                              ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                              : 'linear-gradient(90deg, #22d3ee, #10b981)',
                        }}
                      />
                    </div>
                  </div>
                ))}
                {fleet.allDisks.length === 0 && (
                  <p className="text-xs text-slate-400">Aucune partition remontée.</p>
                )}
              </div>
            </GlassCard>
          </div>
        )}

        {/* Attention 2: Services & Stopped Containers */}
        {showAttention && (
          <div key="attention_fleet" className={tileClass('attention_fleet')}>
            <GlassCard
              title={
                showDocker && showServices
                  ? 'Conteneurs & Sondes'
                  : showDocker
                    ? 'Conteneurs Docker'
                    : 'Sondes Services'
              }
              subtitle={
                showServices && downServices.length > 0
                  ? `${downServices.length} service${downServices.length > 1 ? 's' : ''} hors ligne${
                      showDocker && fleet.stoppedContainers.length > 0
                        ? ` · ${fleet.stoppedContainers.length} conteneur(s) arrêté(s)`
                        : ''
                    }`
                  : showDocker && fleet.stoppedContainers.length > 0
                    ? `${fleet.stoppedContainers.length} conteneur(s) Docker arrêté(s)`
                    : "Vue consolidée sur l'ensemble du parc"
              }
              icon={<HeartPulse className="w-4 h-4" />}
              draggable={editMode}
            >
              <div className="space-y-3 overflow-y-auto max-h-full pr-1">
                {showServices && downServices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('services')}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 transition-colors text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="font-semibold truncate">
                        {downServices.length} service{downServices.length > 1 ? 's' : ''} surveillé
                        {downServices.length > 1 ? 's' : ''} hors ligne
                      </span>
                    </span>
                    <span className="text-[10px] font-mono text-rose-300 shrink-0">
                      Voir Services →
                    </span>
                  </button>
                )}

                {showDocker && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      Conteneurs Docker arrêtés ({fleet.stoppedContainers.length})
                    </div>
                    {fleet.stoppedContainers.map((c) => (
                      <div
                        key={`${c.nodeId}-${c.name}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] text-amber-200 shrink-0">
                            {c.nodeName}
                          </span>
                          <span className="text-slate-200 truncate">{c.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">
                          {c.status}
                        </span>
                      </div>
                    ))}
                    {fleet.stoppedContainers.length === 0 && (
                      <p
                        className={`text-xs ${
                          fleet.dockerTotal === 0
                            ? 'text-slate-400'
                            : downServices.length > 0
                              ? 'text-slate-300'
                              : 'text-emerald-300/80'
                        }`}
                      >
                        {fleet.dockerTotal === 0
                          ? 'Aucun conteneur Docker détecté sur la flotte.'
                          : `Conteneurs Docker : tous actifs (${fleet.dockerRunning}/${fleet.dockerTotal}).`}
                      </p>
                    )}
                  </div>
                )}

                {showServices && (
                  <div className={`${showDocker ? 'pt-2.5 border-t border-white/10' : ''} space-y-1.5`}>
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span>Services HTTP / TCP</span>
                      <span
                        className={`font-mono text-[10px] ${
                          downServices.length > 0 ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {servicesUp}/{services.length} UP
                      </span>
                    </div>
                    {sortedServices.map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => onNavigate('services')}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-xs transition-colors text-left ${
                          svc.up
                            ? 'bg-white/[0.03] border-white/5 hover:bg-white/[0.06]'
                            : 'bg-rose-500/10 border-rose-500/35 hover:bg-rose-500/15'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              svc.up
                                ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                                : 'bg-rose-500 shadow-[0_0_6px_#f43f5e] animate-pulse'
                            }`}
                          />
                          <span className={`truncate ${svc.up ? 'text-slate-200' : 'text-rose-100 font-medium'}`}>
                            {svc.name}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            svc.up ? 'text-slate-400' : 'text-rose-300 font-semibold'
                          }`}
                        >
                          {svc.up ? `${svc.latency_ms} ms` : 'HORS LIGNE'}
                        </span>
                      </button>
                    ))}
                    {services.length === 0 && (
                      <p className="text-xs text-slate-500">Aucune sonde configurée.</p>
                    )}
                  </div>
                )}
              </div>
            </GlassCard>
          </div>
        )}
      </ResponsiveGridLayout>

      {/* Fullscreen App Launcher Overlay */}
      {launcherOpen &&
        showAppLauncher &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Lanceurs d'applications"
            className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-xl p-3 sm:p-5 flex flex-col"
          >
            <div className="w-full h-full flex-1 min-h-0">
              <AppLauncherTile
                apps={settings.launcher_apps || []}
                services={services}
                onNavigate={onNavigate}
                isPortrait={isPortrait}
                fullscreen
                onClose={onCloseLauncher}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
