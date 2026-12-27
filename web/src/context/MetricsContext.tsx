import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import type { MaintenanceEvent, MetricSnapshot, NodeInfo, ServiceStatus } from '../types';

export interface LivePoint {
  ts: number;
  tsMs: number;
  cpu: number;
  ram: number;
  rx: number;
  tx: number;
  temp: number;
  pingDns: number;
}

export interface MaintenanceLogLine {
  ts: string;
  nodeName: string;
  line: string;
  kind: string;
}

interface MetricsContextValue {
  connected: boolean;
  nodes: NodeInfo[];
  snapshots: Record<string, MetricSnapshot>;
  liveSeries: Record<string, LivePoint[]>;
  services: ServiceStatus[];
  selectedNodeId: string;
  setSelectedNodeId: (id: string) => void;
  refreshNodes: () => Promise<void>;
  maintenanceLogs: MaintenanceLogLine[];
  clearMaintenanceLogs: () => void;
  maintenanceTick: number;
}

interface MaintenanceContextValue {
  maintenanceLogs: MaintenanceLogLine[];
  clearMaintenanceLogs: () => void;
  maintenanceTick: number;
}

const MetricsContext = createContext<MetricsContextValue | null>(null);
const MaintenanceContext = createContext<MaintenanceContextValue | null>(null);

const MAX_LIVE_POINTS = 140;
const SELECTED_NODE_STORAGE_KEY = 'pulseglass.selectedNodeId';

function getInitialNodeId(): string {
  try {
    const stored = window.localStorage.getItem(SELECTED_NODE_STORAGE_KEY);
    if (stored && stored.trim()) return stored;
  } catch {
    // ignore storage errors
  }
  return 'local';
}

export const MetricsProvider: React.FC<{ authenticated: boolean; children: React.ReactNode }> = ({
  authenticated,
  children,
}) => {
  const [connected, setConnected] = useState(false);
  const [nodes, setNodes] = useState<NodeInfo[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, MetricSnapshot>>({});
  const [liveSeries, setLiveSeries] = useState<Record<string, LivePoint[]>>({});
  const [services, setServices] = useState<ServiceStatus[]>([]);
  const [selectedNodeId, setSelectedNodeIdState] = useState(getInitialNodeId);
  const [maintenanceLogs, setMaintenanceLogs] = useState<MaintenanceLogLine[]>([]);
  const [maintenanceTick, setMaintenanceTick] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  const setSelectedNodeId = useCallback((id: string) => {
    setSelectedNodeIdState(id);
    try {
      window.localStorage.setItem(SELECTED_NODE_STORAGE_KEY, id);
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearMaintenanceLogs = useCallback(() => {
    setMaintenanceLogs([]);
  }, []);

  const refreshNodes = useCallback(async () => {
    try {
      const res = await api.listNodes();
      setNodes(res.nodes);
      if (res.nodes.length > 0) {
        setSelectedNodeIdState((current) => {
          if (res.nodes.some((n) => n.id === current)) return current;
          const fallback = res.nodes.find((n) => n.id === 'local')?.id || res.nodes[0].id;
          try {
            window.localStorage.setItem(SELECTED_NODE_STORAGE_KEY, fallback);
          } catch {
            // ignore storage errors
          }
          return fallback;
        });
      }
      if (res.snapshots) {
        setSnapshots((prev) => ({ ...prev, ...res.snapshots }));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void refreshNodes();

    let stopped = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (stopped) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/metrics`);
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!stopped) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => ws.close();

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'init') {
            if (msg.snapshots) setSnapshots(msg.snapshots);
            if (msg.services) setServices(msg.services);
          } else if (msg.type === 'services' && msg.services) {
            setServices(msg.services);
          } else if (msg.type === 'maintenance' && msg.maintenance) {
            const ev: MaintenanceEvent = msg.maintenance;
            if (ev.line) {
              setMaintenanceLogs((prev) => [
                ...prev.slice(-250),
                {
                  ts: new Date().toLocaleTimeString('fr-FR'),
                  nodeName: ev.node_name || ev.node_id,
                  line: ev.line || '',
                  kind: ev.kind,
                },
              ]);
            }
            if (ev.kind === 'status' || ev.kind === 'done') {
              setMaintenanceTick((t) => t + 1);
            }
          } else if (msg.type === 'snapshot' && msg.snapshot) {
            const snap: MetricSnapshot = msg.snapshot;
            setSnapshots((prev) => ({ ...prev, [snap.node_id]: snap }));
            if (snap.services) setServices(snap.services);
            setLiveSeries((prev) => {
              const cur = prev[snap.node_id] || [];
              const nowMs = Date.now();
              const next: LivePoint[] = [
                ...cur.slice(-(MAX_LIVE_POINTS - 1)),
                {
                  ts: snap.timestamp,
                  tsMs: nowMs,
                  cpu: snap.cpu_percent,
                  ram: snap.ram_percent,
                  rx: snap.network?.rx_bps || 0,
                  tx: snap.network?.tx_bps || 0,
                  temp: snap.temp_celsius || 0,
                  pingDns: snap.network?.ping_dns_ms || 0,
                },
              ];
              return { ...prev, [snap.node_id]: next };
            });
          }
        } catch {
          // ignore
        }
      };
    };

    connect();
    const nodePoll = window.setInterval(refreshNodes, 15000);

    return () => {
      stopped = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(nodePoll);
      wsRef.current?.close();
    };
  }, [authenticated]);

  const metricsValue = useMemo(
    () => ({
      connected,
      nodes,
      snapshots,
      liveSeries,
      services,
      selectedNodeId,
      setSelectedNodeId,
      refreshNodes,
      maintenanceLogs,
      clearMaintenanceLogs,
      maintenanceTick,
    }),
    [
      connected,
      nodes,
      snapshots,
      liveSeries,
      services,
      selectedNodeId,
      setSelectedNodeId,
      refreshNodes,
      maintenanceLogs,
      clearMaintenanceLogs,
      maintenanceTick,
    ],
  );

  const maintenanceValue = useMemo(
    () => ({
      maintenanceLogs,
      clearMaintenanceLogs,
      maintenanceTick,
    }),
    [maintenanceLogs, clearMaintenanceLogs, maintenanceTick],
  );

  return (
    <MetricsContext.Provider value={metricsValue}>
      <MaintenanceContext.Provider value={maintenanceValue}>
        {children}
      </MaintenanceContext.Provider>
    </MetricsContext.Provider>
  );
};

export function useMetrics() {
  const ctx = useContext(MetricsContext);
  if (!ctx) throw new Error('useMetrics must be used inside MetricsProvider');
  return ctx;
}

export function useMaintenance() {
  const ctx = useContext(MaintenanceContext);
  if (!ctx) throw new Error('useMaintenance must be used inside MetricsProvider');
  return ctx;
}
