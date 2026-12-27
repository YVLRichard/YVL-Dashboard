import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Download,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Server,
  Smartphone,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMetrics } from '../context/MetricsContext';
import { useSettings } from '../context/SettingsContext';
import type { PageId } from '../types';
import { CommandSearch } from './CommandSearch';
import { ServerPickerModal } from './ServerPickerModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface HeaderProps {
  activePage: PageId;
  onNavigate?: (p: PageId) => void;
  navOpen?: boolean;
  onToggleNav?: () => void;
  onToggleKiosk?: () => void;
  hideServerSelector?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  onNavigate,
  navOpen = false,
  onToggleNav,
  onToggleKiosk,
  hideServerSelector = false,
}) => {
  const { username, isAdmin, ssoActive, logout } = useAuth();
  const { connected, nodes, snapshots, selectedNodeId, setSelectedNodeId } = useMetrics();
  const {
    settings,
    orientation,
    toggleOrientation,
    editMode,
    setEditMode,
    finishEditMode,
    flushPendingSaves,
  } = useSettings();
  const [now, setNow] = useState(() => new Date());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const currentNode = nodes.find((n) => n.id === selectedNodeId) || nodes[0];
  const supervisedCount = nodes.length || Object.keys(snapshots).length;

  return (
    <>
      <header
        className={`glass-card rounded-2xl flex items-center justify-between gap-2 sm:gap-3 ${
          orientation === 'portrait'
            ? 'px-3 py-1.5 sm:py-2 mb-2'
            : 'px-3 sm:px-4 py-2 sm:py-2.5 mb-2.5 sm:mb-3'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onToggleNav && (
            <button
              type="button"
              onClick={onToggleNav}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-all shrink-0 ${
                navOpen
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
              }`}
              title={
                navOpen
                  ? 'Fermer le panneau des onglets de navigation'
                  : 'Ouvrir le panneau des onglets de navigation'
              }
              aria-label={
                navOpen
                  ? 'Fermer le panneau des onglets de navigation'
                  : 'Ouvrir le panneau des onglets de navigation'
              }
            >
              {navOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
              <span className="hidden lg:inline">{navOpen ? 'Fermer' : 'Menu'}</span>
            </button>
          )}
          {settings.logo_url ? (
            <img
              src={settings.logo_url}
              alt="Logo"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center border border-white/15 shadow-lg shrink-0"
              style={{
                background: 'linear-gradient(135deg, var(--accent-color), rgba(99,102,241,0.75))',
              }}
            >
              <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-slate-950" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-lg font-bold tracking-tight text-white truncate">
                {settings.title || 'PulseGlass'}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-semibold uppercase tracking-wider border shrink-0 ${
                  connected
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    connected ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'
                  }`}
                />
                {connected ? 'LIVE' : 'OFF'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:flex items-center gap-1.5 truncate">
              <span>Infrastructure Monitoring &amp; Telemetry</span>
              {supervisedCount > 0 && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono text-[10px] text-slate-400/90 tabular-nums">
                    {supervisedCount} serveur{supervisedCount > 1 ? 's' : ''} supervisé{supervisedCount > 1 ? 's' : ''}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {!hideServerSelector && (
            <>
              {/* Mobile & Tablet tactile server picker trigger */}
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass-input text-xs font-medium max-w-[155px] sm:max-w-[210px] active:scale-95 transition-transform"
                title="Changer de serveur"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    !currentNode || currentNode.status === 'online' ? 'bg-emerald-400' : 'bg-rose-500'
                  }`}
                />
                <span className="truncate text-slate-100">
                  {currentNode?.name || 'Serveur local'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {/* Desktop select dropdown */}
              <div className="relative hidden lg:flex items-center">
                <Server className="w-3.5 h-3.5 text-cyan-400 absolute left-3 pointer-events-none" />
                <select
                  value={selectedNodeId}
                  onChange={(e) => setSelectedNodeId(e.target.value)}
                  className="glass-input rounded-xl pl-8 pr-7 py-1.5 text-xs font-medium appearance-none cursor-pointer"
                  title="Sélectionner un serveur"
                >
                  {nodes.length === 0 && <option value="local">Serveur local</option>}
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id} className="bg-slate-900 text-slate-100">
                      {n.name} {n.status === 'online' ? '●' : '○'}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* Global command & settings search */}
          {onNavigate && (
            <CommandSearch
              onNavigate={onNavigate}
              onToggleKiosk={onToggleKiosk}
              onToggleNav={onToggleNav}
            />
          )}

          {/* Landscape / Portrait display mode toggle */}
          <button
            type="button"
            onClick={() => {
              if (editMode) {
                void finishEditMode().then(() => toggleOrientation());
              } else {
                void flushPendingSaves().then(() => toggleOrientation());
              }
            }}
            className={`inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl text-xs font-medium border transition-all ${
              orientation === 'portrait'
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-[0_0_14px_rgba(34,211,238,0.2)] hover:bg-cyan-500/30'
                : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
            }`}
            title={
              orientation === 'portrait'
                ? 'Mode Portrait (1440×2560) actif — Cliquer pour passer en mode Paysage'
                : 'Mode Paysage actif — Cliquer pour optimiser en mode Portrait (1440×2560)'
            }
          >
            {orientation === 'portrait' ? (
              <Smartphone className="w-3.5 h-3.5" />
            ) : (
              <Monitor className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">
              {orientation === 'portrait' ? 'Portrait' : 'Paysage'}
            </span>
          </button>

          {activePage === 'overview' && isAdmin && (
            <button
              onClick={() => {
                if (editMode) {
                  void finishEditMode();
                } else {
                  setEditMode(true);
                }
              }}
              className={`inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl text-xs font-medium border transition-all ${
                editMode
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 shadow-[0_0_14px_rgba(16,185,129,0.22)] hover:bg-emerald-500/30'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
              }`}
              title={
                editMode
                  ? 'Enregistrer la disposition et verrouiller la grille'
                  : 'Modifier la disposition des tuiles'
              }
            >
              {editMode ? <Check className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{editMode ? 'Terminer' : 'Disposer'}</span>
            </button>
          )}

          <div className="hidden md:flex flex-col items-end px-3 py-1 rounded-xl bg-white/[0.03] border border-white/5">
            <span className="text-xs font-mono font-semibold text-slate-100 tabular-nums">
              {now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
            <span className="text-[10px] text-slate-400 capitalize">
              {now.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}
            </span>
          </div>

          {installPrompt && (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-500/30 transition-all"
              title="Installer l'application (PWA)"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Installer</span>
            </button>
          )}

          {!isAdmin && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-[10px] font-mono text-amber-200">
              Viewer
            </span>
          )}

          {!ssoActive && (
            <button
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-xl text-xs text-slate-300 bg-white/5 border border-white/10 hover:bg-rose-500/15 hover:text-rose-200 hover:border-rose-500/30 transition-all"
              title={`Déconnexion (${username})`}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{username}</span>
            </button>
          )}
        </div>
      </header>

      {!hideServerSelector && (
        <ServerPickerModal open={pickerOpen} onClose={() => setPickerOpen(false)} />
      )}
    </>
  );
};
