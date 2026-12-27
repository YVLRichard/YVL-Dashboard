import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { BackgroundAnimation } from './components/BackgroundAnimation';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MetricsProvider } from './context/MetricsContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { AlertsPage } from './pages/AlertsPage';
import { DockerPage } from './pages/DockerPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { OverviewPage } from './pages/OverviewPage';
import { ServerDetailPage } from './pages/ServerDetailPage';
import { ServicesPage } from './pages/ServicesPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatusPage } from './pages/StatusPage';
import type { PageId } from './types';

const VALID_PAGES: readonly PageId[] = [
  'overview',
  'detail',
  'docker',
  'services',
  'maintenance',
  'alerts',
  'settings',
];
const ACTIVE_PAGE_STORAGE_KEY = 'pulseglass.activePage';
const OVERVIEW_VIEW_MODE_KEY = 'pulseglass.overview.viewMode';

function getInitialOverviewViewMode(): 'fleet' | 'focus' {
  try {
    const stored = window.localStorage.getItem(OVERVIEW_VIEW_MODE_KEY);
    if (stored === 'fleet' || stored === 'focus') return stored;
  } catch {
    // ignore storage errors
  }
  return 'fleet';
}

function isPageId(value: string | null): value is PageId {
  return value !== null && (VALID_PAGES as readonly string[]).includes(value);
}

function getPageFromHash(): PageId | null {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return isPageId(raw) ? raw : null;
}

function getInitialPage(): PageId {
  const fromHash = getPageFromHash();
  if (fromHash) return fromHash;
  try {
    const stored = window.localStorage.getItem(ACTIVE_PAGE_STORAGE_KEY);
    if (isPageId(stored)) return stored;
  } catch {
    // ignore storage errors
  }
  return 'overview';
}

const THEME_SOLID_BG: Record<string, string> = {
  aurora: '#050816',
  obsidian: '#07080b',
  oled: '#000000',
  'catppuccin-mocha': '#11111b',
  nord: '#242933',
  'tokyo-night': '#16161e',
  dracula: '#1e1f29',
};

const BackgroundLayer: React.FC = () => {
  const { settings } = useSettings();
  const theme = settings.theme || 'aurora';
  const isObsidian = theme === 'obsidian';
  const solidHex = THEME_SOLID_BG[theme] || '#050816';
  const animationMode = settings.background_animation || 'none';

  const baseLayer = (() => {
    if (settings.background_mode === 'image' && settings.background_url) {
      return (
        <div className="fixed inset-0 -z-10 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover bg-center scale-105"
            style={{ backgroundImage: `url(${settings.background_url})` }}
          />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: solidHex, opacity: theme === 'oled' ? 0.88 : 0.72 }}
          />
        </div>
      );
    }

    if (settings.background_mode === 'solid' || theme === 'oled') {
      return <div className="fixed inset-0 -z-10" style={{ backgroundColor: solidHex }} />;
    }

    if (theme === 'catppuccin-mocha' || theme === 'nord' || theme === 'tokyo-night' || theme === 'dracula') {
      const orb1 =
        theme === 'catppuccin-mocha'
          ? 'rgba(203,166,247,0.16)'
          : theme === 'nord'
            ? 'rgba(136,192,208,0.16)'
            : theme === 'tokyo-night'
              ? 'rgba(122,162,247,0.16)'
              : 'rgba(189,147,249,0.16)';
      const orb2 =
        theme === 'catppuccin-mocha'
          ? 'rgba(137,180,250,0.12)'
          : theme === 'nord'
            ? 'rgba(129,161,193,0.12)'
            : theme === 'tokyo-night'
              ? 'rgba(187,154,247,0.12)'
              : 'rgba(255,121,198,0.12)';
      return (
        <div className="fixed inset-0 -z-10 overflow-hidden" style={{ backgroundColor: solidHex }}>
          <div
            className="absolute -top-1/3 -left-1/4 w-[65vw] h-[65vw] rounded-full blur-[140px]"
            style={{ backgroundColor: orb1 }}
          />
          <div
            className="absolute -bottom-1/3 -right-1/4 w-[60vw] h-[60vw] rounded-full blur-[140px]"
            style={{ backgroundColor: orb2 }}
          />
        </div>
      );
    }

    if (isObsidian) {
      return (
        <div className="fixed inset-0 -z-10 overflow-hidden bg-[#07080b]">
          <div className="absolute inset-0 obsidian-grid" />
          <div
            className="absolute -top-48 left-1/2 -translate-x-1/2 w-[90vw] max-w-[2400px] h-[440px] rounded-full blur-[140px] opacity-35"
            style={{
              background:
                'radial-gradient(circle, var(--accent-color) 0%, rgba(99,102,241,0.22) 45%, transparent 75%)',
            }}
          />
          <div className="absolute -bottom-56 right-0 w-[55vw] h-[420px] rounded-full bg-slate-400/[0.04] blur-[140px]" />
        </div>
      );
    }

    return (
      <div className="fixed inset-0 -z-10 overflow-hidden bg-[#050816]">
        <div className="absolute -top-1/3 -left-1/4 w-[70vw] h-[70vw] rounded-full bg-cyan-500/15 blur-[130px] animate-aurora" />
        <div
          className="absolute -bottom-1/3 -right-1/4 w-[65vw] h-[65vw] rounded-full bg-fuchsia-600/15 blur-[140px] animate-aurora"
          style={{ animationDelay: '-7s' }}
        />
        <div
          className="absolute top-1/4 left-1/3 w-[50vw] h-[50vw] rounded-full bg-emerald-500/10 blur-[130px] animate-aurora"
          style={{ animationDelay: '-13s' }}
        />
      </div>
    );
  })();

  return (
    <>
      {baseLayer}
      <BackgroundAnimation
        mode={animationMode}
        opacity={settings.background_animation_opacity ?? 0.75}
        color={settings.background_animation_color || ''}
        speed={settings.background_animation_speed ?? 1}
        density={settings.background_animation_density ?? 1}
      />
    </>
  );
};

const DashboardShell: React.FC = () => {
  const { orientation, editMode, finishEditMode, flushPendingSaves } = useSettings();
  const [activePage, setActivePage] = useState<PageId>(getInitialPage);
  const [overviewViewMode, setOverviewViewMode] = useState<'fleet' | 'focus'>(
    getInitialOverviewViewMode,
  );
  const [navOpen, setNavOpen] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);
  const isPortrait = orientation === 'portrait';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setKioskMode((prev) => !prev);
      } else if (e.key === 'Escape' && kioskMode) {
        setKioskMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kioskMode]);

  const handleSelectPage = useCallback(
    (page: PageId) => {
      if (page !== activePage) {
        if (editMode) {
          void finishEditMode();
        } else {
          void flushPendingSaves();
        }
      }
      setActivePage(page);
      try {
        window.localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, page);
      } catch {
        // ignore storage errors
      }
      const targetHash = `#${page}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    },
    [activePage, editMode, finishEditMode, flushPendingSaves],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, activePage);
    } catch {
      // ignore storage errors
    }
    const targetHash = `#${activePage}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [activePage]);

  useEffect(() => {
    const onHashChange = () => {
      const fromHash = getPageFromHash();
      if (fromHash) {
        setActivePage(fromHash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <div
      className={`min-h-screen w-full max-w-none mx-auto ${
        kioskMode
          ? 'p-2 sm:p-3'
          : isPortrait
            ? 'pt-2 px-2.5 sm:px-3 pb-20 md:pb-3'
            : 'pt-2.5 sm:pt-3 px-3 sm:px-4 uw:px-6 pb-24 md:pb-4'
      }`}
    >
      <BackgroundLayer />
      {kioskMode && (
        <button
          type="button"
          onClick={() => setKioskMode(false)}
          className="fixed top-2 right-2 z-50 px-2.5 py-1 rounded-xl bg-slate-950/80 border border-white/15 text-[11px] font-mono text-slate-300 opacity-20 hover:opacity-100 transition-opacity"
          title="Quitter le mode Kiosque (Alt+K ou Échap)"
        >
          Mode Kiosque · Alt+K
        </button>
      )}
      {!kioskMode && (
        <Header
          activePage={activePage}
          onNavigate={handleSelectPage}
          navOpen={navOpen}
          onToggleNav={() => setNavOpen((v) => !v)}
          onToggleKiosk={() => setKioskMode((v) => !v)}
          hideServerSelector={activePage === 'overview' && overviewViewMode === 'fleet'}
        />
      )}
      <div className="flex flex-col gap-2.5 sm:gap-3 items-start">
        {!kioskMode && (
          <Sidebar
            activePage={activePage}
            onSelect={handleSelectPage}
            open={navOpen}
            onClose={() => setNavOpen(false)}
          />
        )}
        <main className="flex-1 w-full min-w-0">
          {activePage === 'overview' && (
            <OverviewPage
              onNavigate={handleSelectPage}
              viewMode={overviewViewMode}
              onViewModeChange={setOverviewViewMode}
            />
          )}
          {activePage === 'detail' && <ServerDetailPage />}
          {activePage === 'docker' && <DockerPage />}
          {activePage === 'services' && <ServicesPage />}
          {activePage === 'maintenance' && <MaintenancePage />}
          {activePage === 'alerts' && <AlertsPage />}
          {activePage === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  );
};

const AppContent: React.FC = () => {
  const { loading, authenticated } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#050816] text-slate-400 text-sm font-mono">
        Initialisation de PulseGlass...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <SettingsProvider authenticated={false}>
        <BackgroundLayer />
        <AuthScreen />
      </SettingsProvider>
    );
  }

  return (
    <SettingsProvider authenticated={true}>
      <MetricsProvider authenticated={true}>
        <DashboardShell />
      </MetricsProvider>
    </SettingsProvider>
  );
};

export const App: React.FC = () => {
  if (window.location.pathname === '/status' || window.location.pathname === '/status/') {
    return <StatusPage />;
  }
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
};

export default App;
