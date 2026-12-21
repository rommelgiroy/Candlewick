import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  Columns2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { fetchMarketDataset, TICKER_PRESETS } from '../data/marketData';
import type {
  CcxtExchangeId,
  LiveTickerSnapshot,
  OHLCVBar,
  Timeframe,
} from '../types/trading';
import {
  formatAssetPrice,
  getAssetCategory,
  getDisplaySymbol,
  type AssetCategory,
} from '../utils/marketSpecs';
import { formatPct } from '../utils/storage';

type TrendDir = 'up' | 'down' | 'flat';
type SortKey = 'symbol' | 'changePct' | 'rsi14' | 'atrPct' | 'relVolume' | 'rangePos' | 'score';

interface ScannerRow {
  symbol: string;
  displaySymbol: string;
  name: string;
  assetClass: AssetCategory;
  lastPrice: number;
  changePct: number;
  mtf: Record<'15m' | '1h' | '4h' | '1d', TrendDir>;
  rsi14: number | null;
  atrPct: number | null;
  relVolume: number | null;
  rangePos: number | null;
  score: number;
  updatedAt: number;
  error?: boolean;
}

const MTF_FRAMES: Array<'15m' | '1h' | '4h' | '1d'> = ['15m', '1h', '4h', '1d'];
const SCANNER_CACHE_MS = 90_000;

function calcEma(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

function calcTrend(bars: OHLCVBar[]): TrendDir {
  if (bars.length < 22) return 'flat';
  const closes = bars.map((b) => b.close);
  const fast = calcEma(closes, 9);
  const slow = calcEma(closes, 21);
  const last = closes.length - 1;
  const f = fast[last];
  const s = slow[last];
  if (!Number.isFinite(f) || !Number.isFinite(s) || s === 0) return 'flat';
  const diffPct = ((f - s) / s) * 100;
  if (diffPct > 0.04) return 'up';
  if (diffPct < -0.04) return 'down';
  return 'flat';
}

function calcRsi14(bars: OHLCVBar[]): number | null {
  if (bars.length < 16) return null;
  let gains = 0;
  let losses = 0;
  for (let i = bars.length - 14; i < bars.length; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff > 0) gains += diff;
    else losses += -diff;
  }
  const avgGain = gains / 14;
  const avgLoss = losses / 14;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function calcAtrPct(bars: OHLCVBar[]): number | null {
  if (bars.length < 16) return null;
  let sum = 0;
  for (let i = bars.length - 14; i < bars.length; i++) {
    const b = bars[i];
    const prev = bars[i - 1].close;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - prev), Math.abs(b.low - prev));
    sum += tr;
  }
  const last = bars[bars.length - 1].close;
  if (last <= 0) return null;
  return ((sum / 14) / last) * 100;
}

function calcRelVolume(bars: OHLCVBar[]): number | null {
  if (bars.length < 21) return null;
  const slice = bars.slice(bars.length - 21, bars.length - 1);
  const avg = slice.reduce((acc, b) => acc + (b.volume || 0), 0) / slice.length;
  const cur = bars[bars.length - 1].volume || 0;
  if (avg <= 0 || cur <= 0) return null;
  return cur / avg;
}

function calcRangePos(bars: OHLCVBar[]): number | null {
  if (bars.length < 20) return null;
  const slice = bars.slice(-24);
  const hi = Math.max(...slice.map((b) => b.high));
  const lo = Math.min(...slice.map((b) => b.low));
  const last = slice[slice.length - 1].close;
  if (hi <= lo) return null;
  return Math.max(0, Math.min(100, ((last - lo) / (hi - lo)) * 100));
}

function trendScore(mtf: Record<'15m' | '1h' | '4h' | '1d', TrendDir>): number {
  let s = 0;
  for (const tf of MTF_FRAMES) {
    if (mtf[tf] === 'up') s += 1;
    else if (mtf[tf] === 'down') s -= 1;
  }
  return s;
}

const trendCache = new Map<string, { trend: TrendDir; bars: OHLCVBar[]; ts: number }>();

interface MarketScannerViewProps {
  exchange: CcxtExchangeId;
  liveTickers: Record<string, LiveTickerSnapshot>;
  onOpenSymbol: (symbol: string, tf?: Timeframe) => void;
  onOpenInPane2: (symbol: string) => void;
  onQuickAlert: (symbol: string, price: number) => void;
  onClose: () => void;
}

const CATEGORIES: Array<'All' | AssetCategory> = ['All', 'Crypto', 'Forex', 'Futures', 'Equities'];

export const MarketScannerView: React.FC<MarketScannerViewProps> = ({
  exchange,
  liveTickers,
  onOpenSymbol,
  onOpenInPane2,
  onQuickAlert,
  onClose,
}) => {
  const [category, setCategory] = useState<'All' | AssetCategory>('All');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [rows, setRows] = useState<Record<string, ScannerRow>>({});
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const abortSeqRef = useRef(0);

  const universe = useMemo(() => {
    return TICKER_PRESETS.filter((p) => {
      const cat = getAssetCategory(p.symbol);
      if (category !== 'All' && cat !== category) return false;
      return true;
    });
  }, [category]);

  const runScan = useCallback(
    async (force = false) => {
      const seq = ++abortSeqRef.current;
      const targets = universe;
      setScanning(true);
      setProgress({ done: 0, total: targets.length });

      const fetchFrame = async (sym: string, tf: '15m' | '1h' | '4h' | '1d') => {
        const key = `${sym}:${tf}:6mo`;
        const cached = trendCache.get(key);
        if (!force && cached && Date.now() - cached.ts < SCANNER_CACHE_MS) {
          return cached;
        }
        try {
          const ds = await fetchMarketDataset(sym, tf, '6mo', exchange);
          const entry = { trend: calcTrend(ds.bars), bars: ds.bars, ts: Date.now() };
          trendCache.set(key, entry);
          return entry;
        } catch {
          return null;
        }
      };

      const batchSize = 3;
      for (let i = 0; i < targets.length; i += batchSize) {
        if (seq !== abortSeqRef.current) return;
        const batch = targets.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (preset) => {
            const sym = preset.symbol;
            const [r15, r1h, r4h, r1d] = await Promise.all([
              fetchFrame(sym, '15m'),
              fetchFrame(sym, '1h'),
              fetchFrame(sym, '4h'),
              fetchFrame(sym, '1d'),
            ]);
            if (seq !== abortSeqRef.current) return;
            const primaryBars = r1h?.bars ?? r4h?.bars ?? r1d?.bars ?? [];
            const ticker = liveTickers[sym];
            const lastBar = primaryBars[primaryBars.length - 1];
            const dBars = r1d?.bars ?? primaryBars;
            const dPrev = dBars.length >= 2 ? dBars[dBars.length - 2].close : 0;
            const dLast = dBars.length >= 1 ? dBars[dBars.length - 1].close : 0;
            const fallbackChg = dPrev > 0 ? ((dLast - dPrev) / dPrev) * 100 : 0;

            const mtf: Record<'15m' | '1h' | '4h' | '1d', TrendDir> = {
              '15m': r15?.trend ?? 'flat',
              '1h': r1h?.trend ?? 'flat',
              '4h': r4h?.trend ?? 'flat',
              '1d': r1d?.trend ?? 'flat',
            };

            const nextRow: ScannerRow = {
              symbol: sym,
              displaySymbol: getDisplaySymbol(sym),
              name: preset.name,
              assetClass: getAssetCategory(sym),
              lastPrice: ticker?.last ?? lastBar?.close ?? dLast ?? preset.basePrice,
              changePct: typeof ticker?.changePct === 'number' ? ticker.changePct : fallbackChg,
              mtf,
              rsi14: calcRsi14(r1h?.bars ?? []),
              atrPct: calcAtrPct(r1h?.bars ?? []),
              relVolume: calcRelVolume(r1h?.bars ?? []),
              rangePos: calcRangePos(r1h?.bars ?? []),
              score: trendScore(mtf),
              updatedAt: Date.now(),
              error: !r15 && !r1h && !r4h && !r1d,
            };

            setRows((prev) => ({ ...prev, [sym]: nextRow }));
          })
        );
        if (seq !== abortSeqRef.current) return;
        setProgress({ done: Math.min(targets.length, i + batchSize), total: targets.length });
      }
      if (seq === abortSeqRef.current) {
        setScanning(false);
      }
    },
    [universe, exchange, liveTickers]
  );

  useEffect(() => {
    void runScan(false);
    return () => {
      abortSeqRef.current += 1;
    };
  }, [category, exchange]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\//g, '');
    const list = universe
      .map((p) => {
        const existing = rows[p.symbol];
        if (!existing) return null;
        const ticker = liveTickers[p.symbol];
        return ticker
          ? {
              ...existing,
              lastPrice: ticker.last ?? existing.lastPrice,
              changePct:
                typeof ticker.changePct === 'number' ? ticker.changePct : existing.changePct,
            }
          : existing;
      })
      .filter((r): r is ScannerRow => {
        if (!r) return false;
        if (!q) return true;
        const ds = r.displaySymbol.toLowerCase().replace(/\//g, '');
        return (
          ds.includes(q) ||
          r.symbol.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q)
        );
      });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'symbol') {
        cmp = a.displaySymbol.localeCompare(b.displaySymbol);
      } else {
        const av = a[sortKey] ?? -Infinity;
        const bv = b[sortKey] ?? -Infinity;
        cmp = av - bv;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [universe, rows, liveTickers, query, sortKey, sortDir]);

  const renderTrendCell = (dir: TrendDir) => {
    if (dir === 'up') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[#0fa981] font-medium">
          <ArrowUp className="w-3 h-3" />
          <span>Up</span>
        </span>
      );
    }
    if (dir === 'down') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[#e53945] font-medium">
          <ArrowDown className="w-3 h-3" />
          <span>Dn</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-[#7a7a82]">
        <ArrowRight className="w-3 h-3" />
        <span>Flat</span>
      </span>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#121212] text-[#111113] dark:text-[#e4e4e7] overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-3 border-b border-[#e4e4e7] dark:border-[#242427] bg-[#f8f8fa] dark:bg-[#141416] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div>
            <h2 className="text-sm font-semibold text-[#111113] dark:text-white leading-tight">
              Market Scanner & Multi-Timeframe Matrix
            </h2>
            <p className="text-[11px] text-[#71717a]">
              EMA 9/21 trend alignment across 15m, 1H, 4H, 1D · RSI(14) · ATR% · Relative Volume
            </p>
          </div>
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#e4e4e7]/70 dark:bg-[#1e1e22]">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat
                    ? 'bg-white dark:bg-[#2a2a30] text-[#111113] dark:text-white shadow-sm'
                    : 'text-[#52525b] dark:text-[#a1a1aa] hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter symbol..."
              className="pl-7 pr-2.5 py-1.5 text-xs w-44 rounded-md border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#121212] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981]"
            />
          </div>
          <button
            type="button"
            onClick={() => void runScan(true)}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] hover:border-[#0fa981]/60 text-[#111113] dark:text-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin text-[#0fa981]' : ''}`} />
            <span>
              {scanning ? `Scanning ${progress.done}/${progress.total}` : 'Refresh'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to chart"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#242427] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Data Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-xs border-collapse font-mono tabular-nums">
          <thead className="sticky top-0 z-10 bg-[#f4f4f6] dark:bg-[#18181a] border-b border-[#e4e4e7] dark:border-[#242427] text-[11px] font-sans text-[#71717a]">
            <tr className="h-9">
              <th className="py-2 px-4 text-left font-medium">
                <button type="button" onClick={() => handleSort('symbol')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  Market {sortKey === 'symbol' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-3 text-right font-medium">Last</th>
              <th className="py-2 px-3 text-right font-medium">
                <button type="button" onClick={() => handleSort('changePct')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  24h % {sortKey === 'changePct' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-2 text-center font-medium">15m</th>
              <th className="py-2 px-2 text-center font-medium">1H</th>
              <th className="py-2 px-2 text-center font-medium">4H</th>
              <th className="py-2 px-2 text-center font-medium">1D</th>
              <th className="py-2 px-3 text-right font-medium">
                <button type="button" onClick={() => handleSort('score')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  Bias {sortKey === 'score' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-3 text-right font-medium">
                <button type="button" onClick={() => handleSort('rsi14')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  RSI(14) {sortKey === 'rsi14' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-3 text-right font-medium">
                <button type="button" onClick={() => handleSort('atrPct')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  ATR% {sortKey === 'atrPct' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-3 text-right font-medium">
                <button type="button" onClick={() => handleSort('relVolume')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  Rel Vol {sortKey === 'relVolume' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-3 text-left font-medium w-28">
                <button type="button" onClick={() => handleSort('rangePos')} className="hover:text-[#111113] dark:hover:text-white cursor-pointer">
                  24h Range {sortKey === 'rangePos' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2 px-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e4e7]/70 dark:divide-[#242427]/70">
            {filtered.length === 0 && scanning ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="h-10 animate-pulse">
                  <td colSpan={13} className="px-4 py-2">
                    <div className="h-4 rounded bg-[#f4f4f6] dark:bg-[#1e1e22]" />
                  </td>
                </tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-12 text-center font-sans text-xs text-[#71717a]">
                  No markets match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const biasLabel =
                  row.score >= 3
                    ? 'Strong Bull'
                    : row.score >= 1
                      ? 'Bullish'
                      : row.score <= -3
                        ? 'Strong Bear'
                        : row.score <= -1
                          ? 'Bearish'
                          : 'Neutral';
                const biasClass =
                  row.score > 0
                    ? 'text-[#0fa981]'
                    : row.score < 0
                      ? 'text-[#e53945]'
                      : 'text-[#71717a]';
                return (
                  <tr
                    key={row.symbol}
                    onClick={() => onOpenSymbol(row.symbol)}
                    className="h-10 hover:bg-[#f4f4f6]/80 dark:hover:bg-[#18181a]/90 transition-colors cursor-pointer"
                  >
                    <td className="py-2 px-4 font-sans whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#111113] dark:text-white">
                          {row.displaySymbol}
                        </span>
                        <span className="text-[11px] text-[#71717a]">
                          {row.assetClass}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-[#111113] dark:text-white whitespace-nowrap">
                      {formatAssetPrice(row.lastPrice, row.symbol)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        row.changePct >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                      }`}
                    >
                      {formatPct(row.changePct, 2, true)}
                    </td>
                    <td className="py-2 px-2 text-center text-[11px] whitespace-nowrap">
                      {renderTrendCell(row.mtf['15m'])}
                    </td>
                    <td className="py-2 px-2 text-center text-[11px] whitespace-nowrap">
                      {renderTrendCell(row.mtf['1h'])}
                    </td>
                    <td className="py-2 px-2 text-center text-[11px] whitespace-nowrap">
                      {renderTrendCell(row.mtf['4h'])}
                    </td>
                    <td className="py-2 px-2 text-center text-[11px] whitespace-nowrap">
                      {renderTrendCell(row.mtf['1d'])}
                    </td>
                    <td className={`py-2 px-3 text-right font-sans font-medium text-[11px] whitespace-nowrap ${biasClass}`}>
                      {biasLabel}
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        row.rsi14 === null
                          ? 'text-[#71717a]'
                          : row.rsi14 >= 70
                            ? 'text-[#e53945]'
                            : row.rsi14 <= 30
                              ? 'text-[#0fa981]'
                              : 'text-[#52525b] dark:text-[#d4d4d8]'
                      }`}
                    >
                      {row.rsi14 !== null ? row.rsi14.toFixed(1) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-[#52525b] dark:text-[#d4d4d8] whitespace-nowrap">
                      {row.atrPct !== null ? `${row.atrPct.toFixed(2)}%` : '—'}
                    </td>
                    <td
                      className={`py-2 px-3 text-right whitespace-nowrap ${
                        row.relVolume !== null && row.relVolume >= 1.5
                          ? 'text-[#d97706] font-semibold'
                          : 'text-[#52525b] dark:text-[#d4d4d8]'
                      }`}
                    >
                      {row.relVolume !== null ? `${row.relVolume.toFixed(2)}×` : '—'}
                    </td>
                    <td className="py-2 px-3">
                      {row.rangePos !== null ? (
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 h-1.5 rounded-full bg-[#e4e4e7] dark:bg-[#262629] overflow-hidden">
                            <div
                              className="h-full bg-[#0fa981]"
                              style={{ width: `${row.rangePos}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-[#71717a] w-7 text-right">
                            {Math.round(row.rangePos)}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#71717a]">—</span>
                      )}
                    </td>
                    <td
                      className="py-2 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenInPane2(row.symbol)}
                          title="Open in side-by-side Pane 2"
                          className="p-1 rounded text-[#71717a] hover:text-[#0fa981] hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] cursor-pointer"
                        >
                          <Columns2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickAlert(row.symbol, row.lastPrice)}
                          title="Create price alert"
                          className="p-1 rounded text-[#71717a] hover:text-[#0fa981] hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] cursor-pointer"
                        >
                          <Bell className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
