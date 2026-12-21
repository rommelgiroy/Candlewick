import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Calendar,
  CheckCircle2,
  Download,
  Loader2,
  X,
} from 'lucide-react';
import {
  CCXT_EXCHANGES,
  exportOhlcvCsv,
  fetchHistoricalToPresent,
  type HistoricalDownloadResult,
  isCryptoPair,
  TICKER_PRESETS,
  TIMEFRAME_OPTIONS,
} from '../data/marketData';
import type { CcxtExchangeId, Timeframe } from '../types/trading';
import { getDisplaySymbol } from '../utils/marketSpecs';

interface HistoricalDataModalProps {
  initialSymbol: string;
  initialInterval: Timeframe;
  initialExchange: CcxtExchangeId;
  initialFromDate?: string;
  onLoadDataset: (dataset: HistoricalDownloadResult) => void;
  onClose: () => void;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function defaultFromDate(yearsBack = 1): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - yearsBack);
  return toIsoDate(d);
}

const QUICK_RANGES: Array<{ id: string; label: string }> = [
  { id: '3m', label: '3M' },
  { id: '6m', label: '6M' },
  { id: 'ytd', label: 'YTD' },
  { id: '1y', label: '1Y' },
  { id: '2y', label: '2Y' },
  { id: '3y', label: '3Y' },
  { id: '5y', label: '5Y' },
];

export const HistoricalDataModal: React.FC<HistoricalDataModalProps> = ({
  initialSymbol,
  initialInterval,
  initialExchange,
  initialFromDate,
  onLoadDataset,
  onClose,
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setInterval] = useState<Timeframe>(initialInterval);
  const [exchange, setExchange] = useState<CcxtExchangeId>(initialExchange);
  const [fromDate, setFromDate] = useState(initialFromDate || defaultFromDate(1));
  const [usePresent, setUsePresent] = useState(true);
  const [toDate, setToDate] = useState(todayIso);
  const [activePreset, setActivePreset] = useState<string>(initialFromDate ? '' : '1y');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HistoricalDownloadResult | null>(null);

  const isCrypto = isCryptoPair(symbol.trim().toUpperCase());

  const groupedPresets = useMemo(() => {
    const groups: Record<string, typeof TICKER_PRESETS> = {
      Crypto: [],
      Forex: [],
      Futures: [],
      'Equities & ETFs': [],
    };
    for (const p of TICKER_PRESETS) {
      if (p.assetClass === 'Crypto') groups.Crypto.push(p);
      else if (p.assetClass === 'Forex') groups.Forex.push(p);
      else if (p.assetClass === 'Futures') groups.Futures.push(p);
      else groups['Equities & ETFs'].push(p);
    }
    return groups;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const applyQuickRange = (id: string) => {
    const anchor = new Date(`${usePresent ? todayIso : toDate}T00:00:00Z`);
    const next = new Date(anchor);
    if (id === '3m') next.setUTCMonth(next.getUTCMonth() - 3);
    else if (id === '6m') next.setUTCMonth(next.getUTCMonth() - 6);
    else if (id === 'ytd') next.setUTCMonth(0, 1);
    else if (id === '1y') next.setUTCFullYear(next.getUTCFullYear() - 1);
    else if (id === '2y') next.setUTCFullYear(next.getUTCFullYear() - 2);
    else if (id === '3y') next.setUTCFullYear(next.getUTCFullYear() - 3);
    else if (id === '5y') next.setUTCFullYear(next.getUTCFullYear() - 5);
    setFromDate(toIsoDate(next));
    setActivePreset(id);
    setError(null);
  };

  const handleFetch = async () => {
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanSym) {
      setError('Enter a valid ticker or trading pair.');
      return;
    }
    const effectiveTo = usePresent ? todayIso : toDate;
    if (!fromDate || fromDate >= effectiveTo) {
      setError('"From" date must be earlier than the end date.');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await fetchHistoricalToPresent({
        symbol: cleanSym,
        exchange,
        interval,
        fromDate,
        toDate: usePresent ? undefined : toDate,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch historical data.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!result) return;
    exportOhlcvCsv(result.symbol, result.actualInterval, result.bars, result.fromDate, result.toDate);
  };

  const handleLoad = () => {
    if (!result) return;
    onLoadDataset(result);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-[#0fa981]" />
            <div>
              <h2 className="text-sm font-semibold text-[#111113] dark:text-white leading-tight">
                Download Historical Data
              </h2>
              <p className="text-[11px] text-[#7a7a82]">
                Fetch OHLCV candles from any start date to present for backtesting or CSV export
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="p-1 rounded text-[#7a7a82] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <div className="p-4 space-y-4">
          {/* Symbol, Timeframe, Exchange */}
          <div className={`grid gap-3 ${isCrypto ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                Symbol
              </label>
              <input
                type="text"
                list="history-symbol-presets"
                value={symbol}
                onChange={(e) => {
                  setSymbol(e.target.value.toUpperCase());
                  setResult(null);
                  setError(null);
                }}
                placeholder="BTC/USDT, EURUSD=X, ES=F"
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#2e2e33] bg-[#f8f8fa] dark:bg-[#121214] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981]"
              />
              <datalist id="history-symbol-presets">
                {Object.values(groupedPresets)
                  .flat()
                  .map((p) => (
                    <option key={p.symbol} value={p.symbol}>
                      {p.name} ({p.assetClass})
                    </option>
                  ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                Timeframe
              </label>
              <select
                value={interval}
                onChange={(e) => {
                  setInterval(e.target.value as Timeframe);
                  setResult(null);
                  setError(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#2e2e33] bg-[#f8f8fa] dark:bg-[#121214] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981] cursor-pointer"
              >
                {TIMEFRAME_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({opt.group})
                  </option>
                ))}
              </select>
            </div>

            {isCrypto && (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                  Exchange
                </label>
                <select
                  value={exchange}
                  onChange={(e) => {
                    setExchange(e.target.value as CcxtExchangeId);
                    setResult(null);
                    setError(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-[#e4e4e7] dark:border-[#2e2e33] bg-[#f8f8fa] dark:bg-[#121214] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981] cursor-pointer"
                >
                  {CCXT_EXCHANGES.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Quick Range Presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa]">
                <Calendar className="w-3.5 h-3.5" />
                <span>Date Range</span>
              </span>
              <div className="flex items-center gap-0.5 bg-[#f4f4f6] dark:bg-[#121214] p-0.5 rounded border border-[#e4e4e7]/70 dark:border-[#262629]">
                {QUICK_RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => applyQuickRange(r.id)}
                    className={`px-2 py-0.5 text-[10px] font-mono font-medium rounded transition-colors cursor-pointer ${
                      activePreset === r.id
                        ? 'bg-[#0fa981] text-white'
                        : 'text-[#7a7a82] hover:text-[#111113] dark:hover:text-white hover:bg-white dark:hover:bg-[#232327]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[10px] uppercase tracking-wider text-[#7a7a82]">
                  From
                </label>
                <input
                  type="date"
                  value={fromDate}
                  max={usePresent ? todayIso : toDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setActivePreset('');
                    setError(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#2e2e33] bg-[#f8f8fa] dark:bg-[#121214] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[10px] uppercase tracking-wider text-[#7a7a82]">
                    To
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#52525b] dark:text-[#a1a1aa] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={usePresent}
                      onChange={(e) => {
                        setUsePresent(e.target.checked);
                        if (e.target.checked) setToDate(todayIso);
                        setError(null);
                      }}
                      className="accent-[#0fa981] rounded cursor-pointer"
                    />
                    <span>Present (Today)</span>
                  </label>
                </div>
                <input
                  type="date"
                  value={usePresent ? todayIso : toDate}
                  min={fromDate || undefined}
                  max={todayIso}
                  disabled={usePresent}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setActivePreset('');
                    setError(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#2e2e33] bg-[#f8f8fa] dark:bg-[#121214] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Asset-specific depth note */}
          <div className="text-[11px] text-[#7a7a82] leading-snug">
            {isCrypto
              ? 'Crypto downloads paginate automatically up to 20,000 candles directly from the selected exchange.'
              : 'Daily/Weekly FX, Futures, and Equities support multi-year history. Intraday Yahoo feeds cap at ~7d (1m), ~60d (5m–30m), and ~730d (1H).'}
          </div>

          {/* Error state */}
          {error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-[#e53945]/40 bg-[#e53945]/10 text-xs text-[#e53945]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Result Summary */}
          {result && (
            <div className="rounded-md border border-[#0fa981]/40 bg-[#0fa981]/5 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0fa981]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Fetched {result.count.toLocaleString()} candles for {getDisplaySymbol(result.symbol)}
                  </span>
                </div>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-[#121214] border border-[#e4e4e7] dark:border-[#262629] text-[#52525b] dark:text-[#a1a1aa]">
                  {result.source === 'ccxt' ? `${result.exchange} · CCXT` : 'Yahoo Finance'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums pt-0.5">
                <div>
                  <div className="text-[10px] font-sans text-[#7a7a82]">Actual Start</div>
                  <div className="text-[#111113] dark:text-white font-medium">{result.fromDate}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#7a7a82]">Actual End</div>
                  <div className="text-[#111113] dark:text-white font-medium">{result.toDate}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#7a7a82]">Interval</div>
                  <div className="text-[#111113] dark:text-white font-medium">{result.actualInterval}</div>
                </div>
              </div>

              {result.notice && (
                <div className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded px-2 py-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{result.notice}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#141416]">
          <button
            type="button"
            onClick={handleFetch}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded text-white bg-[#0fa981] hover:bg-[#0d9470] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Fetching…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{result ? 'Re-fetch Data' : 'Fetch Data'}</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-2">
            {result ? (
              <>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#e4e4e7] dark:border-[#323236] bg-white dark:bg-[#1f1f23] text-[#111113] dark:text-[#e4e4e7] hover:border-[#0fa981] hover:text-[#0fa981] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoad}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded text-white bg-[#2962ff] hover:bg-[#1e53e5] transition-colors cursor-pointer"
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  <span>Load into Backtest</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-medium rounded text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
