import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Box,
  Clock,
  CloudSun,
  Command,
  Cpu,
  Database,
  FileJson,
  HeartPulse,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Maximize2,
  Monitor,
  Palette,
  Plug,
  Search,
  Server,
  Settings,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMetrics } from '../context/MetricsContext';
import { useSettings } from '../context/SettingsContext';
import type { PageId, ThemeId } from '../types';

export interface SearchEntry {
  id: string;
  label: string;
  description: string;
  category: 'Navigation' | 'Commande' | 'Réglage' | 'Serveur' | 'Service';
  keywords: string[];
  icon: React.ReactNode;
  adminOnly?: boolean;
  action: () => void;
}

interface CommandSearchProps {
  onNavigate: (page: PageId) => void;
  onToggleKiosk?: () => void;
  onToggleNav?: () => void;
}

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const THEME_QUICK_ACTIONS: { id: ThemeId; name: string; keywords: string[] }[] = [
  { id: 'aurora', name: 'Thème Par défaut (Aurora)', keywords: ['theme', 'aurora', 'defaut', 'neon'] },
  { id: 'oled', name: 'Thème OLED Noir pur', keywords: ['theme', 'oled', 'noir', 'black', 'dark'] },
  { id: 'catppuccin-mocha', name: 'Thème Catppuccin Mocha', keywords: ['theme', 'catppuccin', 'mocha', 'pastel'] },
  { id: 'nord', name: 'Thème Nord', keywords: ['theme', 'nord', 'bleu', 'arctique'] },
  { id: 'tokyo-night', name: 'Thème Tokyo Night', keywords: ['theme', 'tokyo', 'night', 'nuit'] },
  { id: 'dracula', name: 'Thème Dracula', keywords: ['theme', 'dracula', 'violet', 'rose'] },
  { id: 'obsidian', name: 'Thème Obsidian Glass', keywords: ['theme', 'obsidian', 'carbone'] },
];

export const CommandSearch: React.FC<CommandSearchProps> = ({
  onNavigate,
  onToggleKiosk,
  onToggleNav,
}) => {
  const { isAdmin } = useAuth();
  const { nodes, services, setSelectedNodeId } = useMetrics();
  const {
    orientation,
    toggleOrientation,
    editMode,
    setEditMode,
    finishEditMode,
    saveSettingsNow,
  } = useSettings();

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  // Global shortcut: Ctrl+K / Cmd+K to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (window.innerWidth < 640) {
          setMobileOpen(true);
          window.setTimeout(() => mobileInputRef.current?.focus(), 30);
        } else {
          setOpen(true);
          inputRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const entries = useMemo<SearchEntry[]>(() => {
    const list: SearchEntry[] = [
      // Navigation
      {
        id: 'nav-overview',
        label: 'Vue Globale',
        description: 'Flotte, graphiques et widgets personnalisables',
        category: 'Navigation',
        keywords: ['accueil', 'home', 'overview', 'flotte', 'dashboard', 'widgets', 'horloge', 'meteo'],
        icon: <LayoutDashboard className="w-3.5 h-3.5" />,
        action: () => onNavigate('overview'),
      },
      {
        id: 'nav-detail',
        label: 'Serveur (Détail)',
        description: 'CPU par cœur, processus, réseau, disques, capteurs',
        category: 'Navigation',
        keywords: ['serveur', 'node', 'cpu', 'ram', 'processus', 'reseau', 'ping', 'disque', 'smart', 'temp'],
        icon: <Cpu className="w-3.5 h-3.5" />,
        action: () => onNavigate('detail'),
      },
      {
        id: 'nav-docker',
        label: 'Docker',
        description: 'Conteneurs actifs, CPU/RAM, ports et statuts',
        category: 'Navigation',
        keywords: ['docker', 'conteneur', 'container', 'image', 'ports'],
        icon: <Box className="w-3.5 h-3.5" />,
        action: () => onNavigate('docker'),
      },
      {
        id: 'nav-services',
        label: 'Services & Healthcheck',
        description: 'Sondes HTTP/TCP, édition, historique et disponibilité',
        category: 'Navigation',
        keywords: ['services', 'healthcheck', 'uptime', 'ping', 'latence', 'http', 'tcp', 'modifier', 'editer', 'sonde'],
        icon: <HeartPulse className="w-3.5 h-3.5" />,
        action: () => onNavigate('services'),
      },
      {
        id: 'nav-maintenance',
        label: 'Maintenance & Mises à jour OS',
        description: 'Paquets disponibles, sécurité et redémarrages SSH',
        category: 'Navigation',
        keywords: ['maintenance', 'updates', 'mises a jour', 'apt', 'ssh', 'reboot', 'securite', 'paquets'],
        icon: <Wrench className="w-3.5 h-3.5" />,
        action: () => onNavigate('maintenance'),
      },
      {
        id: 'nav-alerts',
        label: 'Alertes & Notifications',
        description: 'Canaux ntfy, Discord, Gotify, Telegram, Webhook et règles',
        category: 'Navigation',
        keywords: ['alertes', 'notifications', 'ntfy', 'discord', 'gotify', 'telegram', 'webhook', 'regle', 'seuil'],
        icon: <Bell className="w-3.5 h-3.5" />,
        action: () => onNavigate('alerts'),
      },
      {
        id: 'nav-settings',
        label: 'Paramètres',
        description: 'Thèmes, glassmorphism, lanceur, intégrations, sauvegardes',
        category: 'Navigation',
        keywords: ['parametres', 'reglages', 'settings', 'config', 'configuration'],
        icon: <Settings className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },

      // Quick Commands
      {
        id: 'cmd-kiosk',
        label: 'Basculer en Mode Kiosque',
        description: 'Plein écran sans barres (raccourci Alt+K)',
        category: 'Commande',
        keywords: ['kiosque', 'kiosk', 'plein ecran', 'fullscreen', 'alt+k', 'masquer'],
        icon: <Maximize2 className="w-3.5 h-3.5" />,
        action: () => onToggleKiosk?.(),
      },
      {
        id: 'cmd-orientation',
        label: orientation === 'portrait' ? 'Passer en mode Paysage' : 'Passer en mode Portrait',
        description: "Changer l'orientation d'affichage (Paysage / Portrait)",
        category: 'Commande',
        keywords: ['orientation', 'portrait', 'paysage', 'affichage', 'ecran', 'mode'],
        icon: <Monitor className="w-3.5 h-3.5" />,
        action: () => toggleOrientation(),
      },
      {
        id: 'cmd-edit-grid',
        label: editMode ? 'Terminer la disposition des tuiles' : 'Disposer / Éditer les widgets',
        description: 'Déplacer, redimensionner (1×1), onglets et glassmorphism par tuile',
        category: 'Commande',
        keywords: ['disposer', 'editer', 'edit', 'grille', 'grid', 'layout', 'widget', 'onglet', 'drag', 'deplacer', '1x1'],
        icon: <Lock className="w-3.5 h-3.5" />,
        adminOnly: true,
        action: () => {
          onNavigate('overview');
          if (editMode) {
            void finishEditMode();
          } else {
            setEditMode(true);
          }
        },
      },
      {
        id: 'cmd-toggle-nav',
        label: 'Afficher / Masquer la barre de navigation',
        description: 'Ouvrir ou fermer le menu horizontal des onglets',
        category: 'Commande',
        keywords: ['menu', 'navigation', 'onglets', 'sidebar', 'barre'],
        icon: <Command className="w-3.5 h-3.5" />,
        action: () => onToggleNav?.(),
      },

      // Settings shortcuts
      {
        id: 'set-appearance',
        label: 'Apparence & Thèmes',
        description: 'Par défaut, OLED, Catppuccin Mocha, Nord, Tokyo Night, Dracula',
        category: 'Réglage',
        keywords: ['apparence', 'theme', 'couleur', 'accent', 'logo', 'titre', 'fond', 'arriere-plan', 'image'],
        icon: <Palette className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-glass',
        label: 'Glassmorphism (Opacité & Flou)',
        description: 'Régler opacité du fond (0 %–100 %) et backdrop-blur global',
        category: 'Réglage',
        keywords: ['glassmorphism', 'opacite', 'transparence', 'flou', 'blur', 'carte', 'tuile'],
        icon: <Sparkles className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-weather',
        label: 'Météo & Ville',
        description: 'Configurer la ville affichée dans le widget Météo',
        category: 'Réglage',
        keywords: ['meteo', 'weather', 'ville', 'temperature', 'celsius', 'fahrenheit'],
        icon: <CloudSun className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-clock',
        label: 'Horloge & Date (Widget 1×1)',
        description: 'Afficher/masquer ou disposer le widget Horloge & Date',
        category: 'Réglage',
        keywords: ['horloge', 'date', 'heure', 'clock', 'widget', '1x1'],
        icon: <Clock className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-units',
        label: 'Unités, Rafraîchissement & Rétention',
        description: '°C/°F, bits/s vs octets/s, intervalle et rétention SQLite',
        category: 'Réglage',
        keywords: ['unites', 'celsius', 'fahrenheit', 'bps', 'debit', 'rafraichissement', 'retention', 'sqlite', 'jours'],
        icon: <Sliders className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-launcher',
        label: "Lanceur d'Applications",
        description: 'Ajouter, modifier et organiser vos raccourcis style Homarr',
        category: 'Réglage',
        keywords: ['lanceur', 'launcher', 'application', 'app', 'raccourci', 'homarr', 'icone'],
        icon: <LayoutGrid className="w-3.5 h-3.5" />,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-integrations',
        label: 'Intégrations API (50+ presets)',
        description: 'Jellyfin, Immich, *arr, Proxmox, AdGuard, qBittorrent, etc.',
        category: 'Réglage',
        keywords: [
          'integration', 'api', 'preset', 'jellyfin', 'immich', 'komga', 'plex', 'emby',
          'overseerr', 'jellyseerr', 'tautulli', 'radarr', 'sonarr', 'lidarr', 'prowlarr',
          'sabnzbd', 'nzbget', 'transmission', 'qbittorrent', 'adguard', 'pihole', 'npm',
          'traefik', 'glances', 'netdata', 'prometheus', 'grafana', 'uptime', 'tailscale',
          'opnsense', 'proxmox', 'pbs', 'portainer', 'syncthing', 'truenas', 'home assistant',
          'nextcloud', 'paperless', 'gitea', 'gitlab', 'github', 'authentik', 'cloudflare',
          'miniflux', 'gotify', 'linkding', 'changedetection', 'n8n', 'mealie', 'vikunja',
          'aes', 'cle api', 'token',
        ],
        icon: <Plug className="w-3.5 h-3.5" />,
        adminOnly: true,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-backups-sqlite',
        label: 'Sauvegardes automatiques SQLite',
        description: 'Rotation configurable et téléchargement des backups .db',
        category: 'Réglage',
        keywords: ['sauvegarde', 'backup', 'sqlite', 'rotation', 'automatique', 'vacuum', 'db'],
        icon: <Database className="w-3.5 h-3.5" />,
        adminOnly: true,
        action: () => onNavigate('settings'),
      },
      {
        id: 'set-export-json',
        label: 'Export / Import JSON Portable',
        description: 'Exporter la configuration avec intégrations chiffrées par phrase de passe',
        category: 'Réglage',
        keywords: ['export', 'import', 'json', 'portable', 'chiffre', 'phrase de passe', 'restaurer', 'sauvegarde'],
        icon: <FileJson className="w-3.5 h-3.5" />,
        adminOnly: true,
        action: () => onNavigate('settings'),
      },
    ];

    // Quick theme switch commands (admin only)
    for (const t of THEME_QUICK_ACTIONS) {
      list.push({
        id: `cmd-theme-${t.id}`,
        label: t.name,
        description: 'Appliquer ce thème immédiatement',
        category: 'Commande',
        keywords: t.keywords,
        icon: <Palette className="w-3.5 h-3.5" />,
        adminOnly: true,
        action: () => void saveSettingsNow({ theme: t.id }),
      });
    }

    // Dynamic servers
    for (const n of nodes) {
      list.push({
        id: `node-${n.id}`,
        label: n.name,
        description: `${n.status === 'online' ? 'En ligne' : 'Hors ligne'} · ${n.ip_lan || n.hostname || 'Serveur'}`,
        category: 'Serveur',
        keywords: [n.name, n.hostname || '', n.ip_lan || '', 'serveur', 'node'],
        icon: <Server className="w-3.5 h-3.5" />,
        action: () => {
          setSelectedNodeId(n.id);
          onNavigate('detail');
        },
      });
    }

    // Dynamic monitored services
    for (const s of services) {
      list.push({
        id: `svc-${s.id}`,
        label: s.name,
        description: `${s.up ? 'UP' : 'DOWN'} (${s.latency_ms} ms) · ${s.target}`,
        category: 'Service',
        keywords: [s.name, s.target, s.type, 'service', 'healthcheck'],
        icon: <HeartPulse className="w-3.5 h-3.5" />,
        action: () => onNavigate('services'),
      });
    }

    return list.filter((item) => !item.adminOnly || isAdmin);
  }, [
    isAdmin,
    nodes,
    services,
    orientation,
    editMode,
    onNavigate,
    onToggleKiosk,
    onToggleNav,
    toggleOrientation,
    setEditMode,
    finishEditMode,
    saveSettingsNow,
    setSelectedNodeId,
  ]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return entries.slice(0, 10);
    const terms = q.split(/\s+/).filter(Boolean);
    return entries
      .filter((entry) => {
        const haystack = normalize(
          `${entry.label} ${entry.description} ${entry.category} ${entry.keywords.join(' ')}`,
        );
        return terms.every((t) => haystack.includes(t));
      })
      .slice(0, 12);
  }, [entries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open, mobileOpen]);

  const runEntry = (entry: SearchEntry) => {
    setOpen(false);
    setMobileOpen(false);
    setQuery('');
    entry.action();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      runEntry(filtered[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setMobileOpen(false);
      inputRef.current?.blur();
    }
  };

  const categoryColor = (cat: SearchEntry['category']) => {
    switch (cat) {
      case 'Commande':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'Réglage':
        return 'bg-violet-500/15 text-violet-300 border-violet-500/30';
      case 'Serveur':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      case 'Service':
        return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
      default:
        return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    }
  };

  const renderResults = () => (
    <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
      {filtered.length === 0 ? (
        <div className="px-3 py-6 text-center text-xs text-slate-400">
          Aucun résultat pour « <span className="text-slate-200">{query}</span> »
        </div>
      ) : (
        filtered.map((entry, idx) => {
          const active = idx === activeIndex;
          return (
            <button
              key={entry.id}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => runEntry(entry)}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                active ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/[0.06]'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {entry.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium truncate">{entry.label}</div>
                <div className="text-[10px] text-slate-400 truncate">{entry.description}</div>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded-md border text-[9px] font-mono shrink-0 ${categoryColor(
                  entry.category,
                )}`}
              >
                {entry.category}
              </span>
            </button>
          );
        })
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative flex items-center">
      {/* Desktop inline search box */}
      <div className="hidden sm:flex items-center relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Rechercher commande, réglage..."
          className="glass-input rounded-xl pl-8 pr-12 py-1.5 text-xs w-44 md:w-52 lg:w-60 focus:w-64 lg:focus:w-72 transition-all placeholder:text-slate-500"
          aria-label="Rechercher une commande ou un réglage"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute right-2 text-slate-400 hover:text-white p-0.5"
            aria-label="Effacer la recherche"
          >
            <X className="w-3 h-3" />
          </button>
        ) : (
          <kbd className="hidden md:inline-flex items-center absolute right-2 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[9px] font-mono text-slate-400 pointer-events-none">
            Ctrl+K
          </kbd>
        )}
      </div>

      {/* Mobile trigger button */}
      <button
        type="button"
        onClick={() => {
          setMobileOpen(true);
          window.setTimeout(() => mobileInputRef.current?.focus(), 30);
        }}
        className="sm:hidden inline-flex items-center justify-center p-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-all"
        title="Rechercher une commande ou un réglage"
        aria-label="Rechercher"
      >
        <Search className="w-3.5 h-3.5" />
      </button>

      {/* Desktop dropdown results */}
      {open && (
        <div className="hidden sm:block absolute top-full right-0 mt-2 w-80 md:w-96 rounded-2xl bg-slate-950/95 backdrop-blur-2xl border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.65)] z-50 overflow-hidden">
          {renderResults()}
          <div className="flex items-center justify-between px-3 py-1.5 border-t border-white/10 text-[10px] text-slate-500 font-mono">
            <span>↑↓ naviguer · ↵ valider</span>
            <span>Échap fermer</span>
          </div>
        </div>
      )}

      {/* Mobile overlay modal */}
      {mobileOpen && (
        <div
          className="sm:hidden fixed inset-0 z-50 flex items-start justify-center pt-16 px-3 bg-black/70 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-slate-950/95 backdrop-blur-2xl border border-white/15 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/10">
              <Search className="w-4 h-4 text-cyan-400 shrink-0" />
              <input
                ref={mobileInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Rechercher commande, réglage..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderResults()}
          </div>
        </div>
      )}
    </div>
  );
};
