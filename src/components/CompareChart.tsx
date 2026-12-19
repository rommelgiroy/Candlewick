import React, { useEffect, useRef, useState } from 'react';
import type { EquityPoint } from '../types/trading';
import { formatPct } from '../utils/storage';

export interface CompareSeries {
  id: string;
  name: string;
  color: string;
  points: EquityPoint[];
}

interface CompareChartProps {
  series: CompareSeries[];
  isDark: boolean;
}

export const CompareChart: React.FC<CompareChartProps> = ({ series, isDark }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 900, height: 320 });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 50 && rect.height > 50) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const maxLen = Math.max(0, ...series.map((s) => s.points.length));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || series.length === 0 || maxLen < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const w = size.width;
    const h = size.height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = isDark ? '#0f1623' : '#ffffff';
    const grid = isDark ? 'rgba(148,163,184,0.09)' : 'rgba(15,23,42,0.07)';
    const textMuted = isDark ? '#94a3b8' : '#64748b';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padLeft = 12;
    const padRight = 64;
    const padTop = 34;
    const padBottom = 26;
    const plotW = Math.max(40, w - padLeft - padRight);
    const plotH = Math.max(80, h - padTop - padBottom);

    let minR = 0;
    let maxR = 10;
    for (const s of series) {
      for (const p of s.points) {
        if (p.returnPct < minR) minR = p.returnPct;
        if (p.returnPct > maxR) maxR = p.returnPct;
      }
    }
    const pad = Math.max((maxR - minR) * 0.1, 4);
    minR -= pad;
    maxR += pad;

    const xAt = (i: number, len: number) => padLeft + (i / Math.max(1, len - 1)) * plotW;
    const yAt = (v: number) => padTop + ((maxR - v) / (maxR - minR)) * plotH;

    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = minR + ((maxR - minR) * k) / 4;
      const y = Math.round(yAt(v)) + 0.5;
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();
      ctx.fillStyle = textMuted;
      ctx.fillText(`${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, w - padRight + 8, y);
    }

    // Zero line
    if (minR < 0 && maxR > 0) {
      const zy = Math.round(yAt(0)) + 0.5;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(71,85,105,0.3)';
      ctx.beginPath();
      ctx.moveTo(padLeft, zy);
      ctx.lineTo(w - padRight, zy);
      ctx.stroke();
      ctx.restore();
    }

    for (const s of series) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.id === '__benchmark__' ? 1.5 : 2.1;
      if (s.id === '__benchmark__') {
        ctx.save();
        ctx.setLineDash([5, 4]);
      }
      ctx.beginPath();
      for (let i = 0; i < s.points.length; i++) {
        const x = xAt(i, s.points.length);
        const y = yAt(s.points[i].returnPct);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (s.id === '__benchmark__') {
        ctx.restore();
      }
    }

    // Date ticks
    const refPts = series[0].points;
    ctx.fillStyle = textMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const dCount = Math.min(7, Math.max(2, Math.floor(plotW / 130)));
    for (let k = 0; k <= dCount; k++) {
      const idx = Math.min(refPts.length - 1, Math.round((k / dCount) * (refPts.length - 1)));
      const x = xAt(idx, refPts.length);
      if (x < padLeft + 28 || x > w - padRight - 24) continue;
      ctx.fillText(refPts[idx].date.slice(0, 10), x, h - 18);
    }

    if (hoverIdx !== null && hoverIdx < maxLen) {
      const cx = Math.round(xAt(hoverIdx, maxLen)) + 0.5;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.45)' : 'rgba(71,85,105,0.45)';
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, h - padBottom);
      ctx.stroke();
      ctx.restore();
    }
  }, [series, size, isDark, hoverIdx, maxLen]);

  const idx = hoverIdx !== null && hoverIdx < maxLen ? hoverIdx : maxLen - 1;

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[280px] select-none">
      <div className="pointer-events-none absolute top-2 left-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums z-10">
        {series.map((s) => {
          const p = s.points[Math.min(idx, s.points.length - 1)];
          return (
            <span key={s.id} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.name}</span>
              <span className="text-slate-500 dark:text-slate-400">
                {p ? formatPct(p.returnPct, 2, true) : '—'}
              </span>
            </span>
          );
        })}
      </div>
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          if (maxLen < 2) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const plotW = Math.max(40, size.width - 76);
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 12) / plotW));
          setHoverIdx(Math.round(ratio * (maxLen - 1)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
        className="w-full h-full block cursor-crosshair"
      />
    </div>
  );
};
