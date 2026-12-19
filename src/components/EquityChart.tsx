import React, { useEffect, useRef, useState } from 'react';
import type { EquityPoint } from '../types/trading';
import { formatCurrency, formatPct } from '../utils/storage';

interface EquityChartProps {
  equityCurve: EquityPoint[];
  isDark: boolean;
  showBenchmark?: boolean;
}

export const EquityChart: React.FC<EquityChartProps> = ({
  equityCurve,
  isDark,
  showBenchmark = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 720, height: 220 });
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || equityCurve.length < 2) return;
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
    const stratCol = isDark ? '#38bdf8' : '#0284c7';
    const bhCol = isDark ? '#64748b' : '#94a3b8';
    const ddCol = isDark ? '#f43f5e' : '#e11d48';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padLeft = 10;
    const padRight = 72;
    const padTop = 26;
    const padBottom = 22;
    const ddHeight = Math.max(48, Math.floor((h - padTop - padBottom) * 0.28));
    const gap = 12;
    const eqH = Math.max(70, h - padTop - padBottom - ddHeight - gap);
    const ddTop = padTop + eqH + gap;
    const plotW = Math.max(40, w - padLeft - padRight);

    const n = equityCurve.length;
    const xAt = (i: number) => padLeft + (i / (n - 1)) * plotW;

    let minE = Infinity;
    let maxE = -Infinity;
    let minDD = 0;
    for (const pt of equityCurve) {
      if (pt.equity < minE) minE = pt.equity;
      if (pt.equity > maxE) maxE = pt.equity;
      if (showBenchmark) {
        if (pt.buyHoldEquity < minE) minE = pt.buyHoldEquity;
        if (pt.buyHoldEquity > maxE) maxE = pt.buyHoldEquity;
      }
      if (pt.drawdownPct < minDD) minDD = pt.drawdownPct;
    }
    const ePad = Math.max((maxE - minE) * 0.08, 100);
    minE -= ePad;
    maxE += ePad;
    const minDdClamped = Math.min(minDD * 1.15, -2);

    const yEq = (v: number) => padTop + ((maxE - v) / (maxE - minE)) * eqH;
    const yDd = (v: number) => ddTop + (v / minDdClamped) * ddHeight;

    // Gridlines for equity pane
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let s = 0; s <= 3; s++) {
      const v = minE + ((maxE - minE) * s) / 3;
      const y = Math.round(yEq(v)) + 0.5;
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();

      ctx.fillStyle = textMuted;
      const label = Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v.toFixed(0)}`;
      ctx.fillText(label, w - padRight + 8, y);
    }

    // Buy & Hold Benchmark line
    if (showBenchmark) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = bhCol;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = xAt(i);
        const y = yEq(equityCurve[i].buyHoldEquity);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Strategy Equity Area
    const grad = ctx.createLinearGradient(0, padTop, 0, padTop + eqH);
    grad.addColorStop(0, isDark ? 'rgba(56,189,248,0.22)' : 'rgba(2,132,199,0.16)');
    grad.addColorStop(1, 'rgba(56,189,248,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(xAt(0), padTop + eqH);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(xAt(i), yEq(equityCurve[i].equity));
    }
    ctx.lineTo(xAt(n - 1), padTop + eqH);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = stratCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xAt(i);
      const y = yEq(equityCurve[i].equity);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Drawdown separator & area
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, ddTop);
    ctx.lineTo(w - padRight, ddTop);
    ctx.stroke();

    ctx.fillStyle = isDark ? 'rgba(244,63,94,0.25)' : 'rgba(225,29,72,0.18)';
    ctx.beginPath();
    ctx.moveTo(xAt(0), ddTop);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(xAt(i), yDd(equityCurve[i].drawdownPct));
    }
    ctx.lineTo(xAt(n - 1), ddTop);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = ddCol;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xAt(i);
      const y = yDd(equityCurve[i].drawdownPct);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = textMuted;
    ctx.fillText('0%', w - padRight + 8, ddTop + 4);
    ctx.fillText(`${minDdClamped.toFixed(0)}%`, w - padRight + 8, ddTop + ddHeight - 2);

    // Date ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const dCount = Math.min(6, Math.max(2, Math.floor(plotW / 130)));
    for (let s = 0; s <= dCount; s++) {
      const idx = Math.min(n - 1, Math.round((s / dCount) * (n - 1)));
      const x = xAt(idx);
      if (x < padLeft + 28 || x > w - padRight - 24) continue;
      ctx.fillText(equityCurve[idx].date.slice(0, 10), x, h - 16);
    }

    // Crosshair
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < n) {
      const cx = Math.round(xAt(hoverIdx)) + 0.5;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.45)' : 'rgba(71,85,105,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, h - padBottom);
      ctx.stroke();
      ctx.restore();
    }
  }, [equityCurve, size, isDark, showBenchmark, hoverIdx]);

  const active =
    hoverIdx !== null && hoverIdx < equityCurve.length
      ? equityCurve[hoverIdx]
      : equityCurve[equityCurve.length - 1];

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[190px] select-none">
      {active && (
        <div className="pointer-events-none absolute top-1.5 left-3 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] font-mono tabular-nums z-10">
          <span className="text-slate-500 dark:text-slate-400">{active.date.slice(0, 10)}</span>
          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
            <span className="w-2.5 h-0.5 bg-sky-500 rounded-full" />
            <span>Strategy {formatCurrency(active.equity, true)}</span>
            <span className={active.returnPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              ({formatPct(active.returnPct, 2, true)})
            </span>
          </span>
          {showBenchmark && (
            <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <span className="w-2.5 h-0.5 border-b border-dashed border-slate-400" />
              <span>Buy & Hold {formatPct(active.buyHoldReturnPct, 2, true)}</span>
            </span>
          )}
          <span className="text-rose-600 dark:text-rose-400">
            DD {formatPct(active.drawdownPct, 2)}
          </span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          if (equityCurve.length < 2) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const plotW = Math.max(40, size.width - 82);
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 10) / plotW));
          setHoverIdx(Math.round(ratio * (equityCurve.length - 1)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
        className="w-full h-full block cursor-crosshair"
      />
    </div>
  );
};
