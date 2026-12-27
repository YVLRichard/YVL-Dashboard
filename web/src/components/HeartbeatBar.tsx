import React, { useState } from 'react';
import type { ServiceCheck } from '../types';

interface HeartbeatBarProps {
  beats: ServiceCheck[];
  maxBars?: number;
  size?: 'sm' | 'lg';
  showFooter?: boolean;
}

export const HeartbeatBar: React.FC<HeartbeatBarProps> = ({
  beats,
  maxBars = 50,
  size = 'lg',
  showFooter = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const visible = beats.slice(-maxBars);
  const emptyCount = Math.max(0, maxBars - visible.length);
  const slots: (ServiceCheck | null)[] = [
    ...Array<null>(emptyCount).fill(null),
    ...visible,
  ];

  const hovered = hoveredIdx !== null ? slots[hoveredIdx] : null;
  const barHeight = size === 'sm' ? 'h-5' : 'h-8';

  return (
    <div className="relative select-none">
      <div className="flex items-center gap-[3px] w-full">
        {slots.map((beat, idx) => {
          if (!beat) {
            return (
              <div
                key={`empty-${idx}`}
                className={`flex-1 ${barHeight} rounded-full bg-white/[0.06]`}
              />
            );
          }
          const isUp = beat.up;
          return (
            <div
              key={`${beat.checked_at}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex-1 ${barHeight} rounded-full transition-transform duration-150 hover:scale-y-125 cursor-pointer ${
                isUp
                  ? 'bg-emerald-400/90 hover:bg-emerald-300 shadow-[0_0_6px_rgba(52,211,153,0.35)]'
                  : 'bg-rose-500 hover:bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.5)]'
              }`}
            />
          );
        })}
      </div>

      {hovered && (
        <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-white/15 text-[11px] font-mono text-slate-200">
          <span
            className={`w-2 h-2 rounded-full ${
              hovered.up ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
          <span className={hovered.up ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>
            {hovered.up ? 'UP' : 'DOWN'}
          </span>
          <span className="text-slate-400">
            {new Date(hovered.checked_at * 1000).toLocaleString('fr-FR', {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </span>
          {hovered.up ? (
            <span className="text-cyan-300 tabular-nums">{hovered.latency_ms} ms</span>
          ) : (
            hovered.error && <span className="text-rose-300 truncate max-w-[320px]">{hovered.error}</span>
          )}
        </div>
      )}

      {showFooter && (
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-1.5">
          <span>
            {visible.length > 0
              ? new Date(visible[0].checked_at * 1000).toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '—'}
          </span>
          <span>Vérification toutes les 15s</span>
          <span>Maintenant</span>
        </div>
      )}
    </div>
  );
};
