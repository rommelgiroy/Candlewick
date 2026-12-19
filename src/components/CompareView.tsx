import React, { useMemo, useState } from 'react';
import { runPineBacktest } from '../engine/pineEngine';
import type { MarketDataset, SavedStrategy } from '../types/trading';
import { CompareChart, type CompareSeries } from './CompareChart';
import { formatPct } from '../utils/storage';

const SERIES_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#a855f7', '#f43f5e'];

interface CompareViewProps {
  strategies: SavedStrategy[];
  dataset: MarketDataset;
  isDark: boolean;
  onOpenStrategy: (id: string) => void;
}

export const CompareView: React.FC<CompareViewProps> = ({
  strategies,
  dataset,
  isDark,
  onOpenStrategy,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    strategies.slice(0, Math.min(4, strategies.length)).map((s) => s.id)
  );

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const runs = useMemo(() => {
    return selectedIds
      .map((id, idx) => {
        const strat = strategies.find((s) => s.id === id);
        if (!strat) return null;
        const result = runPineBacktest(strat.code, dataset.bars, dataset.interval);
        return {
          strategy: strat,
          color: SERIES_COLORS[idx % SERIES_COLORS.length],
          result,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [selectedIds, strategies, dataset]);

  const chartSeries: CompareSeries[] = useMemo(() => {
    const out: CompareSeries[] = runs.map((r) => ({
      id: r.strategy.id,
      name: r.strategy.name,
      color: r.color,
      points: r.result.equityCurve,
    }));
    if (runs[0]?.result.equityCurve.length) {
      out.push({
        id: '__benchmark__',
        name: `Buy & Hold (${dataset.symbol})`,
        color: isDark ? '#64748b' : '#94a3b8',
        points: runs[0].result.equityCurve.map((pt) => ({
          ...pt,
          returnPct: pt.buyHoldReturnPct,
        })),
      });
    }
    return out;
  }, [runs, dataset.symbol, isDark]);

  const bestReturn = Math.max(...runs.map((r) => r.result.metrics.netProfitPct), -Infinity);
  const bestSharpe = Math.max(...runs.map((r) => r.result.metrics.sharpeRatio), -Infinity);
  const bestDd = Math.min(...runs.map((r) => r.result.metrics.maxDrawdownPct), Infinity);

  return (
    <div className="max-w-7xl mx-auto w-full px-6 py-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Strategy Comparison
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Benchmark up to 5 Pine Script strategies side-by-side on {dataset.symbol} ({dataset.bars.length} bars · {dataset.interval}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {strategies.map((s) => {
            const active = selectedIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleId(s.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-600 border-sky-600 text-white'
                    : 'bg-white dark:bg-[#111927] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                }`}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Multi-line Equity Return Comparison */}
      <div className="h-[340px] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-[#0f1623]">
        <CompareChart series={chartSeries} isDark={isDark} />
      </div>

      {/* Matrix Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0f1623]">
        <table className="w-full text-xs border-collapse tabular-nums">
          <thead className="bg-slate-50 dark:bg-[#111927] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-2.5 px-4 text-left font-medium">Strategy</th>
              <th className="py-2.5 px-3 text-right font-medium">Net Return</th>
              <th className="py-2.5 px-3 text-right font-medium">CAGR</th>
              <th className="py-2.5 px-3 text-right font-medium">Sharpe</th>
              <th className="py-2.5 px-3 text-right font-medium">Sortino</th>
              <th className="py-2.5 px-3 text-right font-medium">Max Drawdown</th>
              <th className="py-2.5 px-3 text-right font-medium">Profit Factor</th>
              <th className="py-2.5 px-3 text-right font-medium">Win Rate</th>
              <th className="py-2.5 px-3 text-right font-medium">Trades</th>
              <th className="py-2.5 px-4 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono">
            {runs.map(({ strategy, color, result }) => {
              const m = result.metrics;
              return (
                <tr key={strategy.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: color }} />
                      <span>{strategy.name}</span>
                    </span>
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right ${
                      m.netProfitPct === bestReturn
                        ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                        : m.netProfitPct >= 0
                          ? 'text-slate-800 dark:text-slate-200'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatPct(m.netProfitPct, 2, true)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                    {formatPct(m.cagrPct, 1, true)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right ${
                      m.sharpeRatio === bestSharpe
                        ? 'font-semibold text-sky-600 dark:text-sky-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.sharpeRatio.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                    {m.sortinoRatio.toFixed(2)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right ${
                      m.maxDrawdownPct === bestDd
                        ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatPct(-m.maxDrawdownPct, 2)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                    {m.all.profitFactor >= 99 ? '∞' : m.all.profitFactor.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                    {formatPct(m.all.winRatePct, 1)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-500">
                    {m.all.totalTrades}
                  </td>
                  <td className="py-2.5 px-4 text-right font-sans">
                    <button
                      type="button"
                      onClick={() => onOpenStrategy(strategy.id)}
                      className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
