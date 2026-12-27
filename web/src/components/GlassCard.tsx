import React, { useState } from 'react';
import { GripVertical, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';

interface GlassCardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  draggable?: boolean;
  tileId?: string;
  compact?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  title,
  subtitle,
  icon,
  action,
  draggable = false,
  tileId,
  compact = false,
  className = '',
  children,
}) => {
  const { settings, updateSettings } = useSettings();
  const [glassOpen, setGlassOpen] = useState(false);

  const override = tileId ? settings.tile_styles?.[tileId] : undefined;
  const effectiveOpacity = override?.opacity ?? settings.card_opacity;
  const effectiveBlur = override?.blur ?? settings.card_blur;

  const customStyle: React.CSSProperties | undefined = override
    ? ({
        '--card-opacity': String(effectiveOpacity),
        '--card-blur': `${effectiveBlur}px`,
      } as React.CSSProperties)
    : undefined;

  const setTileGlass = (patch: { opacity?: number; blur?: number } | null) => {
    if (!tileId) return;
    const nextStyles = { ...(settings.tile_styles || {}) };
    if (patch === null) {
      delete nextStyles[tileId];
    } else {
      nextStyles[tileId] = {
        ...(nextStyles[tileId] || {}),
        ...patch,
      };
    }
    void updateSettings({ tile_styles: nextStyles });
  };

  return (
    <div
      style={customStyle}
      className={`glass-card relative rounded-2xl ${
        compact ? 'p-2.5 sm:p-3' : 'p-4 sm:p-5'
      } flex flex-col h-full overflow-hidden ${className}`}
    >
      {(title || icon || action || (draggable && tileId)) && (
        <div className="flex items-center justify-between gap-2 mb-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {draggable && (
              <span className="drag-handle cursor-grab active:cursor-grabbing text-slate-400 hover:text-white transition-colors shrink-0">
                <GripVertical className="w-4 h-4" />
              </span>
            )}
            {icon && (
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-cyan-400 shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="text-xs sm:text-sm font-semibold text-slate-100 tracking-tight truncate">
                  {title}
                </h3>
              )}
              {subtitle && <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {draggable && tileId && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setGlassOpen((v) => !v);
                }}
                title="Glassmorphism de cette tuile (opacité & flou)"
                className={`no-drag p-1.5 rounded-lg border text-[10px] transition-all ${
                  override || glassOpen
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
            {action}
          </div>
        </div>
      )}

      {draggable && tileId && glassOpen && (
        <div
          className="no-drag mb-2.5 p-2.5 rounded-xl bg-slate-950/90 border border-cyan-400/35 text-[11px] space-y-2 shrink-0 z-30"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-cyan-200">Glassmorphism tuile</span>
            <div className="flex items-center gap-1">
              {override && (
                <button
                  type="button"
                  onClick={() => setTileGlass(null)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-slate-300"
                  title="Réinitialiser sur les réglages globaux"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> Global
                </button>
              )}
              <button
                type="button"
                onClick={() => setGlassOpen(false)}
                className="text-slate-400 hover:text-white p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                <span>Opacité</span>
                <span className="font-mono text-slate-200">{Math.round(effectiveOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(effectiveOpacity * 100)}
                onChange={(e) => setTileGlass({ opacity: Number(e.target.value) / 100 })}
                className="w-full accent-cyan-400 h-1.5"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                <span>Flou</span>
                <span className="font-mono text-slate-200">{effectiveBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={effectiveBlur}
                onChange={(e) => setTileGlass({ blur: Number(e.target.value) })}
                className="w-full accent-cyan-400 h-1.5"
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
    </div>
  );
};
