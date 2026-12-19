import React, { useMemo, useState } from 'react';
import { Download, Play, ArrowUpDown, Calendar, Rewind, RotateCcw } from 'lucide-react';
import type {
  BacktestResult,
  OHLCVBar,
  PineInputOverrides,
  SweepPoint,
  Timeframe,
} from '../types/trading';
import { runParameterSweep } from '../engine/pineEngine';
import { EquityChart } from './EquityChart';
import {
  exportTradesCsv,
  formatCurrency,
  formatPct,
  formatSignedCurrency,
} from '../utils/storage';

type TesterTab = 'overview' | 'performance' | 'trades' | 'optimizer' | 'console';
type TradeFilter = 'all' | 'win' | 'loss' | 'long' | 'short';
type TradeSortKey = 'id' | 'entryDate' | 'netPnl' | 'returnPct' | 'barsHeld';

interface StrategyTesterProps {
  result: BacktestResult;
  code: string;
  symbol: string;
  bars: OHLCVBar[];
  interval: Timeframe;
  inputOverrides: PineInputOverrides;
  isDark: boolean;
  onSelectTrade: (tradeId: number) => void;
  focusedTradeId: number | null;
  onJumpToLine: (line: number) => void;
  onApplySweepParams: (params: PineInputOverrides) => void;
  availableStartDate?: string;
  availableEndDate?: string;
  backtestStartDate?: string;
  backtestEndDate?: string;
  onChangeBacktestRange?: (start: string, end: string) => void;
  onResetBacktestRange?: () => void;
  onStartReplayFromRange?: () => void;
  onFetchHistoricalFromDate?: (startDate: string) => void;
  isCrypto?: boolean;
  isLoadingData?: boolean;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const StrategyTester: React.FC<StrategyTesterProps> = ({
  result,
  code,
  symbol,
  bars,
  interval,
  inputOverrides,
  isDark,
  onSelectTrade,
  focusedTradeId,
  onJumpToLine,
  onApplySweepParams,
  availableStartDate = '',
  availableEndDate = '',
  backtestStartDate = '',
  backtestEndDate = '',
  onChangeBacktestRange,
  onResetBacktestRange,
  onStartReplayFromRange,
  onFetchHistoricalFromDate,
  isCrypto = false,
  isLoadingData = false,
}) => {
  const [tab, setTab] = useState<TesterTab>('overview');
  const [tradeFilter, setTradeFilter] = useState<TradeFilter>('all');
  const [sortKey, setSortKey] = useState<TradeSortKey>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Optimizer state
  const numericInputs = useMemo(
    () => result.inputs.filter((i) => i.type === 'int' || i.type === 'float'),
    [result.inputs]
  );
  const [p1Name, setP1Name] = useState<string>('');
  const [p1Min, setP1Min] = useState<number>(6);
  const [p1Max, setP1Max] = useState<number>(24);
  const [p1Step, setP1Step] = useState<number>(3);
  const [p2Name, setP2Name] = useState<string>('');
  const [p2Min, setP2Min] = useState<number>(20);
  const [p2Max, setP2Max] = useState<number>(60);
  const [p2Step, setP2Step] = useState<number>(10);
  const [sweepResults, setSweepResults] = useState<SweepPoint[]>([]);
  const [sweepRunning, setSweepRunning] = useState(false);

  const effectiveP1 = p1Name && numericInputs.some((i) => i.varName === p1Name)
    ? numericInputs.find((i) => i.varName === p1Name)!
    : numericInputs[0];

  const effectiveP2 = p2Name && numericInputs.some((i) => i.varName === p2Name && i.varName !== effectiveP1?.varName)
    ? numericInputs.find((i) => i.varName === p2Name)
    : undefined;

  const initParamDefaults = (varName: string, slot: 1 | 2) => {
    const inp = numericInputs.find((i) => i.varName === varName);
    if (!inp) return;
    const base = Number(inp.defaultValue) || 10;
    const step = inp.step ?? (inp.type === 'int' ? Math.max(1, Math.round(base * 0.2)) : Math.max(0.1, Number((base * 0.2).toFixed(2))));
    const min = inp.minval !== undefined ? Math.max(inp.minval, base - step * 3) : Math.max(1, base - step * 3);
    const max = inp.maxval !== undefined ? Math.min(inp.maxval, base + step * 3) : base + step * 3;
    if (slot === 1) {
      setP1Name(varName);
      setP1Min(Number(min.toFixed(2)));
      setP1Max(Number(max.toFixed(2)));
      setP1Step(Number(step.toFixed(2)));
    } else {
      setP2Name(varName);
      setP2Min(Number(min.toFixed(2)));
      setP2Max(Number(max.toFixed(2)));
      setP2Step(Number(step.toFixed(2)));
    }
  };

  const handleRunSweep = () => {
    if (!effectiveP1 || bars.length === 0) return;
    setSweepRunning(true);
    setTimeout(() => {
      const res = runParameterSweep(
        code,
        bars,
        interval,
        inputOverrides,
        { name: effectiveP1.varName, min: p1Min, max: p1Max, step: p1Step },
        effectiveP2
          ? { name: effectiveP2.varName, min: p2Min, max: p2Max, step: p2Step }
          : undefined
      );
      setSweepResults(res);
      setSweepRunning(false);
    }, 10);
  };

  const m = result.metrics;

  const filteredTrades = useMemo(() => {
    let list = result.trades;
    if (tradeFilter === 'win') list = list.filter((t) => t.netPnl > 0);
    else if (tradeFilter === 'loss') list = list.filter((t) => t.netPnl < 0);
    else if (tradeFilter === 'long') list = list.filter((t) => t.direction === 'long');
    else if (tradeFilter === 'short') list = list.filter((t) => t.direction === 'short');

    const sorted = [...list].sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'entryDate') return a.entryDate.localeCompare(b.entryDate) * mul;
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return sorted;
  }, [result.trades, tradeFilter, sortKey, sortDir]);

  const toggleSort = (key: TradeSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  // Monthly returns grouped by year
  const monthlyByYear = useMemo(() => {
    const map = new Map<number, Map<number, number>>();
    for (const c of m.monthlyReturns) {
      if (!map.has(c.year)) map.set(c.year, new Map());
      map.get(c.year)!.set(c.month, c.returnPct);
    }
    return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
  }, [m.monthlyReturns]);

  const tabs: Array<{ id: TesterTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'performance', label: 'Performance' },
    { id: 'trades', label: `Trades (${result.trades.length})` },
    { id: 'optimizer', label: 'Optimizer' },
    {
      id: 'console',
      label: result.diagnostics.some((d) => d.severity === 'error')
        ? 'Console (!)'
        : 'Console',
    },
  ];

  const errCount = result.diagnostics.filter((d) => d.severity === 'error').length;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-[#131722] border-t border-[#e0e3eb] dark:border-[#2a2e39]">
      {/* Sub-navigation bar */}
      <div className="flex items-center justify-between gap-4 px-3 border-b border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f8f9fd] dark:bg-[#1e222d] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                    : t.id === 'console' && errCount > 0
                      ? 'border-transparent text-[#f23645] hover:opacity-80'
                      : 'border-transparent text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="hidden md:flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
          <span>{result.config.title}</span>
          <span aria-hidden="true">·</span>
          <span>Cap {formatCurrency(result.config.initialCapital, true)}</span>
          <span aria-hidden="true">·</span>
          <span>Comm {result.config.commissionValue}{result.config.commissionType === 'percent' ? '%' : '$'}</span>
        </div>
      </div>

      {/* Adjustable Backtest Date Range Bar */}
      {onChangeBacktestRange && availableStartDate && availableEndDate && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] text-[11px] shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[#787b86] font-medium mr-0.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Date Range</span>
            </span>

            <input
              type="date"
              value={backtestStartDate || availableStartDate}
              max={backtestEndDate || availableEndDate}
              onChange={(e) => {
                const nextStart = e.target.value;
                onChangeBacktestRange(nextStart, backtestEndDate);
              }}
              aria-label="Backtest start date"
              className="px-1.5 py-0.5 text-[11px] font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-[#d1d4dc] focus:outline-none focus:border-[#2962ff] cursor-pointer"
            />
            <span className="text-[#787b86]">→</span>
            <input
              type="date"
              value={backtestEndDate || availableEndDate}
              min={backtestStartDate || undefined}
              onChange={(e) => {
                const nextEnd = e.target.value;
                onChangeBacktestRange(backtestStartDate, nextEnd);
              }}
              aria-label="Backtest end date"
              className="px-1.5 py-0.5 text-[11px] font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-[#d1d4dc] focus:outline-none focus:border-[#2962ff] cursor-pointer"
            />

            {/* Quick range presets computed from loaded end date */}
            <div className="flex items-center gap-0.5 bg-[#f0f3fa] dark:bg-[#1e222d] p-0.5 rounded ml-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: '1m', label: '1M' },
                  { id: '3m', label: '3M' },
                  { id: '6m', label: '6M' },
                  { id: 'ytd', label: 'YTD' },
                  { id: '1y', label: '1Y' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (preset.id === 'all') {
                      onResetBacktestRange?.();
                      return;
                    }
                    const endDt = new Date(`${availableEndDate}T00:00:00Z`);
                    let startDt = new Date(endDt);
                    if (preset.id === '1m') startDt.setUTCMonth(startDt.getUTCMonth() - 1);
                    else if (preset.id === '3m') startDt.setUTCMonth(startDt.getUTCMonth() - 3);
                    else if (preset.id === '6m') startDt.setUTCMonth(startDt.getUTCMonth() - 6);
                    else if (preset.id === 'ytd') startDt = new Date(Date.UTC(endDt.getUTCFullYear(), 0, 1));
                    else if (preset.id === '1y') startDt.setUTCFullYear(startDt.getUTCFullYear() - 1);
                    const iso = startDt.toISOString().slice(0, 10);
                    onChangeBacktestRange(iso < availableStartDate ? availableStartDate : iso, availableEndDate);
                  }}
                  className="px-1.5 py-0.5 text-[10px] font-mono font-medium rounded text-[#787b86] hover:bg-white dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-white transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {isCrypto &&
              onFetchHistoricalFromDate &&
              backtestStartDate &&
              backtestStartDate < availableStartDate && (
                <button
                  type="button"
                  disabled={isLoadingData}
                  onClick={() => onFetchHistoricalFromDate(backtestStartDate)}
                  className="px-2 py-0.5 text-[10px] font-semibold rounded bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff] hover:bg-[#2962ff]/25 disabled:opacity-50 cursor-pointer"
                >
                  {isLoadingData ? 'Loading...' : `Fetch from ${backtestStartDate}`}
                </button>
              )}

            {(backtestStartDate || backtestEndDate) && onResetBacktestRange && (
              <button
                type="button"
                onClick={onResetBacktestRange}
                title="Reset backtest date range"
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] text-[#787b86] hover:text-[#f23645] rounded hover:bg-[#f23645]/10 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums text-[#787b86]">{bars.length} bars</span>
            {onStartReplayFromRange && (
              <button
                type="button"
                onClick={onStartReplayFromRange}
                title="Start Bar Replay from selected start date"
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border border-[#2962ff]/50 bg-[#2962ff]/10 text-[#2962ff] dark:text-[#5b8cff] hover:bg-[#2962ff]/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Rewind className="w-3 h-3" />
                <span>Replay Range</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto">
        {tab === 'overview' && (
          <div className="flex flex-col h-full min-h-[260px]">
            {/* 8-metric KPI strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-x divide-y lg:divide-y-0 divide-slate-200 dark:divide-slate-800/80 border-b border-slate-200 dark:border-slate-800/80 shrink-0">
              <MetricCell
                label="Net Profit"
                value={formatPct(m.netProfitPct, 2, true)}
                sub={formatSignedCurrency(m.netProfit, true)}
                tone={m.netProfit >= 0 ? 'pos' : 'neg'}
              />
              <MetricCell
                label="Buy & Hold"
                value={formatPct(m.buyHoldReturnPct, 2, true)}
                sub={`Alpha ${formatPct(m.alphaPct, 1, true)}`}
                tone={m.alphaPct >= 0 ? 'pos' : 'neutral'}
              />
              <MetricCell
                label="Max Drawdown"
                value={formatPct(-m.maxDrawdownPct, 2)}
                sub={formatCurrency(-m.maxDrawdownAbs, true)}
                tone="neg"
              />
              <MetricCell
                label="Sharpe Ratio"
                value={m.sharpeRatio.toFixed(2)}
                sub={`Sortino ${m.sortinoRatio.toFixed(2)}`}
                tone={m.sharpeRatio >= 1 ? 'pos' : m.sharpeRatio < 0 ? 'neg' : 'neutral'}
              />
              <MetricCell
                label="Profit Factor"
                value={m.all.profitFactor >= 99 ? '∞' : m.all.profitFactor.toFixed(2)}
                sub={`Payoff ${m.all.payoffRatio.toFixed(2)}`}
                tone={m.all.profitFactor >= 1.5 ? 'pos' : m.all.profitFactor < 1 ? 'neg' : 'neutral'}
              />
              <MetricCell
                label="Win Rate"
                value={formatPct(m.all.winRatePct, 1)}
                sub={`${m.all.winningTrades}W / ${m.all.losingTrades}L`}
                tone="neutral"
              />
              <MetricCell
                label="Closed Trades"
                value={String(m.all.totalTrades)}
                sub={`In mkt ${m.timeInMarketPct.toFixed(0)}%`}
                tone="neutral"
              />
              <MetricCell
                label="Expectancy"
                value={formatSignedCurrency(m.all.expectancy, true)}
                sub={`CAGR ${formatPct(m.cagrPct, 1, true)}`}
                tone={m.all.expectancy >= 0 ? 'pos' : 'neg'}
              />
            </div>

            {/* Equity & Drawdown Chart */}
            <div className="flex-1 min-h-[200px]">
              {result.equityCurve.length >= 2 ? (
                <EquityChart equityCurve={result.equityCurve} isDark={isDark} showBenchmark />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                  Run a valid Pine Script strategy to render the equity and drawdown curve.
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'performance' && (
          <div className="p-4 grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Breakdown Table */}
            <div className="xl:col-span-7 overflow-x-auto">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2.5">
                Performance Summary
              </h3>
              <table className="w-full text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 text-left font-medium">Metric</th>
                    <th className="py-2 text-right font-medium">All Trades</th>
                    <th className="py-2 text-right font-medium">Long</th>
                    <th className="py-2 text-right font-medium">Short</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                  <PerfRow label="Net Profit" all={`${formatSignedCurrency(m.all.netProfit)} (${formatPct(m.all.netProfitPct, 2, true)})`} long={`${formatSignedCurrency(m.long.netProfit)}`} short={`${formatSignedCurrency(m.short.netProfit)}`} />
                  <PerfRow label="Gross Profit" all={formatCurrency(m.all.grossProfit)} long={formatCurrency(m.long.grossProfit)} short={formatCurrency(m.short.grossProfit)} />
                  <PerfRow label="Gross Loss" all={formatCurrency(-m.all.grossLoss)} long={formatCurrency(-m.long.grossLoss)} short={formatCurrency(-m.short.grossLoss)} />
                  <PerfRow label="Profit Factor" all={m.all.profitFactor >= 99 ? '∞' : m.all.profitFactor.toFixed(2)} long={m.long.profitFactor >= 99 ? '∞' : m.long.profitFactor.toFixed(2)} short={m.short.profitFactor >= 99 ? '∞' : m.short.profitFactor.toFixed(2)} />
                  <PerfRow label="Total Closed Trades" all={String(m.all.totalTrades)} long={String(m.long.totalTrades)} short={String(m.short.totalTrades)} />
                  <PerfRow label="Win Rate" all={formatPct(m.all.winRatePct, 1)} long={formatPct(m.long.winRatePct, 1)} short={formatPct(m.short.winRatePct, 1)} />
                  <PerfRow label="Average Trade" all={`${formatSignedCurrency(m.all.avgTrade)} (${formatPct(m.all.avgTradePct, 2, true)})`} long={formatSignedCurrency(m.long.avgTrade)} short={formatSignedCurrency(m.short.avgTrade)} />
                  <PerfRow label="Average Winning Trade" all={formatSignedCurrency(m.all.avgWin)} long={formatSignedCurrency(m.long.avgWin)} short={formatSignedCurrency(m.short.avgWin)} />
                  <PerfRow label="Average Losing Trade" all={formatSignedCurrency(m.all.avgLoss)} long={formatSignedCurrency(m.long.avgLoss)} short={formatSignedCurrency(m.short.avgLoss)} />
                  <PerfRow label="Largest Win / Loss" all={`${formatCurrency(m.all.largestWin, true)} / ${formatCurrency(m.all.largestLoss, true)}`} long={formatCurrency(m.long.largestWin, true)} short={formatCurrency(m.short.largestWin, true)} />
                  <PerfRow label="Avg Bars in Trade" all={m.all.avgBarsInTrade.toFixed(1)} long={m.long.avgBarsInTrade.toFixed(1)} short={m.short.avgBarsInTrade.toFixed(1)} />
                  <PerfRow label="Max Consecutive Wins / Losses" all={`${m.all.maxConsecWins} / ${m.all.maxConsecLosses}`} long={`${m.long.maxConsecWins} / ${m.long.maxConsecLosses}`} short={`${m.short.maxConsecWins} / ${m.short.maxConsecLosses}`} />
                  <PerfRow label="Commissions Paid" all={formatCurrency(m.all.totalCommission)} long={formatCurrency(m.long.totalCommission)} short={formatCurrency(m.short.totalCommission)} />
                </tbody>
              </table>
            </div>

            {/* Risk Metrics & Monthly Returns Matrix */}
            <div className="xl:col-span-5 flex flex-col gap-5">
              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2.5">
                  Risk & Benchmark Ratios
                </h3>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs font-mono tabular-nums border-t border-slate-200 dark:border-slate-800 pt-2.5">
                  <RiskLine label="CAGR" value={formatPct(m.cagrPct, 2, true)} />
                  <RiskLine label="Annualized Vol" value={formatPct(m.annualizedVolPct, 2)} />
                  <RiskLine label="Sharpe Ratio" value={m.sharpeRatio.toFixed(2)} />
                  <RiskLine label="Sortino Ratio" value={m.sortinoRatio.toFixed(2)} />
                  <RiskLine label="Calmar Ratio" value={m.calmarRatio.toFixed(2)} />
                  <RiskLine label="Time in Market" value={formatPct(m.timeInMarketPct, 1)} />
                  <RiskLine label="Max Run-up" value={formatPct(m.maxRunupPct, 2, true)} />
                  <RiskLine label="Max DD Period" value={m.maxDrawdownEnd ? `${m.maxDrawdownStart.slice(0, 7)} → ${m.maxDrawdownEnd.slice(0, 7)}` : '—'} />
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2.5">
                  Monthly Returns (%)
                </h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                  <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#131c2c] text-slate-500 dark:text-slate-400">
                        <th className="py-1.5 px-2 text-left font-medium">Year</th>
                        {MONTH_LABELS.map((mo) => (
                          <th key={mo} className="py-1.5 px-1 text-center font-medium">
                            {mo}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {monthlyByYear.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="py-4 text-center text-slate-500">
                            No monthly data available.
                          </td>
                        </tr>
                      ) : (
                        monthlyByYear.map(([yr, cells]) => (
                          <tr key={yr}>
                            <td className="py-1.5 px-2 font-semibold text-slate-700 dark:text-slate-200">
                              {yr}
                            </td>
                            {MONTH_LABELS.map((_, mi) => {
                              const val = cells.get(mi);
                              if (val === undefined) {
                                return (
                                  <td key={mi} className="py-1.5 px-1 text-center text-slate-400/50">
                                    ·
                                  </td>
                                );
                              }
                              const intensity = Math.min(0.45, Math.abs(val) / 20);
                              const bgStyle =
                                val > 0
                                  ? `rgba(16,185,129,${Math.max(0.08, intensity).toFixed(2)})`
                                  : val < 0
                                    ? `rgba(239,68,68,${Math.max(0.08, intensity).toFixed(2)})`
                                    : 'transparent';
                              return (
                                <td
                                  key={mi}
                                  className="py-1.5 px-1 text-center text-slate-800 dark:text-slate-100"
                                  style={{ backgroundColor: bgStyle }}
                                >
                                  {val >= 0 ? '' : '-'}
                                  {Math.abs(val).toFixed(1)}
                                </td>
                              );
                            })}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'trades' && (
          <div className="flex flex-col h-full">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800/80 shrink-0">
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#141d2e] p-0.5 rounded-md">
                {(['all', 'win', 'loss', 'long', 'short'] as TradeFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTradeFilter(f)}
                    className={`px-2.5 py-1 text-xs font-medium rounded capitalize transition-colors cursor-pointer ${
                      tradeFilter === f
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {f === 'win' ? 'Winners' : f === 'loss' ? 'Losers' : f}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click any trade row to zoom the chart
                </span>
                <button
                  type="button"
                  onClick={() => exportTradesCsv(symbol, result.config.title, result.trades)}
                  disabled={result.trades.length === 0}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs border-collapse tabular-nums">
                <thead className="sticky top-0 bg-slate-50 dark:bg-[#111927] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <SortTh label="#" active={sortKey === 'id'} onClick={() => toggleSort('id')} align="left" />
                    <th className="py-2 px-2.5 text-left font-medium">Side</th>
                    <SortTh label="Entry Date" active={sortKey === 'entryDate'} onClick={() => toggleSort('entryDate')} align="left" />
                    <th className="py-2 px-2.5 text-right font-medium">Entry</th>
                    <th className="py-2 px-2.5 text-left font-medium">Exit Date</th>
                    <th className="py-2 px-2.5 text-right font-medium">Exit</th>
                    <th className="py-2 px-2.5 text-right font-medium">Qty</th>
                    <SortTh label="Net P&L" active={sortKey === 'netPnl'} onClick={() => toggleSort('netPnl')} align="right" />
                    <SortTh label="Return %" active={sortKey === 'returnPct'} onClick={() => toggleSort('returnPct')} align="right" />
                    <SortTh label="Bars" active={sortKey === 'barsHeld'} onClick={() => toggleSort('barsHeld')} align="right" />
                    <th className="py-2 px-2.5 text-left font-medium">Signal / Exit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                  {filteredTrades.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center font-sans text-slate-500 dark:text-slate-400">
                        No trades match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTrades.map((t) => {
                      const focused = focusedTradeId === t.id;
                      return (
                        <tr
                          key={t.id}
                          onClick={() => onSelectTrade(t.id)}
                          className={`cursor-pointer transition-colors ${
                            focused
                              ? 'bg-sky-500/10'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2 px-2.5 text-slate-500">{t.id}</td>
                          <td
                            className={`py-2 px-2.5 font-sans font-medium ${
                              t.direction === 'long'
                                ? 'text-sky-600 dark:text-sky-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {t.direction === 'long' ? 'Long' : 'Short'}
                            {t.isOpen ? ' (Open)' : ''}
                          </td>
                          <td className="py-2 px-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {t.entryDate}
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-800 dark:text-slate-200">
                            {t.entryPrice.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {t.isOpen ? '—' : t.exitDate}
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-800 dark:text-slate-200">
                            {t.exitPrice.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-500">
                            {t.qty.toFixed(2)}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right font-medium ${
                              t.netPnl >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatSignedCurrency(t.netPnl)}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right ${
                              t.returnPct >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatPct(t.returnPct, 2, true)}
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-500">{t.barsHeld}</td>
                          <td className="py-2 px-2.5 font-sans text-slate-600 dark:text-slate-400 truncate max-w-[200px]">
                            {t.entryComment} → {t.exitComment}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'optimizer' && (
          <div className="p-4 flex flex-col gap-4">
            {numericInputs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add at least one <code className="font-mono">input.int()</code> or{' '}
                <code className="font-mono">input.float()</code> parameter in your Pine Script to run a grid sweep.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Primary Parameter
                    </label>
                    <select
                      value={effectiveP1?.varName || ''}
                      onChange={(e) => initParamDefaults(e.target.value, 1)}
                      className="bg-white dark:bg-[#131c2c] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                    >
                      {numericInputs.map((i) => (
                        <option key={i.varName} value={i.varName}>
                          {i.title} ({i.varName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <NumField label="Min" value={p1Min} onChange={setP1Min} />
                  <NumField label="Max" value={p1Max} onChange={setP1Max} />
                  <NumField label="Step" value={p1Step} onChange={setP1Step} />

                  <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Second Parameter (Optional)
                    </label>
                    <select
                      value={effectiveP2?.varName || ''}
                      onChange={(e) => {
                        if (!e.target.value) setP2Name('');
                        else initParamDefaults(e.target.value, 2);
                      }}
                      className="bg-white dark:bg-[#131c2c] border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                    >
                      <option value="">None (1D Sweep)</option>
                      {numericInputs
                        .filter((i) => i.varName !== effectiveP1?.varName)
                        .map((i) => (
                          <option key={i.varName} value={i.varName}>
                            {i.title} ({i.varName})
                          </option>
                        ))}
                    </select>
                  </div>

                  {effectiveP2 && (
                    <>
                      <NumField label="Min" value={p2Min} onChange={setP2Min} />
                      <NumField label="Max" value={p2Max} onChange={setP2Max} />
                      <NumField label="Step" value={p2Step} onChange={setP2Step} />
                    </>
                  )}

                  <button
                    type="button"
                    onClick={handleRunSweep}
                    disabled={sweepRunning}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-md disabled:opacity-50 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{sweepRunning ? 'Running...' : 'Run Sweep'}</span>
                  </button>
                </div>

                {sweepResults.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Configure ranges and run a sweep to rank parameter combinations by Sharpe ratio.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse font-mono tabular-nums">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 px-2 text-left font-medium">{effectiveP1?.varName}</th>
                          {effectiveP2 && (
                            <th className="py-2 px-2 text-left font-medium">{effectiveP2.varName}</th>
                          )}
                          <th className="py-2 px-2 text-right font-medium">Sharpe</th>
                          <th className="py-2 px-2 text-right font-medium">Net Return</th>
                          <th className="py-2 px-2 text-right font-medium">Max DD</th>
                          <th className="py-2 px-2 text-right font-medium">Profit Factor</th>
                          <th className="py-2 px-2 text-right font-medium">Win Rate</th>
                          <th className="py-2 px-2 text-right font-medium">Trades</th>
                          <th className="py-2 px-2 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {sweepResults.slice(0, 20).map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-1.5 px-2 text-slate-800 dark:text-slate-100">
                              {row.param1Value}
                            </td>
                            {effectiveP2 && (
                              <td className="py-1.5 px-2 text-slate-800 dark:text-slate-100">
                                {row.param2Value}
                              </td>
                            )}
                            <td className="py-1.5 px-2 text-right font-semibold text-sky-600 dark:text-sky-400">
                              {row.sharpeRatio.toFixed(2)}
                            </td>
                            <td
                              className={`py-1.5 px-2 text-right ${
                                row.netProfitPct >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatPct(row.netProfitPct, 2, true)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-rose-600 dark:text-rose-400">
                              {formatPct(-row.maxDrawdownPct, 2)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                              {row.profitFactor >= 99 ? '∞' : row.profitFactor.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                              {formatPct(row.winRatePct, 1)}
                            </td>
                            <td className="py-1.5 px-2 text-right text-slate-500">
                              {row.totalTrades}
                            </td>
                            <td className="py-1.5 px-2 text-right font-sans">
                              <button
                                type="button"
                                onClick={() => {
                                  const next: PineInputOverrides = {
                                    ...inputOverrides,
                                    [effectiveP1!.varName]: row.param1Value,
                                  };
                                  if (effectiveP2 && row.param2Value !== undefined) {
                                    next[effectiveP2.varName] = row.param2Value;
                                  }
                                  onApplySweepParams(next);
                                  setTab('overview');
                                }}
                                className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                              >
                                Apply
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'console' && (
          <div className="p-3 font-mono text-xs divide-y divide-slate-100 dark:divide-slate-800/60">
            {result.diagnostics.map((d, idx) => (
              <div
                key={idx}
                onClick={() => d.line > 0 && onJumpToLine(d.line)}
                className="py-2 flex items-start gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded cursor-pointer"
              >
                <span
                  className={`uppercase text-[10px] font-semibold w-14 shrink-0 ${
                    d.severity === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : d.severity === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-sky-600 dark:text-sky-400'
                  }`}
                >
                  {d.severity}
                </span>
                <span className="text-slate-400 w-12 shrink-0 tabular-nums">Ln {d.line}</span>
                <span className="text-slate-800 dark:text-slate-200">{d.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const MetricCell: React.FC<{
  label: string;
  value: string;
  sub: string;
  tone: 'pos' | 'neg' | 'neutral';
}> = ({ label, value, sub, tone }) => (
  <div className="px-3 py-2.5 flex flex-col gap-0.5">
    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{label}</span>
    <span
      className={`text-sm font-semibold font-mono tabular-nums ${
        tone === 'pos'
          ? 'text-emerald-600 dark:text-emerald-400'
          : tone === 'neg'
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-slate-900 dark:text-slate-100'
      }`}
    >
      {value}
    </span>
    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
      {sub}
    </span>
  </div>
);

const PerfRow: React.FC<{ label: string; all: string; long: string; short: string }> = ({
  label,
  all,
  long,
  short,
}) => (
  <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
    <td className="py-1.5 font-sans text-slate-600 dark:text-slate-300">{label}</td>
    <td className="py-1.5 text-right text-slate-900 dark:text-slate-100">{all}</td>
    <td className="py-1.5 text-right text-slate-700 dark:text-slate-300">{long}</td>
    <td className="py-1.5 text-right text-slate-700 dark:text-slate-300">{short}</td>
  </tr>
);

const RiskLine: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800/50">
    <span className="font-sans text-slate-500 dark:text-slate-400">{label}</span>
    <span className="text-slate-800 dark:text-slate-100">{value}</span>
  </div>
);

const SortTh: React.FC<{
  label: string;
  active: boolean;
  onClick: () => void;
  align: 'left' | 'right';
}> = ({ label, active, onClick, align }) => (
  <th className={`py-2 px-2.5 font-medium ${align === 'right' ? 'text-right' : 'text-left'}`}>
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer ${
        active ? 'text-sky-600 dark:text-sky-400' : ''
      }`}
    >
      <span>{label}</span>
      <ArrowUpDown className="w-3 h-3" />
    </button>
  </th>
);

const NumField: React.FC<{
  label: string;
  value: number;
  onChange: (n: number) => void;
}> = ({ label, value, onChange }) => (
  <div className="flex flex-col gap-1">
    <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</label>
    <input
      type="number"
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
      className="w-20 bg-white dark:bg-[#131c2c] border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-100"
    />
  </div>
);
