import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart, type LineSeriesOption } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  type GridComponentOption,
  type LegendComponentOption,
  type TooltipComponentOption,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

type ECOption = echarts.ComposeOption<
  LineSeriesOption | GridComponentOption | LegendComponentOption | TooltipComponentOption
>;

export interface ChartSeries {
  name: string;
  data: number[];
  color: string;
}

export interface TimeChartSeries {
  name: string;
  data: [number, number][];
  color: string;
}

interface AreaChartProps {
  labels: string[];
  series: ChartSeries[];
  timeSeries?: TimeChartSeries[];
  smoothLive?: boolean;
  windowMs?: number;
  refreshMs?: number;
  unit?: string;
  max?: number;
  height?: number | string;
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const AreaChart: React.FC<AreaChartProps> = ({
  labels,
  series,
  timeSeries,
  smoothLive = false,
  windowMs = 60_000,
  refreshMs = 1000,
  unit = '%',
  max,
  height = '100%',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const prevSmoothModeRef = useRef<boolean | null>(null);
  const latestDataTsRef = useRef<number>(0);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
    chartRef.current = chart;

    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  // Update series data & axes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const useTimeAxis = Boolean(smoothLive && timeSeries);
    const modeChanged = prevSmoothModeRef.current !== null && prevSmoothModeRef.current !== useTimeAxis;
    prevSmoothModeRef.current = useTimeAxis;

    if (useTimeAxis && timeSeries) {
      let maxTs = 0;
      let totalPts = 0;
      for (const s of timeSeries) {
        if (s.data.length > 0) {
          totalPts = Math.max(totalPts, s.data.length);
          const last = s.data[s.data.length - 1][0];
          if (last > maxTs) maxTs = last;
        }
      }
      latestDataTsRef.current = maxTs;

      const now = Date.now();
      const lag = totalPts >= 2 ? Math.min(refreshMs * 1.15, 2500) : 0;
      const xMax = now - lag;
      const xMin = xMax - windowMs;

      const option: ECOption = {
        animation: false,
        grid: { top: 28, right: 14, bottom: 24, left: 42, containLabel: false },
        tooltip: {
          trigger: 'axis',
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          borderColor: 'rgba(255, 255, 255, 0.14)',
          textStyle: { color: '#f1f5f9', fontFamily: 'JetBrains Mono', fontSize: 11 },
          axisPointer: {
            type: 'line',
            lineStyle: { color: 'rgba(255,255,255,0.2)', type: 'dashed' },
          },
        },
        legend: {
          top: 0,
          right: 8,
          itemWidth: 10,
          itemHeight: 10,
          icon: 'circle',
          textStyle: { color: '#94a3b8', fontSize: 11, fontFamily: 'Inter' },
        },
        xAxis: {
          type: 'time',
          min: xMin,
          max: xMax,
          splitNumber: 5,
          axisLine: { lineStyle: { color: 'rgba(148,163,184,0.15)' } },
          axisLabel: {
            color: '#64748b',
            fontSize: 10,
            fontFamily: 'JetBrains Mono',
            formatter: (val: number) => formatClock(val),
          },
          axisTick: { show: false },
          splitLine: { show: false },
        },
        yAxis: {
          type: 'value',
          max: max,
          splitLine: { lineStyle: { color: 'rgba(148,163,184,0.08)' } },
          axisLabel: {
            color: '#64748b',
            fontSize: 10,
            fontFamily: 'JetBrains Mono',
            formatter: (val: number) => `${val}${unit}`,
          },
        },
        series: timeSeries.map((s) => ({
          id: s.name,
          name: s.name,
          type: 'line',
          smooth: 0.35,
          showSymbol: false,
          clip: true,
          data: s.data,
          lineStyle: {
            width: 2.2,
            color: s.color,
            shadowBlur: 10,
            shadowColor: s.color,
          },
          itemStyle: { color: s.color },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: `${s.color}44` },
              { offset: 1, color: `${s.color}02` },
            ]),
          },
        })),
      };

      if (modeChanged) {
        chart.setOption(option, true);
      } else {
        chart.setOption(option, { notMerge: false, replaceMerge: ['series'], lazyUpdate: true });
      }
      return;
    }

    const option: ECOption = {
      animation: true,
      animationDuration: 300,
      animationDurationUpdate: 350,
      animationEasingUpdate: 'linear',
      grid: { top: 28, right: 14, bottom: 24, left: 42, containLabel: false },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(15, 23, 42, 0.92)',
        borderColor: 'rgba(255, 255, 255, 0.14)',
        textStyle: { color: '#f1f5f9', fontFamily: 'JetBrains Mono', fontSize: 11 },
        axisPointer: {
          type: 'line',
          lineStyle: { color: 'rgba(255,255,255,0.2)', type: 'dashed' },
        },
      },
      legend: {
        top: 0,
        right: 8,
        itemWidth: 10,
        itemHeight: 10,
        icon: 'circle',
        textStyle: { color: '#94a3b8', fontSize: 11, fontFamily: 'Inter' },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: labels,
        axisLine: { lineStyle: { color: 'rgba(148,163,184,0.15)' } },
        axisLabel: { color: '#64748b', fontSize: 10, fontFamily: 'JetBrains Mono' },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        max: max,
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.08)' } },
        axisLabel: {
          color: '#64748b',
          fontSize: 10,
          fontFamily: 'JetBrains Mono',
          formatter: (val: number) => `${val}${unit}`,
        },
      },
      series: series.map((s) => ({
        id: s.name,
        name: s.name,
        type: 'line',
        smooth: 0.4,
        showSymbol: false,
        data: s.data,
        lineStyle: {
          width: 2.2,
          color: s.color,
          shadowBlur: 10,
          shadowColor: s.color,
        },
        itemStyle: { color: s.color },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: `${s.color}44` },
            { offset: 1, color: `${s.color}02` },
          ]),
        },
      })),
    };

    if (modeChanged) {
      chart.setOption(option, true);
    } else {
      chart.setOption(option, { notMerge: false, replaceMerge: ['series'], lazyUpdate: true });
    }
  }, [labels, series, timeSeries, smoothLive, windowMs, refreshMs, unit, max]);

  // Continuous 30fps smooth horizontal scrolling window in live mode
  useEffect(() => {
    if (!smoothLive || !timeSeries) return;
    let rafId = 0;
    let lastFrame = 0;

    const tick = (nowPerf: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.visibilityState === 'hidden') return;
      if (nowPerf - lastFrame < 33) return; // ~30 FPS fluid glide, low CPU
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
  }, [smoothLive, Boolean(timeSeries), windowMs, refreshMs]);

  return <div ref={containerRef} style={{ width: '100%', height, minHeight: 170 }} />;
};
