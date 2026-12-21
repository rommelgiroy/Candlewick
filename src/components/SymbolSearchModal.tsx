import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { CCXT_EXCHANGES, TICKER_PRESETS, isCryptoPair } from '../data/marketData';
import type { CcxtExchangeId } from '../types/trading';

interface SymbolSearchModalProps {
  activeSymbol: string;
  activeExchange: CcxtExchangeId;
  mode?: 'switch' | 'new-tab';
  onSelect: (symbol: string, exchange: CcxtExchangeId) => void;
  onClose: () => void;
}

const ASSET_FILTERS = ['All', 'Crypto', 'Forex', 'Futures', 'Equities'] as const;
type AssetFilter = (typeof ASSET_FILTERS)[number];

export function getSymbolBadgeStyle(symbol: string): { bg: string; label: string } {
  const s = symbol.toUpperCase();
  if (s.startsWith('BTC')) return { bg: '#f7931a', label: '₿' };
  if (s.startsWith('ETH')) return { bg: '#627eea', label: 'Ξ' };
  if (s.startsWith('SOL')) return { bg: '#14b8a6', label: 'S' };
  if (s.startsWith('BNB')) return { bg: '#f0b90b', label: 'B' };
  if (s.startsWith('XRP')) return { bg: '#3f4756', label: 'X' };
  if (s.startsWith('DOGE')) return { bg: '#c2a633', label: 'D' };
  if (s.startsWith('ADA')) return { bg: '#0033ad', label: 'A' };
  if (s.startsWith('AVAX')) return { bg: '#e84142', label: 'A' };
  if (s.endsWith('=X')) {
    if (s.startsWith('EUR')) return { bg: '#2563eb', label: '€' };
    if (s.startsWith('GBP')) return { bg: '#7c3aed', label: '£' };
    if (s.includes('JPY')) return { bg: '#dc2626', label: '¥' };
    return { bg: '#0891b2', label: 'FX' };
  }
  if (s.endsWith('=F')) {
    if (s.startsWith('GC')) return { bg: '#ca8a04', label: 'Au' };
    if (s.startsWith('SI')) return { bg: '#64748b', label: 'Ag' };
    if (s.startsWith('CL') || s.startsWith('NG')) return { bg: '#ea580c', label: s.slice(0, 2) };
    return { bg: '#0f766e', label: s.replace('=F', '').slice(0, 2) };
  }
  if (s.startsWith('SPY') || s.startsWith('QQQ')) return { bg: '#0fa981', label: s[0] };
  return { bg: '#3b82f6', label: s[0] ?? '?' };
}

export const SymbolSearchModal: React.FC<SymbolSearchModalProps> = ({
  activeSymbol,
  activeExchange,
  mode = 'switch',
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AssetFilter>('All');
  const [exchange, setExchange] = useState<CcxtExchangeId>(activeExchange);
  const [exchangeDropdownOpen, setExchangeDropdownOpen] = useState(false);
  const exchangeDropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!exchangeDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exchangeDropdownRef.current && !exchangeDropdownRef.current.contains(e.target as Node)) {
        setExchangeDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [exchangeDropdownOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qCompact = q.replace(/\//g, '');
    return TICKER_PRESETS.filter((item) => {
      if (filter === 'Crypto' && item.assetClass !== 'Crypto') return false;
      if (filter === 'Forex' && item.assetClass !== 'Forex') return false;
      if (filter === 'Futures' && item.assetClass !== 'Futures') return false;
      if (filter === 'Equities' && item.assetClass !== 'Equity' && item.assetClass !== 'Index ETF') return false;

      if (!q) return true;
      const symbolLower = item.symbol.toLowerCase();
      const symbolMatch = symbolLower.includes(q) || symbolLower.includes(qCompact);
      const nameMatch = item.name.toLowerCase().includes(q) || item.name.toLowerCase().split(/[\s/]+/).some((w) => w.startsWith(q));
      const assetMatch = item.assetClass.toLowerCase().includes(q);

      return symbolMatch || nameMatch || assetMatch;
    });
  }, [query, filter]);

  const trimmedQuery = query.trim().toUpperCase();
  const exactExists = filtered.some((p) => p.symbol.toUpperCase() === trimmedQuery);

  const resolveAndSelectSymbol = (q: string) => {
    const clean = q.trim().toUpperCase();
    if (!clean) return;
    const exactMatch = filtered.find((p) => p.symbol.toUpperCase() === clean) ||
      TICKER_PRESETS.find((p) => p.symbol.toUpperCase() === clean);
    if (exactMatch) {
      onSelect(exactMatch.symbol, exchange);
      onClose();
      return;
    }
    const baseMatch = filtered.find(
      (p) =>
        p.symbol.toUpperCase() === `${clean}/USDT` ||
        p.symbol.toUpperCase() === `${clean}/USD` ||
        p.symbol.toUpperCase().startsWith(clean + '/')
    ) || TICKER_PRESETS.find(
      (p) =>
        p.symbol.toUpperCase() === `${clean}/USDT` ||
        p.symbol.toUpperCase() === `${clean}/USD` ||
        p.symbol.toUpperCase().startsWith(clean + '/')
    );
    if (baseMatch) {
      onSelect(baseMatch.symbol, exchange);
      onClose();
      return;
    }
    if (filtered.length > 0) {
      onSelect(filtered[0].symbol, exchange);
      onClose();
      return;
    }
    onSelect(clean, exchange);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (trimmedQuery) {
      resolveAndSelectSymbol(trimmedQuery);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/60 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#18181a] shadow-2xl overflow-hidden flex flex-col max-h-[70vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <h2 className="text-sm font-semibold text-[#111113] dark:text-[#f0f0f2]">
            {mode === 'new-tab' ? 'Open New Chart Tab' : 'Symbol Search'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close symbol search"
            className="p-1 rounded-md text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#242428] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#71717a] absolute left-3 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (trimmedQuery) {
                    resolveAndSelectSymbol(trimmedQuery);
                  }
                }
              }}
              placeholder="Search BTC/USDT, ETH/USDT, AAPL, NVDA..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2c2c30] rounded-lg text-[#111113] dark:text-[#f0f0f2] placeholder:text-[#71717a] focus:outline-none focus:border-[#0fa981]"
            />
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#f4f4f6] dark:bg-[#121212]">
              {ASSET_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    filter === f
                      ? 'bg-white dark:bg-[#262629] text-[#111113] dark:text-white shadow-xs'
                      : 'text-[#71717a] hover:text-[#111113] dark:hover:text-[#e4e4e7]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="relative flex items-center gap-1.5 text-xs text-[#71717a]" ref={exchangeDropdownRef}>
              <span>Exchange</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExchangeDropdownOpen((v) => !v);
                }}
                aria-label="Select crypto exchange"
                className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2c2c30] text-[#111113] dark:text-[#f0f0f2] focus:outline-none focus:border-[#0fa981] cursor-pointer inline-flex items-center gap-1.5"
              >
                <span>{CCXT_EXCHANGES.find((e) => e.id === exchange)?.name ?? exchange.toUpperCase()}</span>
                <ChevronDown className="w-3 h-3 text-[#71717a]" />
              </button>

              {exchangeDropdownOpen && (
                <div className="absolute right-0 top-full mt-1 z-50 w-44 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1 max-h-60 overflow-y-auto">
                  {CCXT_EXCHANGES.map((ex) => {
                    const isSelected = ex.id === exchange;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExchange(ex.id);
                          setExchangeDropdownOpen(false);
                          inputRef.current?.focus();
                        }}
                        className={`w-full px-3 py-1.5 text-left text-xs transition-colors cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'bg-[#0fa981]/15 text-[#0fa981] font-medium'
                            : 'text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
                        }`}
                      >
                        <span>{ex.name}</span>
                        {isSelected && <span className="text-[10px]">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#e4e4e7]/70 dark:divide-[#262629]">
          {trimmedQuery && !exactExists && (
            <button
              type="button"
              onClick={() => {
                onSelect(trimmedQuery, exchange);
                onClose();
              }}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                  style={{ backgroundColor: '#0fa981' }}
                >
                  +
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#111113] dark:text-[#f0f0f2] font-mono">
                    {trimmedQuery}
                  </div>
                  <div className="text-[11px] text-[#71717a]">Load custom symbol or pair</div>
                </div>
              </div>
              <span className="text-[11px] font-medium text-[#0fa981]">Open</span>
            </button>
          )}

          {filtered.map((item) => {
            const badge = getSymbolBadgeStyle(item.symbol);
            const isActive = item.symbol === activeSymbol;
            const exLabel = isCryptoPair(item.symbol)
              ? CCXT_EXCHANGES.find((e) => e.id === exchange)?.name ?? exchange.toUpperCase()
              : item.assetClass;
            return (
              <button
                key={item.symbol}
                type="button"
                onClick={() => {
                  onSelect(item.symbol, exchange);
                  onClose();
                }}
                className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0fa981]/10'
                    : 'hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                    style={{ backgroundColor: badge.bg }}
                  >
                    {badge.label}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#111113] dark:text-[#f0f0f2] font-mono truncate">
                      {item.symbol}
                    </div>
                    <div className="text-[11px] text-[#71717a] truncate">{item.name}</div>
                  </div>
                </div>
                <div className="text-right shrink-0 text-[11px] text-[#71717a]">
                  <span className="font-medium text-[#52525b] dark:text-[#a1a1aa]">{item.assetClass}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{exLabel}</span>
                </div>
              </button>
            );
          })}

          {filtered.length === 0 && !trimmedQuery && (
            <div className="px-4 py-8 text-center text-xs text-[#71717a]">
              No matching symbols found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
