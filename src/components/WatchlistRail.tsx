import React, { useMemo } from 'react';
import {
  CCXT_EXCHANGES,
  TICKER_PRESETS,
  generateReferenceDataset,
  isCryptoPair,
} from '../data/marketData';
import type { CcxtExchangeId, LiveTickerSnapshot, MarketDataset } from '../types/trading';
import { formatPct } from '../utils/storage';

interface WatchlistRailProps {
  activeSymbol: string;
  activeExchange: CcxtExchangeId;
  activeDataset: MarketDataset;
  liveTickers?: Record<string, LiveTickerSnapshot>;
  onSelectSymbol: (symbol: string) => void;
}

export const WatchlistRail: React.FC<WatchlistRailProps> = ({
  activeSymbol,
  activeExchange,
  activeDataset,
  liveTickers = {},
  onSelectSymbol,
}) => {
  const exchangeName =
    CCXT_EXCHANGES.find((e) => e.id === activeExchange)?.name ?? activeExchange.toUpperCase();

  const { cryptoQuotes, equityQuotes } = useMemo(() => {
    const buildQuote = (preset: (typeof TICKER_PRESETS)[number]) => {
      const live = liveTickers[preset.symbol];
      if (live && Number.isFinite(live.last) && live.last > 0) {
        return {
          symbol: preset.symbol,
          name: preset.name,
          assetClass: preset.assetClass,
          price: live.last,
          chgPct: live.changePct ?? 0,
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
      return {
        symbol: preset.symbol,
        name: preset.name,
        assetClass: preset.assetClass,
        price: last?.close ?? preset.basePrice,
        chgPct,
        isLive: isMatch && (activeDataset.source === 'ccxt' || activeDataset.source === 'yahoo'),
      };
    };

    const all = TICKER_PRESETS.map(buildQuote);
    return {
      cryptoQuotes: all.filter((q) => q.assetClass === 'Crypto'),
      equityQuotes: all.filter((q) => q.assetClass !== 'Crypto'),
    };
  }, [activeSymbol, activeDataset, activeExchange, liveTickers]);

  const formatQuotePrice = (p: number) =>
    p >= 1000
      ? p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : p >= 1
        ? p.toFixed(2)
        : p >= 0.01
          ? p.toFixed(4)
          : p.toFixed(6);

  const renderRow = (q: {
    symbol: string;
    assetClass: string;
    price: number;
    chgPct: number;
    isLive: boolean;
  }) => {
    const isActive =
      q.symbol === activeSymbol ||
      (isCryptoPair(q.symbol) &&
        isCryptoPair(activeSymbol) &&
        q.symbol.split('/')[0] === activeSymbol.split('/')[0]);
    const up = q.chgPct >= 0;
    return (
      <button
        key={q.symbol}
        type="button"
        onClick={() => onSelectSymbol(q.symbol)}
        className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
          isActive
            ? 'bg-[#2962ff]/10 dark:bg-[#2962ff]/15'
            : 'hover:bg-[#f0f3fa] dark:hover:bg-[#1e222d]'
        }`}
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#131722] dark:text-[#d1d4dc] truncate">
            {q.symbol}
          </div>
          <div className="text-[10px] text-[#787b86] truncate">
            {q.isLive && isCryptoPair(q.symbol) ? exchangeName : q.assetClass}
          </div>
        </div>

        <div className="text-right font-mono tabular-nums shrink-0">
          <div className="text-xs text-[#131722] dark:text-[#d1d4dc]">
            {formatQuotePrice(q.price)}
          </div>
          <div className={`text-[10px] font-medium ${up ? 'text-[#089981]' : 'text-[#f23645]'}`}>
            {formatPct(q.chgPct, 2, true)}
          </div>
        </div>
      </button>
    );
  };

  return (
    <aside className="w-[220px] shrink-0 h-full border-l border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] flex flex-col overflow-hidden select-none">
      <div className="px-3 py-2 border-b border-[#e0e3eb] dark:border-[#2a2e39] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#131722] dark:text-[#d1d4dc]">
          Watchlist
        </span>
        <span className="text-[11px] font-mono text-[#787b86]">
          {exchangeName}
        </span>
      </div>

      <div className="px-3 py-1 flex items-center justify-between text-[10px] font-medium text-[#787b86] border-b border-[#e0e3eb]/70 dark:border-[#2a2e39]/70">
        <span>Symbol</span>
        <span>Last / 24h</span>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-3 py-1 text-[10px] font-semibold text-[#787b86] bg-[#f8f9fd] dark:bg-[#1e222d]/60 border-b border-[#e0e3eb]/60 dark:border-[#2a2e39]/60">
          Crypto (CCXT)
        </div>
        <div className="divide-y divide-[#e0e3eb]/60 dark:divide-[#2a2e39]/60">
          {cryptoQuotes.map(renderRow)}
        </div>

        <div className="px-3 py-1 text-[10px] font-semibold text-[#787b86] bg-[#f8f9fd] dark:bg-[#1e222d]/60 border-y border-[#e0e3eb]/60 dark:border-[#2a2e39]/60 mt-1">
          Equities &amp; ETFs
        </div>
        <div className="divide-y divide-[#e0e3eb]/60 dark:divide-[#2a2e39]/60">
          {equityQuotes.map(renderRow)}
        </div>
      </div>
    </aside>
  );
};
