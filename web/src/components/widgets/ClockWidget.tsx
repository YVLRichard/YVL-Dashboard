import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { GlassCard } from '../GlassCard';

interface ClockWidgetProps {
  draggable?: boolean;
  tileId?: string;
}

export const ClockWidget: React.FC<ClockWidgetProps> = ({ draggable = false, tileId = 'clock' }) => {
  const [now, setNow] = useState(() => new Date());
  const boxRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 220, h: 120 });

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setDims({
          w: entry.contentRect.width,
          h: entry.contentRect.height,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isTiny = dims.w < 140 || dims.h < 95;
  const isCompact = dims.w < 210 || dims.h < 130;

  const hhmm = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const seconds = now.toLocaleTimeString('fr-FR', { second: '2-digit' });
  const shortDate = now.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  const fullDate = now.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <GlassCard
      tileId={tileId}
      draggable={draggable}
      compact={isTiny || isCompact}
      title={isTiny ? undefined : 'Horloge & Date'}
      icon={isTiny ? undefined : <Clock className="w-3.5 h-3.5" />}
      className="widget-container"
    >
      <div
        ref={boxRef}
        className="w-full h-full flex flex-col items-center justify-center text-center overflow-hidden select-none"
      >
        <div
          className={`font-mono font-bold tracking-tight text-white tabular-nums leading-none truncate max-w-full ${
            isTiny ? 'text-xl' : isCompact ? 'text-2xl sm:text-3xl' : 'text-4xl sm:text-5xl'
          }`}
        >
          <span>{hhmm}</span>
          {!isTiny && (
            <span className="text-cyan-400/90 text-[0.52em] align-baseline ml-1">
              :{seconds}
            </span>
          )}
        </div>
        <div
          className={`text-slate-300/90 capitalize truncate max-w-full ${
            isTiny ? 'text-[10px] mt-1' : isCompact ? 'text-xs mt-1.5' : 'text-sm mt-2'
          }`}
        >
          {isTiny || isCompact ? shortDate : fullDate}
        </div>
      </div>
    </GlassCard>
  );
};
