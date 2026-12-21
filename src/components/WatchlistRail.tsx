import React, { useMemo, useState } from 'react';
import { Bell, Search, X } from 'lucide-react';
import {
  CCXT_EXCHANGES,
  TICKER_PRESETS,
  isCryptoPair,
  isForexSymbol,
} from '../data/marketData';
import type { CcxtExchangeId, LiveTickerSnapshot, MarketDataset } from '../types/trading';
import { generateReferenceDataset } from '../data/marketData';
import { formatPct } from '../utils/storage';

type SortKey = 'default' | 'chg_desc' | 'chg_asc' | 'range_desc' | 'symbol';

interface WatchlistRailProps {
  activeSymbol: string;
  activeExchange: CcxtExchangeId;
  activeDataset: MarketDataset;
  liveTickers?: Record<string, LiveTickerSnapshot>;
  onSelectSymbol: (symbol: string) => void;
  onQuickAlert?: (symbol: string, price: number) => void;
}

export const WatchlistRail: React.FC<WatchlistRailProps> = ({
  activeSymbol,
  activeExchange,
  activeDataset,
  liveTickers = {},
  onSelectSymbol,
  onQuickAlert,
}) => {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('default');

  const exchangeName =
    CCXT_EXCHANGES.find((e) => e.id === activeExchange)?.name ?? activeExchange.toUpperCase();

  const sections = useMemo(() => {
    const buildQuote = (preset: (typeof TICKER_PRESETS)[number]) => {
      const live = liveTickers[preset.symbol];
      if (live && Number.isFinite(live.last) && live.last > 0) {
        const rangePct =
          live.high && live.low && live.low > 0 ? ((live.high - live.low) / live.low) * 100 : null;
        return {
          symbol: preset.symbol,
          name: preset.name,
          assetClass: preset.assetClass,
          price: live.last,
          chgPct: live.changePct ?? 0,
          rangePct,
          volume: live.quoteVolume ?? null,
          isLive: true,
        };
      }
      const isMatch =
        preset.symbol === activeSymbol ||
        (isCryptoPair(preset.symbol) &&
          isCryptoPair(activeSymbol) &&
          preset.symbol.split('/')[0] === activeSymbol.split('/')[0]);
      const ds =
        isMatch && activeDataset.bars.length >= 2
          ? activeDataset
          : generateReferenceDataset(preset.symbol, '1d', '6mo', activeExchange);
      const last = ds.bars[ds.bars.length - 1];
      const prev = ds.bars[Math.max(0, ds.bars.length - 2)];
      const chg = last && prev ? last.close - prev.close : 0;
      const chgPct = prev && prev.close > 0 ? (chg / prev.close) * 100 : 0;
      const rangePct =
        last && last.low > 0 ? ((last.high - last.low) / last.low) * 100 : null;
      return {
        symbol: preset.symbol,
        name: preset.name,
        assetClass: preset.assetClass,
        price: last?.close ?? preset.basePrice,
        chgPct,
        rangePct,
        volume: last?.volume ?? null,
        isLive: isMatch && (activeDataset.source === 'ccxt' || activeDataset.source === 'yahoo'),
      };
    };

    const q = search.trim().toLowerCase();
    const qCompact = q.replace(/\//g, '');
    const filterAndSort = (list: ReturnType<typeof buildQuote>[]) => {
      const filtered = q
        ? list.filter(
            (item) =>
              item.symbol.toLowerCase().includes(q) ||
              item.symbol.toLowerCase().includes(qCompact) ||
              item.name.toLowerCase().includes(q)
          )
        : list;
      if (sortBy === 'default') return filtered;
      return [...filtered].sort((a, b) => {
        if (sortBy === 'chg_desc') return b.chgPct - a.chgPct;
        if (sortBy === 'chg_asc') return a.chgPct - b.chgPct;
        if (sortBy === 'range_desc') return (b.rangePct ?? -1) - (a.rangePct ?? -1);
        return a.symbol.localeCompare(b.symbol);
      });
    };

    const all = TICKER_PRESETS.map(buildQuote);
    return {
      crypto: filterAndSort(all.filter((item) => item.assetClass === 'Crypto')),
      forex: filterAndSort(all.filter((item) => item.assetClass === 'Forex')),
      futures: filterAndSort(all.filter((item) => item.assetClass === 'Futures')),
      equities: filterAndSort(
        all.filter(
          (item) =>
            item.assetClass !== 'Crypto' &&
            item.assetClass !== 'Forex' &&
            item.assetClass !== 'Futures'
        )
      ),
    };
  }, [activeSymbol, activeDataset, activeExchange, liveTickers, search, sortBy]);

  const formatQuotePrice = (symbol: string, p: number) => {
    if (isForexSymbol(symbol)) {
      return symbol.toUpperCase().includes('JPY') ? p.toFixed(3) : p.toFixed(5);
    }
    return p >= 1000
      ? p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : p >= 1
        ? p.toFixed(2)
        : p >= 0.01
          ? p.toFixed(4)
          : p.toFixed(6);
  };

  const formatDisplaySymbol = (symbol: string) => {
    if (isForexSymbol(symbol)) {
      const raw = symbol.replace(/=X$/i, '');
      if (raw.length === 6) return `${raw.slice(0, 3)}/${raw.slice(3)}`;
    }
    return symbol;
  };

  const renderRow = (q: {
    symbol: string;
    name: string;
    assetClass: string;
    price: number;
    chgPct: number;
    rangePct: number | null;
    isLive: boolean;
  }) => {
    const isActive =
      q.symbol === activeSymbol ||
      (isCryptoPair(q.symbol) &&
        isCryptoPair(activeSymbol) &&
        q.symbol.split('/')[0] === activeSymbol.split('/')[0]);
    const up = q.chgPct >= 0;
    const highVol = q.rangePct !== null && q.rangePct >= 5;
    return (
      <div
        key={q.symbol}
        className={`group px-3 py-1.5 flex items-center justify-between gap-1.5 transition-colors ${
          isActive
            ? 'bg-[#0fa981]/12'
            : 'hover:bg-[#f4f4f6] dark:hover:bg-[#202024]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectSymbol(q.symbol)}
          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#111113] dark:text-[#f0f0f2] truncate">
              {formatDisplaySymbol(q.symbol)}
            </div>
            <div className="text-[10px] text-[#71717a] truncate font-mono tabular-nums">
              {q.isLive && isCryptoPair(q.symbol) ? exchangeName : q.assetClass}
              {q.rangePct !== null && (
                <span className={highVol ? 'text-[#d97706]' : ''}>
                  {' · '}R {q.rangePct.toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="text-xs text-[#111113] dark:text-[#e8e8ec]">
              {formatQuotePrice(q.symbol, q.price)}
            </div>
            <div className={`text-[10px] font-medium ${up ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
              {formatPct(q.chgPct, 2, true)}
            </div>
          </div>
        </button>

        {onQuickAlert && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAlert(q.symbol, q.price);
            }}
            title={`Create price alert for ${q.symbol}`}
            aria-label={`Create price alert for ${q.symbol}`}
            className="p-1 rounded text-[#71717a] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[#2962ff] hover:bg-[#e4e4e7]/70 dark:hover:bg-[#262629] transition-opacity cursor-pointer shrink-0"
          >
            <Bell className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  };

  const hasAny =
    sections.crypto.length > 0 ||
    sections.forex.length > 0 ||
    sections.futures.length > 0 ||
    sections.equities.length > 0;

  return (
    <aside className="w-[244px] shrink-0 h-full border-l border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-col overflow-hidden select-none">
      <div className="px-3 py-2.5 border-b border-[#e4e4e7] dark:border-[#242427] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#111113] dark:text-[#f0f0f2]">
          Watchlist
        </span>
        <span className="text-[11px] font-mono text-[#71717a]">
          {exchangeName}
        </span>
      </div>

      {/* Search & Sort Controls */}
      <div className="px-2.5 py-2 border-b border-[#e4e4e7] dark:border-[#242427] space-y-1.5 bg-[#f4f4f6]/60 dark:bg-[#18181b]/60">
        <div className="relative">
          <Search className="w-3 h-3 text-[#71717a] absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter symbols..."
            className="w-full pl-6 pr-6 py-1 text-[11px] bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-[#121212] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-1.5 text-[10px]">
          <span className="text-[#71717a]">Sort</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort watchlist"
            className="flex-1 min-w-0 px-1.5 py-0.5 text-[10px] bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none cursor-pointer"
          >
            <option value="default">Default</option>
            <option value="chg_desc">Top Gainers (%)</option>
            <option value="chg_asc">Top Losers (%)</option>
            <option value="range_desc">24h Volatility (R%)</option>
            <option value="symbol">Symbol A–Z</option>
          </select>
        </div>
      </div>

      <div className="px-3 py-1 flex items-center justify-between text-[10px] font-medium text-[#71717a] border-b border-[#e4e4e7]/70 dark:border-[#242427]">
        <span>Symbol · Range</span>
        <span>Last / 24h</span>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!hasAny ? (
          <div className="px-3 py-6 text-center text-[11px] text-[#71717a]">
            No symbols match &ldquo;{search}&rdquo;.
          </div>
        ) : (
          <>
            {sections.crypto.length > 0 && (
              <>
                <div className="px-3 py-1 text-[10px] font-semibold text-[#71717a] bg-[#f4f4f6] dark:bg-[#18181b] border-b border-[#e4e4e7]/60 dark:border-[#242427]">
                  Crypto (CCXT)
                </div>
                <div className="divide-y divide-[#e4e4e7]/60 dark:divide-[#242427]/70">
                  {sections.crypto.map(renderRow)}
                </div>
              </>
            )}

            {sections.forex.length > 0 && (
              <>
                <div className="px-3 py-1 text-[10px] font-semibold text-[#71717a] bg-[#f4f4f6] dark:bg-[#18181b] border-y border-[#e4e4e7]/60 dark:border-[#242427] mt-1">
                  Forex (FX)
                </div>
                <div className="divide-y divide-[#e4e4e7]/60 dark:divide-[#242427]/70">
                  {sections.forex.map(renderRow)}
                </div>
              </>
            )}

            {sections.futures.length > 0 && (
              <>
                <div className="px-3 py-1 text-[10px] font-semibold text-[#71717a] bg-[#f4f4f6] dark:bg-[#18181b] border-y border-[#e4e4e7]/60 dark:border-[#242427] mt-1">
                  Futures (CME / COMEX)
                </div>
                <div className="divide-y divide-[#e4e4e7]/60 dark:divide-[#242427]/70">
                  {sections.futures.map(renderRow)}
                </div>
              </>
            )}

            {sections.equities.length > 0 && (
              <>
                <div className="px-3 py-1 text-[10px] font-semibold text-[#71717a] bg-[#f4f4f6] dark:bg-[#18181b] border-y border-[#e4e4e7]/60 dark:border-[#242427] mt-1">
                  Equities &amp; ETFs
                </div>
                <div className="divide-y divide-[#e4e4e7]/60 dark:divide-[#242427]/70">
                  {sections.equities.map(renderRow)}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
