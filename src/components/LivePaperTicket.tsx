import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  RotateCcw,
  Settings2,
  Square,
  X,
} from 'lucide-react';
import type {
  CcxtExchangeId,
  LivePaperAccount,
  LivePaperOrderType,
  LivePaperSide,
  LiveTickerSnapshot,
} from '../types/trading';
import {
  calcAccountEquity,
  calcPaperStats,
  formatPaperPrice,
  getExitPrice,
  getFillPrice,
  calcUnrealizedPnl,
} from '../utils/paperTrading';
import { formatCurrency, formatPct, formatSignedCurrency } from '../utils/storage';

interface LivePaperTicketProps {
  symbol: string;
  exchange: CcxtExchangeId;
  ticker: LiveTickerSnapshot | null;
  lastBarPrice: number;
  isLiveFeed: boolean;
  account: LivePaperAccount;
  getPrice: (symbol: string, exchange: CcxtExchangeId) => number;
  onPlaceOrder: (opts: {
    side: LivePaperSide;
    orderType: LivePaperOrderType;
    sizeUsd: number;
    limitPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
  }) => void;
  onClosePosition: (positionId: number) => void;
  onUpdatePositionSlTp: (positionId: number, stopLoss?: number, takeProfit?: number) => void;
  onResetAccount: (startingBalance: number, feePct: number) => void;
  onClosePanel: () => void;
}

export const LivePaperTicket: React.FC<LivePaperTicketProps> = ({
  symbol,
  exchange,
  ticker,
  lastBarPrice,
  isLiveFeed,
  account,
  getPrice,
  onPlaceOrder,
  onClosePosition,
  onUpdatePositionSlTp,
  onResetAccount,
  onClosePanel,
}) => {
  const [orderType, setOrderType] = useState<LivePaperOrderType>('market');
  const [sizeMode, setSizeMode] = useState<'pct' | 'usd'>('pct');
  const [sizePct, setSizePct] = useState<number>(25);
  const [sizeUsdInput, setSizeUsdInput] = useState<string>('1000');
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [slPct, setSlPct] = useState<number>(2);
  const [tpPct, setTpPct] = useState<number>(4);
  const [showSettings, setShowSettings] = useState(false);
  const [resetBalDraft, setResetBalDraft] = useState(String(account.startingBalance));
  const [feeDraft, setFeeDraft] = useState(String(account.feePct));
  const [confirmReset, setConfirmReset] = useState(false);

  const [editingSl, setEditingSl] = useState<string>('');
  const [editingTp, setEditingTp] = useState<string>('');

  const markPrice = ticker?.last && ticker.last > 0 ? ticker.last : lastBarPrice;
  const buyQuote = getFillPrice('long', ticker, lastBarPrice);
  const sellQuote = getFillPrice('short', ticker, lastBarPrice);
  const spread =
    ticker?.ask && ticker?.bid && ticker.ask > ticker.bid
      ? ticker.ask - ticker.bid
      : null;

  // Reset limit price input when changing symbol
  useEffect(() => {
    setLimitPriceInput(markPrice > 0 ? String(markPrice) : '');
  }, [symbol, exchange]); // eslint-disable-line react-hooks/exhaustive-deps

  const activePos = useMemo(
    () => account.positions.find((p) => p.symbol === symbol && p.exchange === exchange) ?? null,
    [account.positions, symbol, exchange]
  );

  useEffect(() => {
    if (activePos) {
      setEditingSl(activePos.stopLoss ? String(activePos.stopLoss) : '');
      setEditingTp(activePos.takeProfit ? String(activePos.takeProfit) : '');
    }
  }, [activePos?.id, activePos?.stopLoss, activePos?.takeProfit]); // eslint-disable-line react-hooks/exhaustive-deps

  const acctSummary = useMemo(
    () => calcAccountEquity(account, getPrice),
    [account, getPrice]
  );
  const stats = useMemo(() => calcPaperStats(account.closedTrades), [account.closedTrades]);

  const effectiveOrderUsd = useMemo(() => {
    if (sizeMode === 'pct') {
      const pct = Math.max(1, Math.min(100, sizePct || 25));
      return Math.max(0, acctSummary.available * (pct / 100));
    }
    const raw = Number(sizeUsdInput);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }, [sizeMode, sizePct, sizeUsdInput, acctSummary.available]);

  const parsedLimit = Number(limitPriceInput);
  const refEntryLong = orderType === 'limit' && parsedLimit > 0 ? parsedLimit : buyQuote;
  const refEntryShort = orderType === 'limit' && parsedLimit > 0 ? parsedLimit : sellQuote;
  const estQty = refEntryLong > 0 ? effectiveOrderUsd / refEntryLong : 0;
  const estFee = effectiveOrderUsd * (Math.max(0, account.feePct) / 100);
  const rrRatio = slPct > 0 && tpPct > 0 ? tpPct / slPct : null;

  const estLongSl = refEntryLong > 0 && slPct > 0 ? refEntryLong * (1 - slPct / 100) : undefined;
  const estLongTp = refEntryLong > 0 && tpPct > 0 ? refEntryLong * (1 + tpPct / 100) : undefined;

  const submitSide = (side: LivePaperSide) => {
    const entry = side === 'long' ? refEntryLong : refEntryShort;
    if (!Number.isFinite(entry) || entry <= 0) return;
    const stopLoss =
      slPct > 0
        ? side === 'long'
          ? entry * (1 - slPct / 100)
          : entry * (1 + slPct / 100)
        : undefined;
    const takeProfit =
      tpPct > 0
        ? side === 'long'
          ? entry * (1 + tpPct / 100)
          : entry * (1 - tpPct / 100)
        : undefined;

    onPlaceOrder({
      side,
      orderType,
      sizeUsd: effectiveOrderUsd,
      limitPrice: orderType === 'limit' ? parsedLimit : undefined,
      stopLoss: stopLoss ? Number(stopLoss.toPrecision(7)) : undefined,
      takeProfit: takeProfit ? Number(takeProfit.toPrecision(7)) : undefined,
    });
  };

  const activeExitQuote = activePos ? getExitPrice(activePos.side, ticker, markPrice) : markPrice;
  const activeUnrealized = activePos ? calcUnrealizedPnl(activePos, activeExitQuote) : 0;
  const activeUnrealizedPct =
    activePos && activePos.sizeUsd > 0 ? (activeUnrealized / activePos.sizeUsd) * 100 : 0;
  const totalReturnPct =
    account.startingBalance > 0
      ? ((acctSummary.equity - account.startingBalance) / account.startingBalance) * 100
      : 0;

  return (
    <aside className="w-[272px] shrink-0 h-full border-l border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] flex flex-col overflow-hidden select-none">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f8f9fd] dark:bg-[#1e222d] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-[#131722] dark:text-white">
              Paper Trade
            </span>
            <span
              className={`text-[10px] font-medium ${
                isLiveFeed ? 'text-[#089981]' : 'text-[#ff9800]'
              }`}
            >
              {isLiveFeed ? 'Live' : 'Ref'}
            </span>
          </div>
          <div className="text-[10px] font-mono text-[#787b86] truncate">
            {exchange.toUpperCase()} · {symbol}
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSettings((v) => !v);
              setResetBalDraft(String(account.startingBalance));
              setFeeDraft(String(account.feePct));
              setConfirmReset(false);
            }}
            title="Account settings & reset"
            aria-label="Paper account settings"
            className={`p-1 rounded cursor-pointer ${
              showSettings
                ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                : 'text-[#787b86] hover:text-[#131722] dark:hover:text-white hover:bg-[#e0e3eb]/60 dark:hover:bg-[#2a2e39]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClosePanel}
            title="Close order ticket"
            aria-label="Close paper trading panel"
            className="p-1 rounded text-[#787b86] hover:text-[#131722] dark:hover:text-white hover:bg-[#e0e3eb]/60 dark:hover:bg-[#2a2e39] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Ticket Body */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#e0e3eb] dark:divide-[#2a2e39]">
        {/* Optional Settings / Reset Drawer */}
        {showSettings && (
          <div className="p-3 bg-[#f8f9fd] dark:bg-[#1e222d]/60 space-y-2 text-[11px]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
              Paper Account Settings
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#787b86]">Start Bal ($)</span>
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={resetBalDraft}
                  onChange={(e) => setResetBalDraft(e.target.value)}
                  className="px-2 py-1 font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#787b86]">Fee (%)</span>
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.01}
                  value={feeDraft}
                  onChange={(e) => setFeeDraft(e.target.value)}
                  className="px-2 py-1 font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
                />
              </label>
            </div>
            {confirmReset ? (
              <div className="flex items-center justify-between gap-1.5 pt-1">
                <span className="text-[10px] text-[#f23645]">Reset all trades?</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-1 text-[10px] text-[#787b86] rounded hover:bg-[#e0e3eb]/60 dark:hover:bg-[#2a2e39] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAccount(Number(resetBalDraft) || 10000, Number(feeDraft) || 0.05);
                      setConfirmReset(false);
                      setShowSettings(false);
                    }}
                    className="px-2 py-1 text-[10px] font-semibold text-white bg-[#f23645] rounded cursor-pointer"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full inline-flex items-center justify-center gap-1 py-1 text-[11px] font-medium rounded border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] text-[#f23645] hover:border-[#f23645] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Account</span>
              </button>
            )}
          </div>
        )}

        {/* Buy / Sell Quote Buttons */}
        <div className="p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => submitSide('long')}
              disabled={effectiveOrderUsd < 1 || (orderType === 'limit' ? !(parsedLimit > 0) : !(buyQuote > 0))}
              className="flex flex-col items-center justify-center py-2 px-2 rounded bg-[#089981] hover:bg-[#077d69] disabled:opacity-40 text-white transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1 text-xs font-bold">
                <ArrowUpRight className="w-3.5 h-3.5" />
                Buy / Long
              </span>
              <span className="text-[11px] font-mono tabular-nums opacity-95 mt-0.5">
                {formatPaperPrice(refEntryLong)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => submitSide('short')}
              disabled={effectiveOrderUsd < 1 || (orderType === 'limit' ? !(parsedLimit > 0) : !(sellQuote > 0))}
              className="flex flex-col items-center justify-center py-2 px-2 rounded bg-[#f23645] hover:bg-[#d32f3f] disabled:opacity-40 text-white transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1 text-xs font-bold">
                <ArrowDownRight className="w-3.5 h-3.5" />
                Sell / Short
              </span>
              <span className="text-[11px] font-mono tabular-nums opacity-95 mt-0.5">
                {formatPaperPrice(refEntryShort)}
              </span>
            </button>
          </div>

          {spread !== null && (
            <div className="flex items-center justify-between text-[10px] font-mono text-[#787b86]">
              <span>Bid {formatPaperPrice(ticker?.bid ?? sellQuote)}</span>
              <span>Spread {formatPaperPrice(spread)}</span>
              <span>Ask {formatPaperPrice(ticker?.ask ?? buyQuote)}</span>
            </div>
          )}

          {/* Market / Limit Toggle */}
          <div className="grid grid-cols-2 p-0.5 rounded bg-[#f0f3fa] dark:bg-[#1e222d] text-[11px] font-medium">
            {(['market', 'limit'] as LivePaperOrderType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setOrderType(t);
                  if (t === 'limit' && (!limitPriceInput || Number(limitPriceInput) <= 0) && markPrice > 0) {
                    setLimitPriceInput(String(markPrice));
                  }
                }}
                className={`py-1 rounded capitalize transition-colors cursor-pointer ${
                  orderType === t
                    ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white font-semibold'
                    : 'text-[#787b86] hover:text-[#131722] dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {orderType === 'limit' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-[#787b86]">
                <span>Limit Price</span>
                <div className="flex items-center gap-1 font-mono">
                  <button
                    type="button"
                    onClick={() =>
                      markPrice > 0 &&
                      setLimitPriceInput(String(Number((markPrice * 0.995).toPrecision(7))))
                    }
                    className="hover:text-[#2962ff] cursor-pointer"
                  >
                    -0.5%
                  </button>
                  <button
                    type="button"
                    onClick={() => markPrice > 0 && setLimitPriceInput(String(markPrice))}
                    className="hover:text-[#2962ff] cursor-pointer"
                  >
                    Last
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      markPrice > 0 &&
                      setLimitPriceInput(String(Number((markPrice * 1.005).toPrecision(7))))
                    }
                    className="hover:text-[#2962ff] cursor-pointer"
                  >
                    +0.5%
                  </button>
                </div>
              </div>
              <input
                type="number"
                step="any"
                value={limitPriceInput}
                onChange={(e) => setLimitPriceInput(e.target.value)}
                className="w-full px-2 py-1 text-xs font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
              />
            </div>
          )}
        </div>

        {/* Order Size & Risk Controls */}
        <div className="p-3 space-y-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-[#787b86]">Order Size</span>
            <div className="inline-flex items-center p-0.5 rounded bg-[#f0f3fa] dark:bg-[#1e222d] text-[10px]">
              <button
                type="button"
                onClick={() => setSizeMode('pct')}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  sizeMode === 'pct'
                    ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white font-semibold'
                    : 'text-[#787b86]'
                }`}
              >
                % Bal
              </button>
              <button
                type="button"
                onClick={() => setSizeMode('usd')}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  sizeMode === 'usd'
                    ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white font-semibold'
                    : 'text-[#787b86]'
                }`}
              >
                USD
              </button>
            </div>
          </div>

          {sizeMode === 'pct' ? (
            <>
              <div className="grid grid-cols-4 gap-1">
                {[10, 25, 50, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setSizePct(pct)}
                    className={`py-1 text-[10px] font-mono rounded border cursor-pointer transition-colors ${
                      sizePct === pct
                        ? 'border-[#2962ff] bg-[#2962ff]/12 text-[#2962ff] dark:text-[#5b8cff] font-semibold'
                        : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] text-[#787b86] hover:text-[#131722] dark:hover:text-white'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={100}
                value={sizePct}
                onChange={(e) => setSizePct(Math.max(1, Math.min(100, Number(e.target.value) || 25)))}
                className="w-full px-2 py-1 text-xs font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
              />
            </>
          ) : (
            <input
              type="number"
              min={1}
              step={100}
              value={sizeUsdInput}
              onChange={(e) => setSizeUsdInput(e.target.value)}
              placeholder="1000"
              className="w-full px-2 py-1 text-xs font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
            />
          )}

          <div className="flex items-center justify-between text-[10px] font-mono text-[#787b86]">
            <span>Est. {formatCurrency(effectiveOrderUsd, true)}</span>
            <span>Qty {estQty > 0 ? (estQty >= 1 ? estQty.toFixed(3) : estQty.toFixed(5)) : '0'}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[#787b86]">Stop Loss (%)</span>
              <input
                type="number"
                min={0}
                step={0.5}
                value={slPct}
                onChange={(e) => setSlPct(Math.max(0, Number(e.target.value) || 0))}
                className="px-2 py-1 text-xs font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[#787b86]">Take Profit (%)</span>
              <input
                type="number"
                min={0}
                step={0.5}
                value={tpPct}
                onChange={(e) => setTpPct(Math.max(0, Number(e.target.value) || 0))}
                className="px-2 py-1 text-xs font-mono bg-[#f0f3fa] dark:bg-[#1e222d] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff]"
              />
            </label>
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-[#787b86]">
            <span>Fee {formatCurrency(estFee, true)}</span>
            {rrRatio !== null && <span>R:R 1:{rrRatio.toFixed(2)}</span>}
          </div>

          {(estLongSl || estLongTp) && !activePos && (
            <div className="flex items-center justify-between text-[10px] font-mono text-[#787b86]">
              <span>Long SL {estLongSl ? formatPaperPrice(estLongSl) : 'Off'}</span>
              <span>TP {estLongTp ? formatPaperPrice(estLongTp) : 'Off'}</span>
            </div>
          )}
        </div>

        {/* Open Position for Active Pair */}
        {activePos && (
          <div className="p-3 space-y-2 bg-[#2962ff]/5 text-[11px]">
            <div className="flex items-center justify-between">
              <span
                className={`font-bold uppercase ${
                  activePos.side === 'long' ? 'text-[#089981]' : 'text-[#f23645]'
                }`}
              >
                Open {activePos.side}
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  activeUnrealized >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                }`}
              >
                {formatSignedCurrency(activeUnrealized, true)} ({formatPct(activeUnrealizedPct, 2, true)})
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-[#787b86]">
              <span>
                Entry <strong className="text-[#131722] dark:text-[#d1d4dc]">{formatPaperPrice(activePos.entryPrice)}</strong>
              </span>
              <span className="text-right">
                Size <strong className="text-[#131722] dark:text-[#d1d4dc]">{formatCurrency(activePos.sizeUsd, true)}</strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <label className="flex flex-col gap-0.5">
                <span className="text-[#f23645]">SL Price</span>
                <input
                  type="number"
                  step="any"
                  value={editingSl}
                  placeholder="Off"
                  onChange={(e) => setEditingSl(e.target.value)}
                  onBlur={() => {
                    const v = Number(editingSl);
                    onUpdatePositionSlTp(
                      activePos.id,
                      editingSl.trim() && v > 0 ? v : undefined,
                      activePos.takeProfit
                    );
                  }}
                  className="px-1.5 py-0.5 font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#f23645]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[#089981]">TP Price</span>
                <input
                  type="number"
                  step="any"
                  value={editingTp}
                  placeholder="Off"
                  onChange={(e) => setEditingTp(e.target.value)}
                  onBlur={() => {
                    const v = Number(editingTp);
                    onUpdatePositionSlTp(
                      activePos.id,
                      activePos.stopLoss,
                      editingTp.trim() && v > 0 ? v : undefined
                    );
                  }}
                  className="px-1.5 py-0.5 font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#089981]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => onClosePosition(activePos.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] text-[#131722] dark:text-white hover:border-[#f23645] hover:text-[#f23645] transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3" />
              <span>Close {symbol}</span>
            </button>
          </div>
        )}

        {/* Account Summary */}
        <div className="p-3 space-y-1.5 text-[11px] font-mono tabular-nums">
          <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-[#787b86] mb-1">
            Account Summary
          </div>
          <div className="flex justify-between">
            <span className="text-[#787b86] font-sans">Equity</span>
            <span className="font-bold text-[#131722] dark:text-white">
              {formatCurrency(acctSummary.equity, true)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#787b86] font-sans">Available</span>
            <span>{formatCurrency(acctSummary.available, true)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#787b86] font-sans">Unrealized P&amp;L</span>
            <span
              className={
                acctSummary.unrealizedPnl >= 0 ? 'text-[#089981] font-semibold' : 'text-[#f23645] font-semibold'
              }
            >
              {formatSignedCurrency(acctSummary.unrealizedPnl, true)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#787b86] font-sans">Realized P&amp;L</span>
            <span
              className={
                acctSummary.realizedPnl >= 0 ? 'text-[#089981] font-semibold' : 'text-[#f23645] font-semibold'
              }
            >
              {formatSignedCurrency(acctSummary.realizedPnl, true)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#787b86] font-sans">Return</span>
            <span className={totalReturnPct >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
              {formatPct(totalReturnPct, 2, true)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#787b86] font-sans">Win Rate</span>
            <span>
              {stats.winRate.toFixed(0)}% ({stats.wins}/{stats.total})
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};
