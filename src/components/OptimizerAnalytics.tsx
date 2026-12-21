import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SweepPoint, TradeRecord } from '../types/trading';
import { formatCurrency, formatPct, formatSignedCurrency } from '../utils/storage';

type HeatmapMetric = 'sharpeRatio' | 'netProfitPct' | 'profitFactor' | 'maxDrawdownPct';

interface OptimizerAnalyticsProps {
  sweepResults: SweepPoint[];
  param1Label: string;
  param2Label?: string;
  trades: TradeRecord[];
  initialCapital: number;
  onApplyPoint: (row: SweepPoint) => void;
}

const METRIC_META: Record<HeatmapMetric, { label: string; format: (v: number) => string; invert?: boolean }> = {
  sharpeRatio: { label: 'Sharpe', format: (v) => v.toFixed(2) },
  netProfitPct: { label: 'Net Return', format: (v) => formatPct(v, 1, true) },
  profitFactor: { label: 'Profit Factor', format: (v) => (v >= 99 ? '∞' : v.toFixed(2)) },
  maxDrawdownPct: { label: 'Max DD', format: (v) => formatPct(-v, 1), invert: true },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function calcSubsetStats(subset: TradeRecord[]) {
  if (subset.length === 0) {
    return { trades: 0, netPnl: 0, winRate: 0, profitFactor: 0, expectancy: 0 };
  }
  let wins = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let net = 0;
  for (const t of subset) {
    net += t.netPnl;
    if (t.netPnl > 0) {
      wins += 1;
      grossWin += t.netPnl;
    } else if (t.netPnl < 0) {
      grossLoss += Math.abs(t.netPnl);
    }
  }
  return {
    trades: subset.length,
    netPnl: net,
    winRate: (wins / subset.length) * 100,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0,
    expectancy: net / subset.length,
  };
}

export const OptimizerAnalytics: React.FC<OptimizerAnalyticsProps> = ({
  sweepResults,
  param1Label,
  param2Label,
  trades,
  initialCapital,
  onApplyPoint,
}) => {
  const [heatMetric, setHeatMetric] = useState<HeatmapMetric>('sharpeRatio');
  const [mcRuns, setMcRuns] = useState<250 | 500 | 1000>(500);
  const [mcSeed, setMcSeed] = useState<number>(42);
  const [isSplitPct, setIsSplitPct] = useState<60 | 70 | 80>(70);

  // 2D Heatmap Matrix
  const heatmapData = useMemo(() => {
    if (!param2Label || sweepResults.length === 0) return null;
    const p1Vals = Array.from(new Set(sweepResults.map((r) => r.param1Value))).sort((a, b) => a - b);
    const p2Vals = Array.from(
      new Set(sweepResults.map((r) => r.param2Value).filter((v): v is number => typeof v === 'number'))
    ).sort((a, b) => a - b);
    if (p1Vals.length < 2 || p2Vals.length < 2) return null;

    const map = new Map<string, SweepPoint>();
    let minV = Infinity;
    let maxV = -Infinity;
    for (const r of sweepResults) {
      if (r.param2Value === undefined) continue;
      map.set(`${r.param1Value}:${r.param2Value}`, r);
      const val = Math.min(99, r[heatMetric]);
      if (Number.isFinite(val)) {
        if (val < minV) minV = val;
        if (val > maxV) maxV = val;
      }
    }
    return { p1Vals, p2Vals, map, minV, maxV };
  }, [sweepResults, param2Label, heatMetric]);

  const cellColor = (val: number, minV: number, maxV: number, invert?: boolean) => {
    const clamped = Math.min(99, val);
    const span = maxV - minV;
    let ratio = span > 1e-6 ? (clamped - minV) / span : 0.5;
    if (invert) ratio = 1 - ratio;
    const alpha = 0.14 + ratio * 0.52;
    if (ratio >= 0.5) {
      return `rgba(15, 169, 129, ${alpha.toFixed(2)})`;
    }
    return `rgba(229, 57, 69, ${(0.14 + (1 - ratio) * 0.45).toFixed(2)})`;
  };

  // Monte Carlo Bootstrap Resampling
  const mcData = useMemo(() => {
    const closed = trades.filter((t) => !t.isOpen);
    const n = closed.length;
    if (n < 5 || initialCapital <= 0) return null;

    const returns = closed.map((t) => t.netPnl);
    const rand = mulberry32(mcSeed);
    const stepCount = Math.min(n, 60);
    const stride = n / stepCount;

    // curves[run][step]
    const atStep: number[][] = Array.from({ length: stepCount + 1 }, () => []);
    const finalEquities: number[] = [];
    const maxDrawdowns: number[] = [];
    let lossCount = 0;
    let dd20Count = 0;

    for (let r = 0; r < mcRuns; r++) {
      let eq = initialCapital;
      let peak = initialCapital;
      let maxDd = 0;
      atStep[0].push(eq);
      let nextEmit = stride;
      let emitIdx = 1;

      for (let i = 0; i < n; i++) {
        const pick = Math.floor(rand() * n);
        eq += returns[pick];
        if (eq > peak) peak = eq;
        const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
        if (dd > maxDd) maxDd = dd;
        if (i + 1 >= nextEmit && emitIdx <= stepCount) {
          atStep[emitIdx].push(eq);
          emitIdx += 1;
          nextEmit += stride;
        }
      }
      while (emitIdx <= stepCount) {
        atStep[emitIdx].push(eq);
        emitIdx += 1;
      }

      finalEquities.push(eq);
      maxDrawdowns.push(maxDd);
      if (eq < initialCapital) lossCount += 1;
      if (maxDd >= 20) dd20Count += 1;
    }

    const quantile = (sorted: number[], q: number) =>
      sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];

    const p5: number[] = [];
    const p25: number[] = [];
    const p50: number[] = [];
    const p75: number[] = [];
    const p95: number[] = [];
    let yMin = Infinity;
    let yMax = -Infinity;

    for (let s = 0; s <= stepCount; s++) {
      const sorted = atStep[s].sort((a, b) => a - b);
      const v5 = quantile(sorted, 0.05);
      const v25 = quantile(sorted, 0.25);
      const v50 = quantile(sorted, 0.5);
      const v75 = quantile(sorted, 0.75);
      const v95 = quantile(sorted, 0.95);
      p5.push(v5);
      p25.push(v25);
      p50.push(v50);
      p75.push(v75);
      p95.push(v95);
      if (v5 < yMin) yMin = v5;
      if (v95 > yMax) yMax = v95;
    }

    finalEquities.sort((a, b) => a - b);
    maxDrawdowns.sort((a, b) => a - b);

    const medianFinal = quantile(finalEquities, 0.5);
    const medianReturnPct = ((medianFinal - initialCapital) / initialCapital) * 100;
    const worst5DdPct = quantile(maxDrawdowns, 0.95);
    const probLoss = (lossCount / mcRuns) * 100;
    const probDd20 = (dd20Count / mcRuns) * 100;

    return {
      stepCount,
      p5,
      p25,
      p50,
      p75,
      p95,
      yMin,
      yMax,
      medianFinal,
      medianReturnPct,
      worst5DdPct,
      probLoss,
      probDd20,
      tradeCount: n,
    };
  }, [trades, initialCapital, mcRuns, mcSeed]);

  // Walk-Forward In-Sample vs Out-of-Sample Split
  const wfData = useMemo(() => {
    const closed = trades.filter((t) => !t.isOpen);
    if (closed.length < 6) return null;
    const cut = Math.max(2, Math.floor((closed.length * isSplitPct) / 100));
    return {
      inSample: calcSubsetStats(closed.slice(0, cut)),
      outSample: calcSubsetStats(closed.slice(cut)),
    };
  }, [trades, isSplitPct]);

  // Build SVG path helpers for Monte Carlo fan
  const renderFanSvg = () => {
    if (!mcData) return null;
    const W = 560;
    const H = 160;
    const padL = 6;
    const padR = 6;
    const padT = 8;
    const padB = 10;
    const spanY = Math.max(1, mcData.yMax - mcData.yMin);
    const xAt = (i: number) => padL + (i / Math.max(1, mcData.stepCount)) * (W - padL - padR);
    const yAt = (v: number) => padT + (1 - (v - mcData.yMin) / spanY) * (H - padT - padB);

    const bandPath = (upper: number[], lower: number[]) => {
      const top = upper.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
      const bot = [...lower]
        .reverse()
        .map((v, idx) => {
          const i = lower.length - 1 - idx;
          return `L${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
        })
        .join(' ');
      return `${top} ${bot} Z`;
    };

    const linePath = (arr: number[]) =>
      arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');

    const baseY = yAt(initialCapital);

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40 overflow-visible">
        <path d={bandPath(mcData.p95, mcData.p5)} fill="rgba(15, 169, 129, 0.10)" />
        <path d={bandPath(mcData.p75, mcData.p25)} fill="rgba(15, 169, 129, 0.20)" />
        {baseY >= padT && baseY <= H - padB && (
          <line
            x1={padL}
            y1={baseY}
            x2={W - padR}
            y2={baseY}
            stroke="currentColor"
            strokeOpacity="0.25"
            strokeDasharray="3 3"
          />
        )}
        <path d={linePath(mcData.p95)} fill="none" stroke="rgba(15, 169, 129, 0.45)" strokeWidth="1" />
        <path d={linePath(mcData.p5)} fill="none" stroke="rgba(229, 57, 69, 0.65)" strokeWidth="1" />
        <path d={linePath(mcData.p50)} fill="none" stroke="#0fa981" strokeWidth="2" />
      </svg>
    );
  };

  return (
    <div className="space-y-6 pt-3 border-t border-[#e4e4e7] dark:border-[#242427]">
      {/* 2D Parameter Heatmap */}
      {heatmapData && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-[#111113] dark:text-white">
                2D Parameter Heatmap ({param1Label} × {param2Label})
              </h4>
              <p className="text-[11px] text-[#71717a]">
                Click any cell to apply that parameter pair directly to the backtest.
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#1e1e22]">
              {(Object.keys(METRIC_META) as HeatmapMetric[]).map((mk) => (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setHeatMetric(mk)}
                  className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                    heatMetric === mk
                      ? 'bg-white dark:bg-[#2a2a30] text-[#111113] dark:text-white shadow-sm'
                      : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {METRIC_META[mk].label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="border-collapse text-[11px] font-mono tabular-nums">
              <thead>
                <tr>
                  <th className="py-1 px-2 text-left font-sans text-[#71717a] font-medium">
                    {param1Label} \ {param2Label}
                  </th>
                  {heatmapData.p2Vals.map((p2) => (
                    <th key={p2} className="py-1 px-2 text-center text-[#71717a] font-medium">
                      {p2}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmapData.p1Vals.map((p1) => (
                  <tr key={p1}>
                    <td className="py-1 px-2 text-right font-medium text-[#71717a]">{p1}</td>
                    {heatmapData.p2Vals.map((p2) => {
                      const pt = heatmapData.map.get(`${p1}:${p2}`);
                      if (!pt) {
                        return (
                          <td key={p2} className="p-0.5">
                            <div className="h-8 min-w-[56px] rounded bg-[#f4f4f6] dark:bg-[#18181a] flex items-center justify-center text-[#71717a]">
                              —
                            </div>
                          </td>
                        );
                      }
                      const meta = METRIC_META[heatMetric];
                      const val = pt[heatMetric];
                      return (
                        <td key={p2} className="p-0.5">
                          <button
                            type="button"
                            onClick={() => onApplyPoint(pt)}
                            title={`${param1Label}=${p1}, ${param2Label}=${p2} · Sharpe ${pt.sharpeRatio.toFixed(2)} · Return ${formatPct(pt.netProfitPct, 2, true)} · DD ${formatPct(-pt.maxDrawdownPct, 2)} · Trades ${pt.totalTrades}`}
                            style={{
                              backgroundColor: cellColor(
                                val,
                                heatmapData.minV,
                                heatmapData.maxV,
                                meta.invert
                              ),
                            }}
                            className="w-full h-8 min-w-[58px] px-1.5 rounded text-[10px] font-semibold text-[#111113] dark:text-white hover:ring-2 hover:ring-[#0fa981] transition cursor-pointer"
                          >
                            {meta.format(val)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Monte Carlo + Walk-Forward Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Monte Carlo Fan Chart */}
        <div className="xl:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-[#111113] dark:text-white">
                Monte Carlo Stress Test
              </h4>
              <p className="text-[11px] text-[#71717a]">
                {mcData
                  ? `${mcRuns} bootstrap trade-order resamples across ${mcData.tradeCount} closed trades (5th–95th percentile bands)`
                  : 'Need at least 5 closed strategy trades to run Monte Carlo resampling.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#1e1e22]">
                {([250, 500, 1000] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setMcRuns(cnt)}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                      mcRuns === cnt
                        ? 'bg-white dark:bg-[#2a2a30] text-[#111113] dark:text-white shadow-sm'
                        : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMcSeed((s) => s + 17)}
                title="Resample Monte Carlo paths"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#e4e4e7] dark:border-[#2c2c30] text-[#52525b] dark:text-[#d4d4d8] hover:border-[#0fa981]/60 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Resample</span>
              </button>
            </div>
          </div>

          {mcData && (
            <>
              <div className="rounded-lg border border-[#e4e4e7] dark:border-[#242427] bg-[#f8f8fa]/60 dark:bg-[#141416] p-3">
                {renderFanSvg()}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] font-mono tabular-nums pt-1">
                <div>
                  <div className="font-sans text-[#71717a]">Median Equity</div>
                  <div className="font-semibold text-[#111113] dark:text-white">
                    {formatCurrency(mcData.medianFinal)} ({formatPct(mcData.medianReturnPct, 1, true)})
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[#71717a]">95th Pct Max DD</div>
                  <div className="font-semibold text-[#e53945]">
                    {formatPct(-mcData.worst5DdPct, 1)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[#71717a]">Prob. of Loss</div>
                  <div className={`font-semibold ${mcData.probLoss > 35 ? 'text-[#e53945]' : 'text-[#d97706]'}`}>
                    {formatPct(mcData.probLoss, 1)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[#71717a]">Prob. DD ≥ 20%</div>
                  <div className={`font-semibold ${mcData.probDd20 > 25 ? 'text-[#e53945]' : 'text-[#52525b] dark:text-[#d4d4d8]'}`}>
                    {formatPct(mcData.probDd20, 1)}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Walk-Forward In-Sample / Out-of-Sample Split */}
        <div className="xl:col-span-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-[#111113] dark:text-white">
                Walk-Forward Split Check
              </h4>
              <p className="text-[11px] text-[#71717a]">
                Chronological In-Sample vs Out-of-Sample comparison to spot curve-fitting.
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#1e1e22]">
              {([60, 70, 80] as const).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setIsSplitPct(pct)}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                    isSplitPct === pct
                      ? 'bg-white dark:bg-[#2a2a30] text-[#111113] dark:text-white shadow-sm'
                      : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {pct}/{100 - pct}
                </button>
              ))}
            </div>
          </div>

          {!wfData ? (
            <p className="text-xs text-[#71717a]">
              Need at least 6 closed strategy trades for walk-forward comparison.
            </p>
          ) : (
            <div className="rounded-lg border border-[#e4e4e7] dark:border-[#242427] overflow-hidden">
              <table className="w-full text-xs border-collapse font-mono tabular-nums">
                <thead className="bg-[#f4f4f6] dark:bg-[#18181a] border-b border-[#e4e4e7] dark:border-[#242427] text-[11px] font-sans text-[#71717a]">
                  <tr>
                    <th className="py-2 px-3 text-left font-medium">Metric</th>
                    <th className="py-2 px-3 text-right font-medium">In-Sample ({isSplitPct}%)</th>
                    <th className="py-2 px-3 text-right font-medium">Out-Sample ({100 - isSplitPct}%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e7]/70 dark:divide-[#242427]/70">
                  <tr>
                    <td className="py-2 px-3 font-sans text-[#71717a]">Trades</td>
                    <td className="py-2 px-3 text-right">{wfData.inSample.trades}</td>
                    <td className="py-2 px-3 text-right">{wfData.outSample.trades}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans text-[#71717a]">Net P&L</td>
                    <td className={`py-2 px-3 text-right ${wfData.inSample.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
                      {formatSignedCurrency(wfData.inSample.netPnl)}
                    </td>
                    <td className={`py-2 px-3 text-right ${wfData.outSample.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
                      {formatSignedCurrency(wfData.outSample.netPnl)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans text-[#71717a]">Win Rate</td>
                    <td className="py-2 px-3 text-right">{formatPct(wfData.inSample.winRate, 1)}</td>
                    <td className="py-2 px-3 text-right">{formatPct(wfData.outSample.winRate, 1)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans text-[#71717a]">Profit Factor</td>
                    <td className="py-2 px-3 text-right">
                      {wfData.inSample.profitFactor >= 99 ? '∞' : wfData.inSample.profitFactor.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {wfData.outSample.profitFactor >= 99 ? '∞' : wfData.outSample.profitFactor.toFixed(2)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans text-[#71717a]">Expectancy / Trade</td>
                    <td className={`py-2 px-3 text-right ${wfData.inSample.expectancy >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
                      {formatSignedCurrency(wfData.inSample.expectancy)}
                    </td>
                    <td className={`py-2 px-3 text-right ${wfData.outSample.expectancy >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
                      {formatSignedCurrency(wfData.outSample.expectancy)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
