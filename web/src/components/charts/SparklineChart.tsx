import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([LineChart, GridComponent, CanvasRenderer]);

interface SparklineChartProps {
  cpuData: [number, number][];
  ramData: [number, number][];
  accentColor?: string;
  refreshMs?: number;
  windowMs?: number;
  className?: string;
}

export const SparklineChart: React.FC<SparklineChartProps> = ({
  cpuData,
  ramData,
  accentColor = '#22d3ee',
  refreshMs = 1000,
  windowMs = 60_000,
  className = 'w-full h-14',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const latestDataTsRef = useRef<number>(0);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    let maxTs = 0;
    const totalPts = Math.max(cpuData.length, ramData.length);
    if (cpuData.length > 0) {
      maxTs = Math.max(maxTs, cpuData[cpuData.length - 1][0]);
    }
    if (ramData.length > 0) {
      maxTs = Math.max(maxTs, ramData[ramData.length - 1][0]);
    }
    latestDataTsRef.current = maxTs;

    const now = Date.now();
    const lag = totalPts >= 2 ? Math.min(refreshMs * 1.15, 2500) : 0;
    const xMax = now - lag;
    const xMin = xMax - windowMs;

    chart.setOption(
      {
        animation: false,
        grid: { top: 4, right: 2, bottom: 2, left: 2 },
        xAxis: {
          type: 'time',
          show: false,
          min: xMin,
          max: xMax,
        },
        yAxis: { type: 'value', show: false, min: 0, max: 100 },
        series: [
          {
            id: 'cpu',
            type: 'line',
            smooth: 0.35,
            showSymbol: false,
            clip: true,
            data: cpuData,
            lineStyle: { width: 1.8, color: accentColor },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: `${accentColor}40` },
                { offset: 1, color: `${accentColor}00` },
              ]),
            },
          },
          {
            id: 'ram',
            type: 'line',
            smooth: 0.35,
            showSymbol: false,
            clip: true,
            data: ramData,
            lineStyle: { width: 1.3, color: '#10b981', type: 'dashed' },
          },
        ],
      },
      { notMerge: false, replaceMerge: ['series'], lazyUpdate: true },
    );
  }, [cpuData, ramData, accentColor, refreshMs, windowMs]);

  // Continuous ~30fps smooth horizontal scrolling window matching AreaChart
  useEffect(() => {
    let rafId = 0;
    let lastFrame = 0;

    const tick = (nowPerf: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.visibilityState === 'hidden') return;
      if (nowPerf - lastFrame < 33) return;
      lastFrame = nowPerf;

      const chart = chartRef.current;
      if (!chart || latestDataTsRef.current === 0) return;

      const now = Date.now();
      const lag = Math.min(refreshMs * 1.15, 2500);
      const xMax = now - lag;
      const xMin = xMax - windowMs;

      chart.setOption(
        {
          xAxis: {
            min: xMin,
            max: xMax,
          },
        },
        { notMerge: false, lazyUpdate: true },
      );
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [refreshMs, windowMs]);

  return <div ref={ref} className={className} />;
};
