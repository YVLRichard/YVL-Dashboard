import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  Sun,
  Wind,
} from 'lucide-react';
import { api } from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import type { WeatherResponse } from '../../types';
import { GlassCard } from '../GlassCard';

interface WeatherWidgetProps {
  draggable?: boolean;
  tileId?: string;
}

function weatherMeta(code: number, isDay: boolean) {
  if (code === 0) {
    return {
      label: 'Dégagé',
      Icon: isDay ? Sun : Moon,
      color: isDay ? 'text-amber-300' : 'text-indigo-300',
    };
  }
  if (code <= 3) {
    return { label: 'Nuageux', Icon: isDay ? CloudSun : Cloud, color: 'text-sky-300' };
  }
  if (code === 45 || code === 48) {
    return { label: 'Brouillard', Icon: CloudFog, color: 'text-slate-300' };
  }
  if (code >= 51 && code <= 57) {
    return { label: 'Bruine', Icon: CloudDrizzle, color: 'text-cyan-300' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Pluie', Icon: CloudRain, color: 'text-blue-400' };
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return { label: 'Neige', Icon: CloudSnow, color: 'text-cyan-100' };
  }
  if (code >= 95) {
    return { label: 'Orage', Icon: CloudLightning, color: 'text-amber-400' };
  }
  return { label: 'Variable', Icon: Cloud, color: 'text-slate-300' };
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({
  draggable = false,
  tileId = 'weather',
}) => {
  const { settings } = useSettings();
  const city = settings.weather_city || 'Paris';
  const unit = settings.temp_unit || 'C';
  const [data, setData] = useState<WeatherResponse | null>(null);
  const [error, setError] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 220, h: 120 });

  const loadWeather = useCallback(async () => {
    try {
      const res = await api.getWeather(city, unit);
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Météo indisponible');
    }
  }, [city, unit]);

  useEffect(() => {
    void loadWeather();
    const id = window.setInterval(() => void loadWeather(), 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [loadWeather]);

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
  const isCompact = dims.w < 220 || dims.h < 145;
  const showForecast = dims.w >= 260 && dims.h >= 175 && (data?.daily?.length || 0) > 1;

  const meta = data ? weatherMeta(data.weather_code, data.is_day) : null;
  const WeatherIcon = meta?.Icon || Cloud;

  return (
    <GlassCard
      tileId={tileId}
      draggable={draggable}
      compact={isTiny || isCompact}
      title={isTiny ? undefined : 'Météo'}
      subtitle={isTiny || isCompact ? undefined : data?.city || city}
      icon={isTiny ? undefined : <WeatherIcon className={`w-3.5 h-3.5 ${meta?.color || ''}`} />}
      className="widget-container"
    >
      <div
        ref={boxRef}
        className="w-full h-full flex flex-col justify-center overflow-hidden select-none"
      >
        {!data ? (
          <div className="text-center text-[11px] text-slate-400 truncate">
            {error || 'Chargement météo...'}
          </div>
        ) : isTiny ? (
          <div className="flex flex-col items-center justify-center text-center gap-0.5 overflow-hidden">
            <div className="flex items-center gap-1.5">
              <WeatherIcon className={`w-5 h-5 shrink-0 ${meta?.color}`} />
              <span className="text-lg font-mono font-bold text-white tabular-nums">
                {Math.round(data.temperature)}°
              </span>
            </div>
            <span className="text-[10px] text-slate-400 truncate max-w-full">{data.city}</span>
          </div>
        ) : (
          <div className="flex flex-col justify-between h-full gap-2 overflow-hidden">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <WeatherIcon
                  className={`${isCompact ? 'w-7 h-7' : 'w-10 h-10'} shrink-0 ${meta?.color}`}
                />
                <div className="min-w-0">
                  <div
                    className={`font-mono font-bold text-white tabular-nums leading-none ${
                      isCompact ? 'text-2xl' : 'text-3xl'
                    }`}
                  >
                    {Math.round(data.temperature)}°{data.unit}
                  </div>
                  <div className="text-[11px] text-slate-300 truncate mt-0.5">
                    {meta?.label}
                    {!isCompact && ` · Ressenti ${Math.round(data.apparent)}°`}
                  </div>
                </div>
              </div>
              {isCompact && (
                <div className="text-[10px] text-slate-400 flex items-center gap-0.5 truncate max-w-[90px]">
                  <MapPin className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{data.city}</span>
                </div>
              )}
            </div>

            {!isCompact && (
              <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono">
                <span className="inline-flex items-center gap-1">
                  <Droplets className="w-3 h-3 text-cyan-400" />
                  {data.humidity}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <Wind className="w-3 h-3 text-sky-400" />
                  {Math.round(data.wind_speed)} km/h
                </span>
              </div>
            )}

            {showForecast && (
              <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-white/10 text-[10px]">
                {data.daily.slice(1, 4).map((d) => {
                  const fm = weatherMeta(d.weather_code, true);
                  const DayIcon = fm.Icon;
                  const label = new Date(d.date + 'T12:00:00').toLocaleDateString('fr-FR', {
                    weekday: 'short',
                  });
                  return (
                    <div
                      key={d.date}
                      className="rounded-lg bg-white/[0.03] border border-white/5 px-1.5 py-1 flex flex-col items-center overflow-hidden"
                    >
                      <span className="text-slate-400 capitalize truncate">{label}</span>
                      <DayIcon className={`w-3.5 h-3.5 my-0.5 ${fm.color}`} />
                      <span className="font-mono text-slate-200 tabular-nums">
                        {Math.round(d.temp_max)}°/{Math.round(d.temp_min)}°
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </GlassCard>
  );
};
