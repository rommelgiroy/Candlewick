import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CcxtExchangeId,
  LivePaperAccount,
  LivePaperOrderType,
  LivePaperSide,
  LiveTickerSnapshot,
  PaperTicketPreset,
} from '../types/trading';
import {
  calcAccountEquity,
  calcBreakevenStop,
  calcLiquidationPrice,
  calcPaperStats,
  calcRiskSizedOrderUsd,
  calcUnrealizedPnl,
  formatPaperPrice,
  getExitPrice,
  getFillPrice,
  getPositionLeverage,
  getPositionMarginUsed,
} from '../utils/paperTrading';
import { formatCurrency, formatPct, formatSignedCurrency } from '../utils/storage';
import { formatDistanceInUnits, getAssetSpec, roundToAssetTick } from '../utils/marketSpecs';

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
    leverage: number;
    limitPrice?: number;
    ocoLimitPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
    setupTags?: string[];
    note?: string;
  }) => void;
  onClosePosition: (positionId: number) => void;
  onPartialClosePosition: (positionId: number, fraction: number) => void;
  onSetPositionBreakeven: (positionId: number) => void;
  onSetPositionTrailing: (
    positionId: number,
    config: { mode: 'pct' | 'price'; distance: number; active: boolean } | null
  ) => void;
  onUpdatePositionSlTp: (positionId: number, stopLoss?: number, takeProfit?: number) => void;
  onResetAccount: (startingBalance: number, feePct: number) => void;
  preset?: PaperTicketPreset | null;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onClosePanel: () => void;
}

type SizeMode = 'pct' | 'usd' | 'risk';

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
  onPartialClosePosition,
  onSetPositionBreakeven,
  onSetPositionTrailing,
  onUpdatePositionSlTp,
  onResetAccount,
  preset = null,
  soundEnabled = true,
  onToggleSound,
  onClosePanel,
}) => {
  const [orderType, setOrderType] = useState<LivePaperOrderType>('market');
  const [sizeMode, setSizeMode] = useState<SizeMode>('risk');
  const [sizePct, setSizePct] = useState<number>(25);
  const [sizeUsdInput, setSizeUsdInput] = useState<string>('1000');
  const [riskPct, setRiskPct] = useState<number>(1);
  const [leverage, setLeverage] = useState<number>(1);
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [ocoEnabled, setOcoEnabled] = useState<boolean>(false);
  const [ocoLimitInput, setOcoLimitInput] = useState<string>('');
  const [slPct, setSlPct] = useState<number>(2);
  const [tpPct, setTpPct] = useState<number>(4);
  const [showSettings, setShowSettings] = useState(false);
  const [resetBalDraft, setResetBalDraft] = useState(String(account.startingBalance));
  const [feeDraft, setFeeDraft] = useState(String(account.feePct));
  const [confirmReset, setConfirmReset] = useState(false);

  const [editingSl, setEditingSl] = useState<string>('');
  const [editingTp, setEditingTp] = useState<string>('');
  const [showTrailPanel, setShowTrailPanel] = useState(false);
  const [trailMode, setTrailMode] = useState<'pct' | 'price'>('pct');
  const [trailDist, setTrailDist] = useState<string>('1.0');

  const markPrice = ticker?.last && ticker.last > 0 ? ticker.last : lastBarPrice;
  const buyQuote = getFillPrice('long', ticker, lastBarPrice);
  const sellQuote = getFillPrice('short', ticker, lastBarPrice);
  const spread =
    ticker?.ask && ticker?.bid && ticker.ask > ticker.bid
      ? ticker.ask - ticker.bid
      : null;

  // Apply preset handoff from Strategy Tester or Order Book & Tape (DOM)
  useEffect(() => {
    if (!preset) return;
    if (typeof preset.slPct === 'number' && preset.slPct >= 0) setSlPct(preset.slPct);
    if (typeof preset.tpPct === 'number' && preset.tpPct >= 0) setTpPct(preset.tpPct);
    if (preset.orderType === 'limit' || preset.orderType === 'market') {
      setOrderType(preset.orderType);
    }
    if (typeof preset.limitPrice === 'number' && Number.isFinite(preset.limitPrice) && preset.limitPrice > 0) {
      setLimitPriceInput(String(preset.limitPrice));
    }
  }, [preset?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (activePos.trailingStop) {
        setTrailMode(activePos.trailingStop.mode);
        setTrailDist(String(activePos.trailingStop.distance));
      }
    } else {
      setShowTrailPanel(false);
    }
  }, [activePos?.id, activePos?.stopLoss, activePos?.takeProfit, activePos?.trailingStop?.active]); // eslint-disable-line react-hooks/exhaustive-deps

  const acctSummary = useMemo(
    () => calcAccountEquity(account, getPrice),
    [account, getPrice]
  );
  const stats = useMemo(() => calcPaperStats(account.closedTrades), [account.closedTrades]);

  const parsedLimit = Number(limitPriceInput);
  const refEntryLong = orderType === 'limit' && parsedLimit > 0 ? parsedLimit : buyQuote;
  const refEntryShort = orderType === 'limit' && parsedLimit > 0 ? parsedLimit : sellQuote;
  const maxNotional = acctSummary.available * leverage;

  const estLongSl = refEntryLong > 0 && slPct > 0 ? refEntryLong * (1 - slPct / 100) : undefined;
  const estLongTp = refEntryLong > 0 && tpPct > 0 ? refEntryLong * (1 + tpPct / 100) : undefined;
  const estShortSl = refEntryShort > 0 && slPct > 0 ? refEntryShort * (1 + slPct / 100) : undefined;
  const estLongLiq = calcLiquidationPrice('long', refEntryLong, leverage);
  const estShortLiq = calcLiquidationPrice('short', refEntryShort, leverage);

  const sizingResult = useMemo(() => {
    if (sizeMode === 'risk') {
      const calc = calcRiskSizedOrderUsd(
        acctSummary.equity,
        riskPct,
        refEntryLong,
        estLongSl,
        maxNotional
      );
      return {
        notionalUsd: calc.notionalUsd,
        riskUsd: calc.riskUsd,
        clampedByMargin:
          refEntryLong > 0 &&
          estLongSl &&
          calc.riskUsd / (Math.abs(refEntryLong - estLongSl) / refEntryLong) > maxNotional + 0.01,
      };
    }
    if (sizeMode === 'pct') {
      const pct = Math.max(1, Math.min(100, sizePct || 25));
      const notional = Math.max(0, maxNotional * (pct / 100));
      const riskUsd = slPct > 0 ? notional * (slPct / 100) : 0;
      return { notionalUsd: notional, riskUsd, clampedByMargin: false };
    }
    const raw = Number(sizeUsdInput);
    const notional = Number.isFinite(raw) && raw > 0 ? raw : 0;
    const riskUsd = slPct > 0 ? notional * (slPct / 100) : 0;
    return { notionalUsd: notional, riskUsd, clampedByMargin: notional > maxNotional + 0.01 };
  }, [sizeMode, sizePct, sizeUsdInput, riskPct, acctSummary.equity, maxNotional, refEntryLong, estLongSl, slPct]);

  const effectiveOrderUsd = sizingResult.notionalUsd;
  const estMarginReq = effectiveOrderUsd / leverage;
  const estQty = refEntryLong > 0 ? effectiveOrderUsd / refEntryLong : 0;
  const estFee = effectiveOrderUsd * (Math.max(0, account.feePct) / 100);
  const rrRatio = slPct > 0 && tpPct > 0 ? tpPct / slPct : null;

  const slPastLongLiq = Boolean(estLongLiq && estLongSl && estLongSl <= estLongLiq);
  const slPastShortLiq = Boolean(estShortLiq && estShortSl && estShortSl >= estShortLiq);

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

    const parsedOco =
      orderType === 'limit' && ocoEnabled ? Number(ocoLimitInput) : undefined;

    onPlaceOrder({
      side,
      orderType,
      sizeUsd: effectiveOrderUsd,
      leverage,
      limitPrice: orderType === 'limit' ? parsedLimit : undefined,
      ocoLimitPrice:
        parsedOco && Number.isFinite(parsedOco) && parsedOco > 0 ? parsedOco : undefined,
      stopLoss: stopLoss ? roundToAssetTick(stopLoss, symbol) : undefined,
      takeProfit: takeProfit ? roundToAssetTick(takeProfit, symbol) : undefined,
    });
  };

  const assetSpec = useMemo(() => getAssetSpec(symbol, markPrice), [symbol, markPrice]);
  const slDistLabel = estLongSl ? formatDistanceInUnits(refEntryLong, estLongSl, symbol) : null;
  const tpDistLabel = estLongTp ? formatDistanceInUnits(refEntryLong, estLongTp, symbol) : null;

  const activeExitQuote = activePos ? getExitPrice(activePos.side, ticker, markPrice) : markPrice;
  const activeUnrealized = activePos ? calcUnrealizedPnl(activePos, activeExitQuote) : 0;
  const activeMargin = activePos ? getPositionMarginUsed(activePos) : 0;
  const activeLev = activePos ? getPositionLeverage(activePos) : 1;
  const activeUnrealizedPct = activeMargin > 0 ? (activeUnrealized / activeMargin) * 100 : 0;
  const activeBeStop = activePos
    ? calcBreakevenStop(activePos.side, activePos.entryPrice, account.feePct)
    : null;
  const totalReturnPct =
    account.startingBalance > 0
      ? ((acctSummary.equity - account.startingBalance) / account.startingBalance) * 100
      : 0;

  return (
    <aside className="w-[288px] shrink-0 h-full border-l border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] flex flex-col overflow-hidden select-none">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-[#121212] dark:text-white">
              Paper Trade
            </span>
            <span className="text-[10px] text-[#7a7a82]" aria-hidden="true">·</span>
            <span
              className={`text-[10px] font-medium ${
                isLiveFeed ? 'text-[#0fa981]' : 'text-[#d97706]'
              }`}
            >
              {isLiveFeed ? 'Live' : 'Ref'}
            </span>
          </div>
          <div className="text-[10px] font-mono text-[#7a7a82] truncate">
            {assetSpec.displaySymbol} · {assetSpec.assetClass === 'Crypto' ? exchange.toUpperCase() : assetSpec.unitValueHint}
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute SL/TP hit sounds' : 'Unmute SL/TP hit sounds'}
              aria-label={soundEnabled ? 'Mute SL/TP hit sounds' : 'Unmute SL/TP hit sounds'}
              className={`p-1 rounded cursor-pointer ${
                soundEnabled
                  ? 'text-[#0fa981] hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629]'
                  : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          )}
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
                : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClosePanel}
            title="Close order ticket"
            aria-label="Close paper trading panel"
            className="p-1 rounded text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Ticket Body */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#e4e4e7] dark:divide-[#262629]">
        {/* Optional Settings / Reset Drawer */}
        {showSettings && (
          <div className="p-3 bg-[#f4f4f6] dark:bg-[#18181a]/60 space-y-2 text-[11px]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
              Paper Account Settings
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#7a7a82]">Start Bal ($)</span>
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={resetBalDraft}
                  onChange={(e) => setResetBalDraft(e.target.value)}
                  className="px-2 py-1 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#7a7a82]">Fee (%)</span>
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.01}
                  value={feeDraft}
                  onChange={(e) => setFeeDraft(e.target.value)}
                  className="px-2 py-1 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                />
              </label>
            </div>
            {confirmReset ? (
              <div className="flex items-center justify-between gap-1.5 pt-1">
                <span className="text-[10px] text-[#e53945]">Reset all trades?</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-1 text-[10px] text-[#7a7a82] rounded hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] cursor-pointer"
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
                    className="px-2 py-1 text-[10px] font-semibold text-white bg-[#e53945] rounded cursor-pointer"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full inline-flex items-center justify-center gap-1 py-1 text-[11px] font-medium rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] text-[#e53945] hover:border-[#e53945] cursor-pointer"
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
              className="flex flex-col items-center justify-center py-2 px-2 rounded bg-[#0fa981] hover:bg-[#077d69] disabled:opacity-40 text-white transition-colors cursor-pointer"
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
              className="flex flex-col items-center justify-center py-2 px-2 rounded bg-[#e53945] hover:bg-[#d32f3f] disabled:opacity-40 text-white transition-colors cursor-pointer"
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
            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#7a7a82]">
              <span>Bid {formatPaperPrice(ticker?.bid ?? sellQuote)}</span>
              <span>Sprd {formatPaperPrice(spread)}</span>
              <span>Ask {formatPaperPrice(ticker?.ask ?? buyQuote)}</span>
            </div>
          )}

          {/* Market / Limit Toggle */}
          <div className="grid grid-cols-2 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#18181a] text-[11px] font-medium">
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
                    ? 'bg-white dark:bg-[#262629] text-[#121212] dark:text-white font-semibold'
                    : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {orderType === 'limit' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-[#7a7a82]">
                <span>Limit Price</span>
                <div className="flex items-center gap-1.5 font-mono">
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
                className="w-full px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#0fa981]"
              />
              <div className="pt-1 flex items-center justify-between text-[10px]">
                <label className="inline-flex items-center gap-1.5 text-[#7a7a82] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ocoEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setOcoEnabled(next);
                      if (next && (!ocoLimitInput || Number(ocoLimitInput) <= 0) && markPrice > 0) {
                        setOcoLimitInput(String(roundToAssetTick(markPrice * 1.005, symbol)));
                      }
                    }}
                    className="accent-[#0fa981] cursor-pointer"
                  />
                  <span>Link OCO Second Price</span>
                </label>
                {ocoEnabled && (
                  <div className="flex items-center gap-1.5 font-mono text-[#7a7a82]">
                    <button
                      type="button"
                      onClick={() =>
                        markPrice > 0 &&
                        setOcoLimitInput(String(roundToAssetTick(markPrice * 0.99, symbol)))
                      }
                      className="hover:text-[#0fa981] cursor-pointer"
                    >
                      -1%
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        markPrice > 0 &&
                        setOcoLimitInput(String(roundToAssetTick(markPrice * 1.01, symbol)))
                      }
                      className="hover:text-[#0fa981] cursor-pointer"
                    >
                      +1%
                    </button>
                  </div>
                )}
              </div>
              {ocoEnabled && (
                <input
                  type="number"
                  step="any"
                  aria-label="OCO secondary limit price"
                  value={ocoLimitInput}
                  onChange={(e) => setOcoLimitInput(e.target.value)}
                  className="w-full px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#0fa981]"
                />
              )}
            </div>
          )}
        </div>

        {/* Leverage, Order Size & Risk Controls */}
        <div className="p-3 space-y-2.5 text-[11px]">
          {/* Isolated Leverage slider + input box */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#7a7a82]">Leverage · Isolated</span>
              <div className="relative w-16 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  aria-label="Leverage multiplier"
                  value={leverage}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val)) return;
                    setLeverage(Math.max(1, Math.min(50, Math.round(val))));
                  }}
                  className="w-full pl-2 pr-4 py-0.5 text-right text-[11px] font-mono font-semibold bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff] tabular-nums"
                />
                <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#7a7a82]">
                  x
                </span>
              </div>
            </div>
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              aria-label="Leverage slider"
              value={leverage}
              onChange={(e) => setLeverage(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              className="w-full h-1.5 bg-[#e4e4e7] dark:bg-[#262629] rounded-lg appearance-none cursor-pointer accent-[#2962ff]"
            />
            <div className="flex items-center justify-between text-[9px] font-mono text-[#7a7a82] tabular-nums">
              <span>1x</span>
              <span>10x</span>
              <span>25x</span>
              <span>50x</span>
            </div>
          </div>

          {/* Sizing Mode: Risk % | % Bal | USD */}
          <div className="flex items-center justify-between">
            <span className="text-[#7a7a82]">Order Size</span>
            <div className="inline-flex items-center p-0.5 rounded bg-[#f4f4f6] dark:bg-[#18181a] text-[10px]">
              {(
                [
                  { id: 'risk', label: 'Risk %' },
                  { id: 'pct', label: '% Bal' },
                  { id: 'usd', label: 'USD' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSizeMode(m.id)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    sizeMode === m.id
                      ? 'bg-white dark:bg-[#262629] text-[#121212] dark:text-white font-semibold'
                      : 'text-[#7a7a82]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {sizeMode === 'risk' ? (
            <>
              <div className="grid grid-cols-4 gap-1">
                {[0.5, 1, 2, 3].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRiskPct(r)}
                    className={`py-1 text-[10px] font-mono rounded border cursor-pointer transition-colors ${
                      riskPct === r
                        ? 'border-[#2962ff] bg-[#2962ff]/12 text-[#2962ff] dark:text-[#5b8cff] font-semibold'
                        : 'border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                    }`}
                  >
                    {r}%
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0.1}
                  max={25}
                  step={0.1}
                  value={riskPct}
                  onChange={(e) => setRiskPct(Math.max(0.1, Math.min(25, Number(e.target.value) || 1)))}
                  className="flex-1 min-w-0 px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                />
                <span className="text-[10px] font-mono text-[#7a7a82] shrink-0">
                  Risk {formatCurrency(sizingResult.riskUsd)}
                </span>
              </div>
              {slPct <= 0 && (
                <div className="flex items-center gap-1 text-[10px] text-[#d97706]">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>Set Stop Loss % to calculate risk size.</span>
                </div>
              )}
            </>
          ) : sizeMode === 'pct' ? (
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
                        : 'border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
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
                className="w-full px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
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
              className="w-full px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
            />
          )}

          {/* SL / TP % inputs */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[#7a7a82]">Stop Loss (%)</span>
              <input
                type="number"
                min={0}
                step={0.25}
                value={slPct}
                onChange={(e) => setSlPct(Math.max(0, Number(e.target.value) || 0))}
                className="px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[#7a7a82]">Take Profit (%)</span>
              <input
                type="number"
                min={0}
                step={0.25}
                value={tpPct}
                onChange={(e) => setTpPct(Math.max(0, Number(e.target.value) || 0))}
                className="px-2 py-1 text-xs font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
              />
            </label>
          </div>

          {/* Pre-trade Risk & Margin Breakdown */}
          <div className="pt-1 border-t border-[#e4e4e7]/70 dark:border-[#262629] space-y-1 text-[10px] font-mono tabular-nums text-[#7a7a82]">
            <div className="flex items-center justify-between">
              <span className="font-sans">Notional</span>
              <span className="text-[#121212] dark:text-[#e4e4e7]">
                {formatCurrency(effectiveOrderUsd)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans">Margin Req.</span>
              <span className={sizingResult.clampedByMargin ? 'text-[#d97706]' : ''}>
                {formatCurrency(estMarginReq)} · Qty {estQty > 0 ? (estQty >= 1 ? estQty.toFixed(3) : estQty.toFixed(5)) : '0'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans">Est. Fee · R:R</span>
              <span>
                {formatCurrency(estFee)} {rrRatio !== null ? `· 1:${rrRatio.toFixed(2)}` : ''}
              </span>
            </div>
            {leverage > 1 && estLongLiq && estShortLiq && (
              <div className="flex items-center justify-between text-[#e53945]">
                <span className="font-sans">Liq (L / S)</span>
                <span>
                  {formatPaperPrice(estLongLiq, symbol)} / {formatPaperPrice(estShortLiq, symbol)}
                </span>
              </div>
            )}
            {(estLongSl || estLongTp) && !activePos && (
              <div className="flex items-center justify-between">
                <span className="font-sans">Long SL / TP</span>
                <span>
                  {estLongSl ? formatPaperPrice(estLongSl, symbol) : 'Off'} / {estLongTp ? formatPaperPrice(estLongTp, symbol) : 'Off'}
                </span>
              </div>
            )}
            {(slDistLabel || tpDistLabel) && (assetSpec.assetClass === 'Forex' || assetSpec.assetClass === 'Futures') && (
              <div className="flex items-center justify-between">
                <span className="font-sans">Distance ({assetSpec.pipLabel}s)</span>
                <span>
                  {slDistLabel ?? '—'} / {tpDistLabel ?? '—'}
                </span>
              </div>
            )}
          </div>

          {(slPastLongLiq || slPastShortLiq) && (
            <div className="flex items-start gap-1.5 px-2 py-1.5 rounded border border-[#d97706]/40 bg-[#d97706]/10 text-[10px] text-[#d97706]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>Stop-loss sits past estimated liquidation price. Tighten SL% or lower leverage.</span>
            </div>
          )}

        </div>

        {/* Open Position for Active Pair */}
        {activePos && (
          <div className="p-3 space-y-2 bg-[#2962ff]/5 text-[11px]">
            <div className="flex items-center justify-between">
              <span
                className={`font-bold uppercase ${
                  activePos.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                }`}
              >
                {activePos.side} · {activeLev}x
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  activeUnrealized >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                }`}
              >
                {formatSignedCurrency(activeUnrealized)} ({formatPct(activeUnrealizedPct, 2, true)})
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-[#7a7a82]">
              <span>
                Entry <strong className="text-[#121212] dark:text-[#e4e4e7]">{formatPaperPrice(activePos.entryPrice)}</strong>
              </span>
              <span className="text-right">
                Margin <strong className="text-[#121212] dark:text-[#e4e4e7]">{formatCurrency(activeMargin)}</strong>
              </span>
              <span>
                Size <strong className="text-[#121212] dark:text-[#e4e4e7]">{formatCurrency(activePos.sizeUsd)}</strong>
              </span>
              {activePos.liquidationPrice ? (
                <span className="text-right text-[#e53945]">
                  Liq <strong>{formatPaperPrice(activePos.liquidationPrice)}</strong>
                </span>
              ) : (
                <span className="text-right">Spot 1x</span>
              )}
            </div>

            {/* Quick Risk Actions: BE & Trail */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSetPositionBreakeven(activePos.id)}
                title={activeBeStop ? `Move SL to fee-offset breakeven (${formatPaperPrice(activeBeStop)})` : 'Move SL to breakeven'}
                className="inline-flex items-center justify-center gap-1 py-1 text-[10px] font-semibold rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] hover:border-[#2962ff] hover:text-[#2962ff] cursor-pointer"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Breakeven</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTrailPanel((v) => !v)}
                className={`inline-flex items-center justify-center gap-1 py-1 text-[10px] font-semibold rounded border cursor-pointer ${
                  activePos.trailingStop?.active
                    ? 'border-[#d97706] bg-[#d97706]/12 text-[#d97706]'
                    : 'border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] hover:border-[#d97706] hover:text-[#d97706]'
                }`}
              >
                <Activity className="w-3 h-3" />
                <span>{activePos.trailingStop?.active ? 'Trail ON' : 'Trail SL'}</span>
              </button>
            </div>

            {showTrailPanel && (
              <div className="p-2 rounded border border-[#d97706]/40 bg-white dark:bg-[#121212] space-y-1.5 text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#d97706]">Trailing Stop</span>
                  <div className="inline-flex rounded bg-[#f4f4f6] dark:bg-[#18181a] p-0.5">
                    {(['pct', 'price'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTrailMode(m)}
                        className={`px-1.5 py-0.5 rounded cursor-pointer ${
                          trailMode === m ? 'bg-white dark:bg-[#262629] font-semibold' : 'text-[#7a7a82]'
                        }`}
                      >
                        {m === 'pct' ? '%' : '$'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={trailDist}
                    onChange={(e) => setTrailDist(e.target.value)}
                    placeholder={trailMode === 'pct' ? '1.0' : '250'}
                    className="flex-1 min-w-0 px-1.5 py-0.5 font-mono bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#d97706]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = Number(trailDist);
                      if (Number.isFinite(val) && val > 0) {
                        onSetPositionTrailing(activePos.id, { mode: trailMode, distance: val, active: true });
                      }
                    }}
                    className="px-2 py-0.5 font-semibold text-white bg-[#d97706] rounded cursor-pointer"
                  >
                    Apply
                  </button>
                  {activePos.trailingStop?.active && (
                    <button
                      type="button"
                      onClick={() => onSetPositionTrailing(activePos.id, null)}
                      className="px-1.5 py-0.5 text-[#7a7a82] hover:text-[#e53945] cursor-pointer"
                    >
                      Off
                    </button>
                  )}
                </div>
                {activePos.trailingStop?.active && (
                  <div className="font-mono text-[#7a7a82]">
                    Peak {formatPaperPrice(activePos.trailingStop.watermark)} · SL {activePos.stopLoss ? formatPaperPrice(activePos.stopLoss) : '—'}
                  </div>
                )}
              </div>
            )}

            {/* SL / TP Direct Price Inputs */}
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <label className="flex flex-col gap-0.5">
                <span className="text-[#e53945]">SL Price</span>
                <input
                  type="number"
                  step="any"
                  value={editingSl}
                  placeholder="Off"
                  onChange={(e) => setEditingSl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={() => {
                    const v = Number(editingSl);
                    onUpdatePositionSlTp(
                      activePos.id,
                      editingSl.trim() && v > 0 ? v : undefined,
                      activePos.takeProfit
                    );
                  }}
                  className="px-1.5 py-0.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#e53945]"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[#0fa981]">TP Price</span>
                <input
                  type="number"
                  step="any"
                  value={editingTp}
                  placeholder="Off"
                  onChange={(e) => setEditingTp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={() => {
                    const v = Number(editingTp);
                    onUpdatePositionSlTp(
                      activePos.id,
                      activePos.stopLoss,
                      editingTp.trim() && v > 0 ? v : undefined
                    );
                  }}
                  className="px-1.5 py-0.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#0fa981]"
                />
              </label>
            </div>

            {/* Partial Scale-out Buttons */}
            <div className="space-y-1">
              <div className="text-[10px] text-[#7a7a82]">Scale Out (Partial TP)</div>
              <div className="grid grid-cols-3 gap-1">
                {[0.25, 0.5, 0.75].map((frac) => (
                  <button
                    key={frac}
                    type="button"
                    onClick={() => onPartialClosePosition(activePos.id, frac)}
                    className="py-1 text-[10px] font-mono font-medium rounded border border-[#0fa981]/50 bg-white dark:bg-[#121212] text-[#0fa981] hover:bg-[#0fa981]/10 cursor-pointer"
                  >
                    -{Math.round(frac * 100)}%
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onClosePosition(activePos.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] text-[#121212] dark:text-white hover:border-[#e53945] hover:text-[#e53945] transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3" />
              <span>Close 100% {symbol}</span>
            </button>
          </div>
        )}

        {/* Account Summary */}
        <div className="p-3 space-y-1.5 text-[11px] font-mono tabular-nums">
          <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-[#7a7a82] mb-1">
            Account Summary
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Equity</span>
            <span className="font-bold text-[#121212] dark:text-white">
              {formatCurrency(acctSummary.equity)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Balance</span>
            <span>{formatCurrency(account.cashBalance)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Margin Used</span>
            <span>{formatCurrency(acctSummary.marginUsed)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Available</span>
            <span>{formatCurrency(acctSummary.available)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Unrealized P&amp;L</span>
            <span
              className={
                acctSummary.unrealizedPnl >= 0 ? 'text-[#0fa981] font-semibold' : 'text-[#e53945] font-semibold'
              }
            >
              {formatSignedCurrency(acctSummary.unrealizedPnl)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Realized P&amp;L</span>
            <span
              className={
                acctSummary.realizedPnl >= 0 ? 'text-[#0fa981] font-semibold' : 'text-[#e53945] font-semibold'
              }
            >
              {formatSignedCurrency(acctSummary.realizedPnl)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Return</span>
            <span className={totalReturnPct >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}>
              {formatPct(totalReturnPct, 2, true)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#7a7a82] font-sans">Win Rate</span>
            <span>
              {stats.winRate.toFixed(0)}% ({stats.wins}/{stats.total})
            </span>
          </div>
          {stats.avgR !== null && (
            <div className="flex justify-between">
              <span className="text-[#7a7a82] font-sans">Avg R-Mult</span>
              <span className={stats.avgR >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}>
                {stats.avgR >= 0 ? '+' : ''}{stats.avgR.toFixed(2)}R
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
