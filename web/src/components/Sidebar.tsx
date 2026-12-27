import React, { useState } from 'react';
import {
  Bell,
  Box,
  Cpu,
  HeartPulse,
  LayoutDashboard,
  MoreHorizontal,
  Settings,
  Wrench,
  X,
} from 'lucide-react';
import type { PageId } from '../types';

interface SidebarProps {
  activePage: PageId;
  onSelect: (p: PageId) => void;
  open: boolean;
  onClose: () => void;
}

const NAV_ITEMS: { id: PageId; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Vue Globale', shortLabel: 'Globale', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'detail', label: 'Serveur', shortLabel: 'Serveur', icon: <Cpu className="w-4 h-4" /> },
  { id: 'docker', label: 'Docker', shortLabel: 'Docker', icon: <Box className="w-4 h-4" /> },
  { id: 'services', label: 'Services', shortLabel: 'Services', icon: <HeartPulse className="w-4 h-4" /> },
  { id: 'maintenance', label: 'Maintenance', shortLabel: 'Mises à jour', icon: <Wrench className="w-4 h-4" /> },
  { id: 'alerts', label: 'Alertes', shortLabel: 'Alertes', icon: <Bell className="w-4 h-4" /> },
  { id: 'settings', label: 'Paramètres', shortLabel: 'Réglages', icon: <Settings className="w-4 h-4" /> },
];

const MOBILE_PRIMARY_IDS: PageId[] = ['overview', 'detail', 'services', 'docker'];
const MOBILE_MORE_IDS: PageId[] = ['maintenance', 'alerts', 'settings'];

export const Sidebar: React.FC<SidebarProps> = ({ activePage, onSelect, open, onClose }) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryItems = NAV_ITEMS.filter((i) => MOBILE_PRIMARY_IDS.includes(i.id));
  const moreItems = NAV_ITEMS.filter((i) => MOBILE_MORE_IDS.includes(i.id));
  const isMoreActive = MOBILE_MORE_IDS.includes(activePage);

  return (
    <>
      {/* Top horizontal navigation bar in both Landscape and Portrait modes — closed by default */}
      {open && (
        <nav className="hidden md:flex flex-row items-center justify-between glass-card rounded-2xl p-2 gap-1.5 w-full shrink-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center justify-between gap-2 px-2 py-1 shrink-0 border-r border-white/10 pr-2.5 mr-1">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Navigation
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
              title="Fermer le panneau de navigation"
              aria-label="Fermer le panneau de navigation"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-1 items-center justify-between gap-1.5 min-w-0">
            {NAV_ITEMS.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelect(item.id)}
                  className={`flex flex-1 items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'bg-white/12 text-white border border-white/15 shadow-inner'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] border border-transparent'
                  }`}
                  style={
                    active
                      ? {
                          boxShadow: 'inset 0 0 20px var(--accent-glow)',
                          borderColor: 'var(--accent-color)',
                        }
                      : undefined
                  }
                >
                  <span style={active ? { color: 'var(--accent-color)' } : undefined}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Mobile "More" Bottom Sheet */}
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-sm"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="glass-card w-full rounded-t-3xl p-4 pb-safe border-t border-white/15 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-2" />
            <div className="flex items-center justify-between px-1 pb-2 border-b border-white/10">
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Navigation
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 pt-1">
              {moreItems.map((item) => {
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      setMoreOpen(false);
                    }}
                    className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl text-sm font-medium border transition-all ${
                      active
                        ? 'bg-white/12 text-white border-white/25'
                        : 'bg-white/[0.03] text-slate-300 border-white/5 active:bg-white/10'
                    }`}
                    style={
                      active
                        ? {
                            boxShadow: 'inset 0 0 18px var(--accent-glow)',
                            borderColor: 'var(--accent-color)',
                          }
                        : undefined
                    }
                  >
                    <span style={active ? { color: 'var(--accent-color)' } : undefined}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 px-2.5 pt-2 pb-safe bg-slate-950/85 backdrop-blur-xl border-t border-white/10">
        <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          {primaryItems.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSelect(item.id);
                }}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl transition-all ${
                  active ? 'bg-white/10 text-white' : 'text-slate-400 active:text-slate-100'
                }`}
              >
                <span style={active ? { color: 'var(--accent-color)' } : undefined}>
                  {item.icon}
                </span>
                <span className="text-[10px] font-medium leading-none truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl transition-all ${
              isMoreActive || moreOpen ? 'bg-white/10 text-white' : 'text-slate-400 active:text-slate-100'
            }`}
          >
            <span style={isMoreActive || moreOpen ? { color: 'var(--accent-color)' } : undefined}>
              <MoreHorizontal className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-medium leading-none">Plus</span>
          </button>
        </div>
      </nav>
    </>
  );
};
