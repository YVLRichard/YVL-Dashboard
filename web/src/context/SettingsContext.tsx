import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AppSettings, DisplayOrientation } from '../types';
import { ACCENT_PALETTE } from '../utils/format';

const ORIENTATION_STORAGE_KEY = 'pulseglass.displayOrientation';

function getInitialOrientation(): DisplayOrientation {
  try {
    const stored = window.localStorage.getItem(ORIENTATION_STORAGE_KEY);
    if (stored === 'portrait' || stored === 'landscape') return stored;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.innerHeight > window.innerWidth) {
    return 'portrait';
  }
  return 'landscape';
}

const DEFAULT_SETTINGS: AppSettings = {
  title: 'PulseGlass',
  logo_url: '',
  theme: 'aurora',
  background_mode: 'gradient',
  background_url: '',
  background_animation: 'none',
  background_animation_opacity: 0.75,
  background_animation_color: '',
  background_animation_speed: 1,
  background_animation_density: 1,
  accent_color: 'cyan',
  card_blur: 18,
  card_opacity: 0.52,
  temp_unit: 'C',
  net_unit: 'bps',
  refresh_sec: 1,
  retention_days: 7,
  hidden_widgets: [],
  layout: {},
  launcher_apps: [],
  launcher_categories: [],
};

interface SettingsContextValue {
  settings: AppSettings;
  orientation: DisplayOrientation;
  setOrientation: (v: DisplayOrientation) => void;
  toggleOrientation: () => void;
  editMode: boolean;
  setEditMode: (v: boolean) => void;
  registerEditSaveHandler: (handler: (() => Promise<void>) | null) => void;
  finishEditMode: () => Promise<void>;
  updateSettings: (next: Partial<AppSettings>) => Promise<void>;
  saveSettingsNow: (next: Partial<AppSettings>) => Promise<void>;
  saveLayoutPatch: (
    layoutPatch: Record<string, unknown>,
    extraPatch?: Partial<AppSettings>,
  ) => Promise<void>;
  flushPendingSaves: () => Promise<void>;
  reloadSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ authenticated: boolean; children: React.ReactNode }> = ({
  authenticated,
  children,
}) => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [orientation, setOrientationState] = useState<DisplayOrientation>(getInitialOrientation);
  const [editMode, setEditModeState] = useState<boolean>(false);
  const latestRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const saveTimerRef = useRef<number | undefined>(undefined);
  const pendingFlushRef = useRef<boolean>(false);
  const mutationSeqRef = useRef<number>(0);
  const latestQueuedSeqRef = useRef<number>(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const editSaveHandlerRef = useRef<(() => Promise<void>) | null>(null);

  const setOrientation = useCallback((v: DisplayOrientation) => {
    setOrientationState(v);
    try {
      window.localStorage.setItem(ORIENTATION_STORAGE_KEY, v);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleOrientation = useCallback(() => {
    setOrientationState((prev) => {
      const next: DisplayOrientation = prev === 'portrait' ? 'landscape' : 'portrait';
      try {
        window.localStorage.setItem(ORIENTATION_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.orientation = orientation;
  }, [orientation]);

  const setEditMode = useCallback((v: boolean) => {
    setEditModeState(v);
  }, []);

  const registerEditSaveHandler = useCallback((handler: (() => Promise<void>) | null) => {
    editSaveHandlerRef.current = handler;
  }, []);

  const finishEditMode = useCallback(async () => {
    const handler = editSaveHandlerRef.current;
    if (handler) {
      await handler();
    } else {
      setEditModeState(false);
    }
  }, []);

  useEffect(() => {
    latestRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!authenticated) return;
    api
      .getSettings()
      .then((s) => {
        const merged = { ...DEFAULT_SETTINGS, ...s };
        latestRef.current = merged;
        setSettings(merged);
      })
      .catch(() => {});
  }, [authenticated]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme || 'aurora';
    root.style.setProperty('--card-blur', `${settings.card_blur}px`);
    root.style.setProperty('--card-opacity', String(settings.card_opacity));
    const accent = ACCENT_PALETTE[settings.accent_color] || ACCENT_PALETTE.cyan;
    root.style.setProperty('--accent-color', accent.hex);
    root.style.setProperty('--accent-glow', accent.glow);
    document.title = `${settings.title || 'PulseGlass'} — Server Monitoring`;
  }, [settings]);

  useEffect(() => {
    const flushPendingSave = () => {
      if (saveTimerRef.current !== undefined || pendingFlushRef.current) {
        if (saveTimerRef.current !== undefined) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = undefined;
        }
        pendingFlushRef.current = false;
        try {
          void fetch('/api/settings', {
            method: 'PUT',
            credentials: 'include',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(latestRef.current),
          });
        } catch {
          // ignore unload errors
        }
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };
    window.addEventListener('pagehide', flushPendingSave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushPendingSave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (saveTimerRef.current !== undefined) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const dispatchSave = useCallback((snapshot: AppSettings, seq: number): Promise<void> => {
    latestQueuedSeqRef.current = Math.max(latestQueuedSeqRef.current, seq);
    const task = saveQueueRef.current.then(async () => {
      // If a newer full-settings snapshot is already queued, skip sending the stale one.
      if (seq < latestQueuedSeqRef.current) return;
      const saved = await api.saveSettings(snapshot);
      if (mutationSeqRef.current === seq) {
        const synced = { ...DEFAULT_SETTINGS, ...saved };
        latestRef.current = synced;
        setSettings(synced);
      }
    });
    // Keep the queue alive even if a single request fails.
    saveQueueRef.current = task.catch(() => {});
    return task;
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const merged = { ...latestRef.current, ...patch };
      latestRef.current = merged;
      setSettings(merged);
      const seq = ++mutationSeqRef.current;
      pendingFlushRef.current = true;

      if (saveTimerRef.current !== undefined) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = undefined;
        pendingFlushRef.current = false;
        void dispatchSave(latestRef.current, mutationSeqRef.current).catch(() => {});
      }, 200);
      void seq;
    },
    [dispatchSave],
  );

  const saveSettingsNow = useCallback(
    async (patch: Partial<AppSettings>) => {
      const merged = { ...latestRef.current, ...patch };
      latestRef.current = merged;
      setSettings(merged);
      const seq = ++mutationSeqRef.current;
      pendingFlushRef.current = false;

      if (saveTimerRef.current !== undefined) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = undefined;
      }
      await dispatchSave(merged, seq);
    },
    [dispatchSave],
  );

  const saveLayoutPatch = useCallback(
    async (layoutPatch: Record<string, unknown>, extraPatch?: Partial<AppSettings>) => {
      const mergedLayout = {
        ...(latestRef.current.layout || {}),
        ...layoutPatch,
      };
      await saveSettingsNow({
        ...(extraPatch || {}),
        layout: mergedLayout,
      });
    },
    [saveSettingsNow],
  );

  const flushPendingSaves = useCallback(async () => {
    if (saveTimerRef.current !== undefined || pendingFlushRef.current) {
      if (saveTimerRef.current !== undefined) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = undefined;
      }
      pendingFlushRef.current = false;
      await dispatchSave(latestRef.current, mutationSeqRef.current);
      return;
    }
    await saveQueueRef.current;
  }, [dispatchSave]);

  const reloadSettings = useCallback(async () => {
    const s = await api.getSettings();
    const merged = { ...DEFAULT_SETTINGS, ...s };
    mutationSeqRef.current += 1;
    latestRef.current = merged;
    setSettings(merged);
  }, []);

  const value = useMemo(
    () => ({
      settings,
      orientation,
      setOrientation,
      toggleOrientation,
      editMode,
      setEditMode,
      registerEditSaveHandler,
      finishEditMode,
      updateSettings,
      saveSettingsNow,
      saveLayoutPatch,
      flushPendingSaves,
      reloadSettings,
    }),
    [
      settings,
      orientation,
      setOrientation,
      toggleOrientation,
      editMode,
      setEditMode,
      registerEditSaveHandler,
      finishEditMode,
      updateSettings,
      saveSettingsNow,
      saveLayoutPatch,
      flushPendingSaves,
      reloadSettings,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
