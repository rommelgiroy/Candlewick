import type {
  CcxtExchangeId,
  LivePaperAccount,
  LivePaperClosedTrade,
  LivePaperExitReason,
  LivePaperOrder,
  LivePaperPosition,
  LivePaperSide,
  LiveTickerSnapshot,
  TrailingStopConfig,
} from '../types/trading';
import { formatAssetPrice, getDisplaySymbol } from './marketSpecs';

const LIVE_PAPER_STORAGE_KEY = 'pinebench.live_paper.v1';
const PAPER_SOUND_STORAGE_KEY = 'pinebench.paper_sound.v1';

export const MAINTENANCE_MARGIN_RATE = 0.005; // 0.5% isolated maintenance margin buffer
export const LEVERAGE_PRESETS = [1, 2, 5, 10, 20, 50] as const;
export const DEFAULT_SETUP_TAGS = [
  'Breakout',
  'Pullback',
  'Reversal',
  'Range',
  'News',
  'Trend',
] as const;

export type TriggerSoundReason = 'SL' | 'TP' | 'Trail' | 'Liq';

export function loadPaperSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(PAPER_SOUND_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function savePaperSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(PAPER_SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

let paperAudioCtx: AudioContext | null = null;

function getPaperAudioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!paperAudioCtx) paperAudioCtx = new AudioCtx();
    return paperAudioCtx;
  } catch {
    return null;
  }
}

export function unlockPaperAudio(): void {
  try {
    const ctx = getPaperAudioCtx();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // ignore autoplay restriction
  }
}

export function playPaperTriggerSound(reason: TriggerSoundReason): void {
  try {
    const ctx = getPaperAudioCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    if (reason === 'TP') {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.085;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.36);
      });
    } else if (reason === 'Trail') {
      const notes = [440.0, 554.37];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.09;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.075, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.27);
      });
    } else {
      const notes = reason === 'Liq' ? [349.23, 261.63, 196.0] : [392.0, 293.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.11;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.085, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.32);
      });
    }
  } catch {
    // ignore Web Audio errors gracefully
  }
}

export function normalizeLeverage(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) return 1;
  return Math.min(50, Math.round(raw * 10) / 10);
}

export function getPositionLeverage(pos: Pick<LivePaperPosition, 'leverage'>): number {
  return normalizeLeverage(pos.leverage);
}

export function getPositionMarginUsed(
  pos: Pick<LivePaperPosition, 'sizeUsd' | 'leverage' | 'marginUsed'>
): number {
  if (typeof pos.marginUsed === 'number' && Number.isFinite(pos.marginUsed) && pos.marginUsed >= 0) {
    return pos.marginUsed;
  }
  return pos.sizeUsd / getPositionLeverage(pos);
}

export function getOrderMarginUsed(
  ord: Pick<LivePaperOrder, 'sizeUsd' | 'leverage'>
): number {
  return ord.sizeUsd / normalizeLeverage(ord.leverage);
}

/**
 * Isolated margin liquidation price estimate with maintenance margin buffer.
 * Returns undefined at 1x (spot mode).
 */
export function calcLiquidationPrice(
  side: LivePaperSide,
  entryPrice: number,
  leverage: number,
  maintenanceRate = MAINTENANCE_MARGIN_RATE
): number | undefined {
  const lev = normalizeLeverage(leverage);
  if (lev <= 1 || !Number.isFinite(entryPrice) || entryPrice <= 0) return undefined;
  const move = Math.max(0.002, 1 / lev - maintenanceRate);
  const liq = side === 'long' ? entryPrice * (1 - move) : entryPrice * (1 + move);
  if (!Number.isFinite(liq) || liq <= 0) return undefined;
  return Number(liq.toPrecision(7));
}

/**
 * Fee-offset breakeven stop so hitting BE preserves account value after round-trip commissions.
 */
export function calcBreakevenStop(
  side: LivePaperSide,
  entryPrice: number,
  feePct: number
): number {
  const roundTripFee = (Math.max(0, feePct) / 100) * 2;
  const be =
    side === 'long'
      ? entryPrice * (1 + roundTripFee)
      : entryPrice * (1 - roundTripFee);
  return Number(be.toPrecision(7));
}

/**
 * Computes notional position size (USD) that risks `riskPct`% of `equity` at `stopLossPrice`.
 */
export function calcRiskSizedOrderUsd(
  equity: number,
  riskPct: number,
  entryPrice: number,
  stopLossPrice: number | undefined,
  maxNotional: number
): { notionalUsd: number; riskUsd: number; stopDistancePct: number } {
  const safeEq = Math.max(0, Number.isFinite(equity) ? equity : 0);
  const safeRiskPct = Math.max(0, Math.min(100, Number.isFinite(riskPct) ? riskPct : 0));
  const riskUsd = safeEq * (safeRiskPct / 100);
  if (
    !stopLossPrice ||
    !Number.isFinite(stopLossPrice) ||
    stopLossPrice <= 0 ||
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0
  ) {
    return { notionalUsd: 0, riskUsd, stopDistancePct: 0 };
  }
  const stopDistancePct = Math.abs(entryPrice - stopLossPrice) / entryPrice;
  if (stopDistancePct <= 0.0001) {
    return { notionalUsd: 0, riskUsd, stopDistancePct: 0 };
  }
  const rawNotional = riskUsd / stopDistancePct;
  const notionalUsd = Math.max(0, Math.min(rawNotional, Math.max(0, maxNotional)));
  return { notionalUsd, riskUsd, stopDistancePct: stopDistancePct * 100 };
}

function calcInitialRiskUsd(
  entryPrice: number,
  qty: number,
  stopLoss: number | undefined
): number | undefined {
  if (!stopLoss || !Number.isFinite(stopLoss) || stopLoss <= 0 || !Number.isFinite(qty) || qty <= 0) {
    return undefined;
  }
  const dist = Math.abs(entryPrice - stopLoss);
  return dist > 0 ? dist * qty : undefined;
}

function roundPricePrecise(val: number): number {
  const decimals =
    Math.abs(val) >= 1000 ? 2 : Math.abs(val) >= 1 ? 3 : Math.abs(val) >= 0.01 ? 5 : 7;
  return Number(val.toFixed(decimals));
}

function computeTrailingCandidate(
  side: LivePaperSide,
  watermark: number,
  cfg: Pick<TrailingStopConfig, 'mode' | 'distance'>
): number | null {
  if (!Number.isFinite(watermark) || watermark <= 0 || !Number.isFinite(cfg.distance) || cfg.distance <= 0) {
    return null;
  }
  const raw =
    cfg.mode === 'pct'
      ? side === 'long'
        ? watermark * (1 - cfg.distance / 100)
        : watermark * (1 + cfg.distance / 100)
      : side === 'long'
        ? watermark - cfg.distance
        : watermark + cfg.distance;
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return roundPricePrecise(raw);
}

export function createDefaultPaperAccount(startingBalance = 10000, feePct = 0.05): LivePaperAccount {
  const safeBal = Math.max(100, Number.isFinite(startingBalance) ? startingBalance : 10000);
  const safeFee = Math.max(0, Math.min(2, Number.isFinite(feePct) ? feePct : 0.05));
  return {
    startingBalance: safeBal,
    cashBalance: safeBal,
    feePct: safeFee,
    nextId: 1,
    positions: [],
    pendingOrders: [],
    closedTrades: [],
  };
}

export function loadLivePaperAccount(): LivePaperAccount {
  try {
    const raw = window.localStorage.getItem(LIVE_PAPER_STORAGE_KEY);
    if (!raw) return createDefaultPaperAccount();
    const parsed = JSON.parse(raw) as Partial<LivePaperAccount>;
    if (!parsed || typeof parsed.cashBalance !== 'number' || !Number.isFinite(parsed.cashBalance)) {
      return createDefaultPaperAccount();
    }
    const positions: LivePaperPosition[] = Array.isArray(parsed.positions)
      ? parsed.positions.map((p) => {
          const leverage = normalizeLeverage(p.leverage);
          const marginUsed =
            typeof p.marginUsed === 'number' && Number.isFinite(p.marginUsed) && p.marginUsed >= 0
              ? p.marginUsed
              : p.sizeUsd / leverage;
          return {
            ...p,
            leverage,
            marginUsed,
            liquidationPrice:
              typeof p.liquidationPrice === 'number' && p.liquidationPrice > 0
                ? p.liquidationPrice
                : calcLiquidationPrice(p.side, p.entryPrice, leverage),
            initialQty: p.initialQty ?? p.qty,
            initialRiskUsd: p.initialRiskUsd ?? calcInitialRiskUsd(p.entryPrice, p.qty, p.stopLoss),
            setupTags: Array.isArray(p.setupTags) ? p.setupTags : [],
          };
        })
      : [];
    const pendingOrders: LivePaperOrder[] = Array.isArray(parsed.pendingOrders)
      ? parsed.pendingOrders.map((o) => ({
          ...o,
          leverage: normalizeLeverage(o.leverage),
          setupTags: Array.isArray(o.setupTags) ? o.setupTags : [],
        }))
      : [];
    const closedTrades: LivePaperClosedTrade[] = Array.isArray(parsed.closedTrades)
      ? parsed.closedTrades.map((t) => ({
          ...t,
          leverage: normalizeLeverage(t.leverage),
          setupTags: Array.isArray(t.setupTags) ? t.setupTags : [],
        }))
      : [];

    return {
      startingBalance:
        typeof parsed.startingBalance === 'number' && parsed.startingBalance >= 100
          ? parsed.startingBalance
          : 10000,
      cashBalance: parsed.cashBalance,
      feePct:
        typeof parsed.feePct === 'number' && parsed.feePct >= 0 && parsed.feePct <= 2
          ? parsed.feePct
          : 0.05,
      nextId: typeof parsed.nextId === 'number' && parsed.nextId >= 1 ? parsed.nextId : 1,
      positions,
      pendingOrders,
      closedTrades,
    };
  } catch {
    return createDefaultPaperAccount();
  }
}

export function saveLivePaperAccount(account: LivePaperAccount): void {
  try {
    window.localStorage.setItem(LIVE_PAPER_STORAGE_KEY, JSON.stringify(account));
  } catch {
    // ignore storage quota errors
  }
}

export function formatPaperPrice(val: number, symbol?: string): string {
  if (!Number.isFinite(val)) return '—';
  if (symbol) return formatAssetPrice(val, symbol);
  const a = Math.abs(val);
  if (a >= 1000) {
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (a >= 1) return val.toFixed(3);
  if (a >= 0.01) return val.toFixed(5);
  return val.toFixed(7);
}

export function getFillPrice(
  side: LivePaperSide,
  ticker: Pick<LiveTickerSnapshot, 'last' | 'bid' | 'ask'> | null,
  fallbackPrice: number
): number {
  if (ticker) {
    if (side === 'long' && typeof ticker.ask === 'number' && ticker.ask > 0) return ticker.ask;
    if (side === 'short' && typeof ticker.bid === 'number' && ticker.bid > 0) return ticker.bid;
    if (Number.isFinite(ticker.last) && ticker.last > 0) return ticker.last;
  }
  return fallbackPrice;
}

export function getExitPrice(
  positionSide: LivePaperSide,
  ticker: Pick<LiveTickerSnapshot, 'last' | 'bid' | 'ask'> | null,
  fallbackPrice: number
): number {
  if (ticker) {
    if (positionSide === 'long' && typeof ticker.bid === 'number' && ticker.bid > 0) {
      return ticker.bid;
    }
    if (positionSide === 'short' && typeof ticker.ask === 'number' && ticker.ask > 0) {
      return ticker.ask;
    }
    if (Number.isFinite(ticker.last) && ticker.last > 0) return ticker.last;
  }
  return fallbackPrice;
}

export function calcUnrealizedPnl(pos: LivePaperPosition, markPrice: number): number {
  if (!Number.isFinite(markPrice) || markPrice <= 0) return -pos.entryFee;
  const diff = pos.side === 'long' ? markPrice - pos.entryPrice : pos.entryPrice - markPrice;
  return diff * pos.qty - pos.entryFee;
}

export function calcReservedMargin(account: LivePaperAccount): number {
  const posMargin = account.positions.reduce((s, p) => s + getPositionMarginUsed(p), 0);
  const ordMargin = account.pendingOrders.reduce((s, o) => s + getOrderMarginUsed(o), 0);
  return posMargin + ordMargin;
}

export function calcAvailableBalance(account: LivePaperAccount): number {
  return Math.max(0, account.cashBalance - calcReservedMargin(account));
}

export function calcAccountEquity(
  account: LivePaperAccount,
  getPrice: (symbol: string, exchange: CcxtExchangeId) => number
): { equity: number; unrealizedPnl: number; realizedPnl: number; marginUsed: number; available: number } {
  let unrealizedPnl = 0;
  for (const pos of account.positions) {
    const px = getPrice(pos.symbol, pos.exchange);
    unrealizedPnl += calcUnrealizedPnl(pos, px > 0 ? px : pos.entryPrice);
  }
  const realizedPnl = account.closedTrades.reduce((s, t) => s + t.netPnl, 0);
  const marginUsed = calcReservedMargin(account);
  const equity = account.cashBalance + unrealizedPnl;
  const available = Math.max(0, account.cashBalance - marginUsed);
  return { equity, unrealizedPnl, realizedPnl, marginUsed, available };
}

export function calcPaperStats(closedTrades: LivePaperClosedTrade[]) {
  const total = closedTrades.length;
  const wins = closedTrades.filter((t) => t.netPnl > 0);
  const losses = closedTrades.filter((t) => t.netPnl < 0);
  const grossWin = wins.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
  const winRate = total > 0 ? (wins.length / total) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
  const totalFees = closedTrades.reduce((s, t) => s + t.commission, 0);
  const avgWin = wins.length > 0 ? grossWin / wins.length : 0;
  const avgLoss = losses.length > 0 ? -grossLoss / losses.length : 0;
  const expectancy = total > 0 ? (grossWin - grossLoss) / total : 0;
  const rTrades = closedTrades.filter((t) => typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple));
  const avgR =
    rTrades.length > 0
      ? rTrades.reduce((s, t) => s + (t.rMultiple ?? 0), 0) / rTrades.length
      : null;
  return {
    total,
    wins: wins.length,
    losses: losses.length,
    winRate,
    profitFactor,
    totalFees,
    avgWin,
    avgLoss,
    expectancy,
    avgR,
  };
}

export interface PaperEquityPoint {
  idx: number;
  time: number;
  equity: number;
  drawdownPct: number;
  tradeId?: number;
}

export interface PaperTagStat {
  tag: string;
  trades: number;
  wins: number;
  winRate: number;
  netPnl: number;
  avgR: number | null;
}

export function calcPaperAnalytics(account: LivePaperAccount): {
  maxConsecWins: number;
  maxConsecLosses: number;
  maxDrawdownAbs: number;
  maxDrawdownPct: number;
  equitySeries: PaperEquityPoint[];
  tagBreakdown: PaperTagStat[];
} {
  const chronological = [...account.closedTrades].sort((a, b) => a.closedAt - b.closedAt);
  let curEq = account.startingBalance;
  let peakEq = account.startingBalance;
  let maxDrawdownAbs = 0;
  let maxDrawdownPct = 0;
  let curW = 0;
  let curL = 0;
  let maxConsecWins = 0;
  let maxConsecLosses = 0;

  const equitySeries: PaperEquityPoint[] = [
    {
      idx: 0,
      time: chronological[0]?.openedAt ?? Date.now(),
      equity: account.startingBalance,
      drawdownPct: 0,
    },
  ];

  const tagMap = new Map<string, { trades: number; wins: number; netPnl: number; rSum: number; rCount: number }>();

  chronological.forEach((t, i) => {
    curEq += t.netPnl;
    if (curEq > peakEq) peakEq = curEq;
    const ddAbs = Math.max(0, peakEq - curEq);
    const ddPct = peakEq > 0 ? (ddAbs / peakEq) * 100 : 0;
    if (ddAbs > maxDrawdownAbs) maxDrawdownAbs = ddAbs;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equitySeries.push({
      idx: i + 1,
      time: t.closedAt,
      equity: curEq,
      drawdownPct: ddPct,
      tradeId: t.id,
    });

    if (t.netPnl > 0) {
      curW += 1;
      curL = 0;
      if (curW > maxConsecWins) maxConsecWins = curW;
    } else if (t.netPnl < 0) {
      curL += 1;
      curW = 0;
      if (curL > maxConsecLosses) maxConsecLosses = curL;
    }

    const tags = t.setupTags && t.setupTags.length > 0 ? t.setupTags : ['Untagged'];
    for (const rawTag of tags) {
      const tag = rawTag.trim() || 'Untagged';
      const prev = tagMap.get(tag) ?? { trades: 0, wins: 0, netPnl: 0, rSum: 0, rCount: 0 };
      prev.trades += 1;
      if (t.netPnl > 0) prev.wins += 1;
      prev.netPnl += t.netPnl;
      if (typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple)) {
        prev.rSum += t.rMultiple;
        prev.rCount += 1;
      }
      tagMap.set(tag, prev);
    }
  });

  const tagBreakdown: PaperTagStat[] = Array.from(tagMap.entries())
    .map(([tag, st]) => ({
      tag,
      trades: st.trades,
      wins: st.wins,
      winRate: st.trades > 0 ? (st.wins / st.trades) * 100 : 0,
      netPnl: st.netPnl,
      avgR: st.rCount > 0 ? st.rSum / st.rCount : null,
    }))
    .sort((a, b) => b.netPnl - a.netPnl);

  return {
    maxConsecWins,
    maxConsecLosses,
    maxDrawdownAbs,
    maxDrawdownPct,
    equitySeries,
    tagBreakdown,
  };
}

export function closePaperPosition(
  account: LivePaperAccount,
  positionId: number,
  exitPrice: number,
  reason: LivePaperExitReason,
  now = Date.now()
): { account: LivePaperAccount; closed: LivePaperClosedTrade | null } {
  const pos = account.positions.find((p) => p.id === positionId);
  if (!pos || !Number.isFinite(exitPrice) || exitPrice <= 0) {
    return { account, closed: null };
  }
  const leverage = getPositionLeverage(pos);
  const marginUsed = getPositionMarginUsed(pos);
  const feeRate = Math.max(0, account.feePct) / 100;
  const exitFee = exitPrice * pos.qty * feeRate;
  const gross =
    pos.side === 'long'
      ? (exitPrice - pos.entryPrice) * pos.qty
      : (pos.entryPrice - exitPrice) * pos.qty;
  const totalComm = pos.entryFee + exitFee;
  let netPnl = gross - totalComm;
  // Isolated margin cap: loss cannot exceed isolated margin locked on this position
  if (leverage > 1 && netPnl < -marginUsed) {
    netPnl = -marginUsed;
  }
  const returnPct = marginUsed > 0 ? (netPnl / marginUsed) * 100 : 0;
  const rMultiple =
    pos.initialRiskUsd && pos.initialRiskUsd > 0 ? netPnl / pos.initialRiskUsd : undefined;

  const closed: LivePaperClosedTrade = {
    id: pos.id,
    symbol: pos.symbol,
    exchange: pos.exchange,
    side: pos.side,
    qty: pos.qty,
    entryPrice: pos.entryPrice,
    exitPrice,
    sizeUsd: pos.sizeUsd,
    leverage,
    isPartial: false,
    rMultiple,
    setupTags: pos.setupTags ? [...pos.setupTags] : [],
    commission: totalComm,
    netPnl,
    returnPct,
    reason,
    openedAt: pos.openedAt,
    closedAt: now,
    note: pos.note,
  };

  return {
    account: {
      ...account,
      cashBalance: account.cashBalance + netPnl,
      positions: account.positions.filter((p) => p.id !== positionId),
      closedTrades: [closed, ...account.closedTrades],
    },
    closed,
  };
}

/**
 * Partially closes a fraction (e.g. 0.25, 0.5, 0.75) of an open position at market price.
 */
export function partialClosePaperPosition(
  account: LivePaperAccount,
  positionId: number,
  fraction: number,
  exitPrice: number,
  reason: LivePaperExitReason = 'Partial TP',
  now = Date.now()
): { account: LivePaperAccount; closed: LivePaperClosedTrade | null } {
  const pos = account.positions.find((p) => p.id === positionId);
  if (!pos || !Number.isFinite(exitPrice) || exitPrice <= 0) {
    return { account, closed: null };
  }
  const frac = Math.max(0.05, Math.min(1, fraction));
  if (frac >= 0.999) {
    return closePaperPosition(account, positionId, exitPrice, reason, now);
  }

  const leverage = getPositionLeverage(pos);
  const fullMargin = getPositionMarginUsed(pos);
  const closeQty = pos.qty * frac;
  const closeSizeUsd = pos.sizeUsd * frac;
  const closeMargin = fullMargin * frac;
  const closeEntryFee = pos.entryFee * frac;
  const feeRate = Math.max(0, account.feePct) / 100;
  const closeExitFee = exitPrice * closeQty * feeRate;
  const gross =
    pos.side === 'long'
      ? (exitPrice - pos.entryPrice) * closeQty
      : (pos.entryPrice - exitPrice) * closeQty;
  const totalComm = closeEntryFee + closeExitFee;
  let netPnl = gross - totalComm;
  if (leverage > 1 && netPnl < -closeMargin) {
    netPnl = -closeMargin;
  }
  const returnPct = closeMargin > 0 ? (netPnl / closeMargin) * 100 : 0;
  const closeRiskUsd = pos.initialRiskUsd ? pos.initialRiskUsd * frac : undefined;
  const rMultiple = closeRiskUsd && closeRiskUsd > 0 ? netPnl / closeRiskUsd : undefined;

  const closed: LivePaperClosedTrade = {
    id: account.nextId,
    symbol: pos.symbol,
    exchange: pos.exchange,
    side: pos.side,
    qty: closeQty,
    entryPrice: pos.entryPrice,
    exitPrice,
    sizeUsd: closeSizeUsd,
    leverage,
    isPartial: true,
    parentPositionId: pos.id,
    rMultiple,
    setupTags: pos.setupTags ? [...pos.setupTags] : [],
    commission: totalComm,
    netPnl,
    returnPct,
    reason,
    openedAt: pos.openedAt,
    closedAt: now,
    note: pos.note,
  };

  const remFrac = 1 - frac;
  const updatedPos: LivePaperPosition = {
    ...pos,
    qty: pos.qty * remFrac,
    sizeUsd: pos.sizeUsd * remFrac,
    marginUsed: fullMargin * remFrac,
    entryFee: pos.entryFee * remFrac,
    initialRiskUsd: pos.initialRiskUsd ? pos.initialRiskUsd * remFrac : undefined,
  };

  return {
    account: {
      ...account,
      nextId: account.nextId + 1,
      cashBalance: account.cashBalance + netPnl,
      positions: account.positions.map((p) => (p.id === positionId ? updatedPos : p)),
      closedTrades: [closed, ...account.closedTrades],
    },
    closed,
  };
}

export function setPositionBreakeven(
  account: LivePaperAccount,
  positionId: number,
  currentPrice: number
): { account: LivePaperAccount; stopLoss?: number; error?: string } {
  const pos = account.positions.find((p) => p.id === positionId);
  if (!pos) return { account, error: 'Position not found.' };
  const beStop = calcBreakevenStop(pos.side, pos.entryPrice, account.feePct);
  if (pos.side === 'long' && currentPrice > 0 && beStop >= currentPrice) {
    return {
      account,
      error: `Price must be above ${formatPaperPrice(beStop)} to move SL to breakeven.`,
    };
  }
  if (pos.side === 'short' && currentPrice > 0 && beStop <= currentPrice) {
    return {
      account,
      error: `Price must be below ${formatPaperPrice(beStop)} to move SL to breakeven.`,
    };
  }
  return {
    account: {
      ...account,
      positions: account.positions.map((p) =>
        p.id === positionId
          ? {
              ...p,
              stopLoss: beStop,
            }
          : p
      ),
    },
    stopLoss: beStop,
  };
}

export function setPositionTrailingStop(
  account: LivePaperAccount,
  positionId: number,
  config: { mode: 'pct' | 'price'; distance: number; active: boolean } | null,
  currentPrice: number
): { account: LivePaperAccount; stopLoss?: number } {
  const pos = account.positions.find((p) => p.id === positionId);
  if (!pos) return { account };
  if (!config || !config.active || !Number.isFinite(config.distance) || config.distance <= 0) {
    return {
      account: {
        ...account,
        positions: account.positions.map((p) =>
          p.id === positionId
            ? {
                ...p,
                trailingStop: p.trailingStop ? { ...p.trailingStop, active: false } : undefined,
              }
            : p
        ),
      },
      stopLoss: pos.stopLoss,
    };
  }

  const refPx = currentPrice > 0 ? currentPrice : pos.entryPrice;
  const watermark =
    pos.side === 'long' ? Math.max(pos.entryPrice, refPx) : Math.min(pos.entryPrice, refPx);
  const candidate = computeTrailingCandidate(pos.side, watermark, config);
  let nextSl = pos.stopLoss;
  if (candidate !== null) {
    if (pos.side === 'long') {
      nextSl = typeof pos.stopLoss === 'number' && pos.stopLoss > 0 ? Math.max(pos.stopLoss, candidate) : candidate;
    } else {
      nextSl = typeof pos.stopLoss === 'number' && pos.stopLoss > 0 ? Math.min(pos.stopLoss, candidate) : candidate;
    }
  }

  return {
    account: {
      ...account,
      positions: account.positions.map((p) =>
        p.id === positionId
          ? {
              ...p,
              stopLoss: nextSl,
              trailingStop: {
                mode: config.mode,
                distance: config.distance,
                active: true,
                watermark,
              },
            }
          : p
      ),
    },
    stopLoss: nextSl,
  };
}

export function updatePendingLimitPrice(
  account: LivePaperAccount,
  orderId: number,
  newLimitPrice: number
): { account: LivePaperAccount; order?: LivePaperOrder } {
  if (!Number.isFinite(newLimitPrice) || newLimitPrice <= 0) return { account };
  let updated: LivePaperOrder | undefined;
  const rounded = roundPricePrecise(newLimitPrice);
  const pendingOrders = account.pendingOrders.map((o) => {
    if (o.id !== orderId) return o;
    const ratio = o.limitPrice > 0 ? rounded / o.limitPrice : 1;
    updated = {
      ...o,
      limitPrice: rounded,
      stopLoss: o.stopLoss ? roundPricePrecise(o.stopLoss * ratio) : undefined,
      takeProfit: o.takeProfit ? roundPricePrecise(o.takeProfit * ratio) : undefined,
    };
    return updated;
  });
  return { account: { ...account, pendingOrders }, order: updated };
}

export function openPaperMarketOrder(
  account: LivePaperAccount,
  params: {
    symbol: string;
    exchange: CcxtExchangeId;
    side: LivePaperSide;
    fillPrice: number;
    sizeUsd: number; // notional USD exposure
    leverage?: number;
    stopLoss?: number;
    takeProfit?: number;
    setupTags?: string[];
    note?: string;
    now?: number;
  }
): { account: LivePaperAccount; opened?: LivePaperPosition; closed?: LivePaperClosedTrade; error?: string } {
  const {
    symbol,
    exchange,
    side,
    fillPrice,
    sizeUsd,
    leverage: rawLev = 1,
    stopLoss,
    takeProfit,
    setupTags = [],
    note = '',
    now = Date.now(),
  } = params;
  if (!Number.isFinite(fillPrice) || fillPrice <= 0) {
    return { account, error: 'Waiting for a valid market price.' };
  }
  const leverage = normalizeLeverage(rawLev);

  let working = account;
  let closedOnReverse: LivePaperClosedTrade | undefined;

  const existing = working.positions.find((p) => p.symbol === symbol && p.exchange === exchange);
  if (existing) {
    if (existing.side === side) {
      const avail = calcAvailableBalance(working);
      const maxNotional = avail * leverage;
      const clampedSize = Math.min(sizeUsd, maxNotional);
      if (clampedSize < 1) {
        return { account, error: 'Insufficient available paper margin.' };
      }
      const addMargin = clampedSize / leverage;
      const addQty = clampedSize / fillPrice;
      const addFee = clampedSize * (Math.max(0, working.feePct) / 100);
      const newQty = existing.qty + addQty;
      const newEntry = (existing.entryPrice * existing.qty + fillPrice * addQty) / newQty;
      const newSizeUsd = existing.sizeUsd + clampedSize;
      const newMargin = getPositionMarginUsed(existing) + addMargin;
      const effLev = newMargin > 0 ? normalizeLeverage(newSizeUsd / newMargin) : leverage;
      const nextSl = stopLoss ?? existing.stopLoss;
      const mergedTags = Array.from(new Set([...(existing.setupTags ?? []), ...setupTags]));
      const updated: LivePaperPosition = {
        ...existing,
        qty: newQty,
        initialQty: (existing.initialQty ?? existing.qty) + addQty,
        sizeUsd: newSizeUsd,
        leverage: effLev,
        marginUsed: newMargin,
        liquidationPrice: calcLiquidationPrice(existing.side, newEntry, effLev),
        entryPrice: newEntry,
        entryFee: existing.entryFee + addFee,
        stopLoss: nextSl,
        takeProfit: takeProfit ?? existing.takeProfit,
        initialRiskUsd: calcInitialRiskUsd(newEntry, newQty, nextSl),
        setupTags: mergedTags,
      };
      return {
        account: {
          ...working,
          positions: working.positions.map((p) => (p.id === existing.id ? updated : p)),
        },
        opened: updated,
      };
    } else {
      const rev = closePaperPosition(working, existing.id, fillPrice, 'Reverse', now);
      working = rev.account;
      closedOnReverse = rev.closed ?? undefined;
    }
  }

  const avail = calcAvailableBalance(working);
  const maxNotional = avail * leverage;
  const effectiveSize = Math.min(sizeUsd, maxNotional);
  if (effectiveSize < 1) {
    return {
      account: working,
      closed: closedOnReverse,
      error: 'Insufficient available paper margin.',
    };
  }

  const marginUsed = effectiveSize / leverage;
  const qty = effectiveSize / fillPrice;
  const entryFee = effectiveSize * (Math.max(0, working.feePct) / 100);
  const opened: LivePaperPosition = {
    id: working.nextId,
    symbol,
    exchange,
    side,
    qty,
    initialQty: qty,
    entryPrice: fillPrice,
    sizeUsd: effectiveSize,
    leverage,
    marginUsed,
    liquidationPrice: calcLiquidationPrice(side, fillPrice, leverage),
    stopLoss,
    takeProfit,
    initialRiskUsd: calcInitialRiskUsd(fillPrice, qty, stopLoss),
    setupTags: [...setupTags],
    entryFee,
    openedAt: now,
    note,
  };

  return {
    account: {
      ...working,
      nextId: working.nextId + 1,
      positions: [opened, ...working.positions],
    },
    opened,
    closed: closedOnReverse,
  };
}

export function placePaperLimitOrder(
  account: LivePaperAccount,
  params: {
    symbol: string;
    exchange: CcxtExchangeId;
    side: LivePaperSide;
    triggerKind?: 'limit' | 'stop';
    limitPrice: number;
    sizeUsd: number;
    leverage?: number;
    stopLoss?: number;
    takeProfit?: number;
    setupTags?: string[];
    ocoGroupId?: string;
    note?: string;
    now?: number;
  }
): { account: LivePaperAccount; order?: LivePaperOrder; error?: string } {
  const {
    symbol,
    exchange,
    side,
    triggerKind = 'limit',
    limitPrice,
    sizeUsd,
    leverage: rawLev = 1,
    stopLoss,
    takeProfit,
    setupTags = [],
    ocoGroupId,
    note = '',
    now = Date.now(),
  } = params;
  if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
    return { account, error: 'Enter a valid limit price.' };
  }
  const leverage = normalizeLeverage(rawLev);
  const requiredMargin = sizeUsd / leverage;
  const avail = calcAvailableBalance(account);
  if (sizeUsd < 1) {
    return { account, error: 'Order size must be at least $1.' };
  }
  if (requiredMargin > avail + 0.001) {
    return { account, error: 'Insufficient available paper margin.' };
  }
  const order: LivePaperOrder = {
    id: account.nextId,
    symbol,
    exchange,
    side,
    ...(triggerKind === 'stop' ? { triggerKind: 'stop' as const } : {}),
    limitPrice,
    sizeUsd,
    leverage,
    stopLoss,
    takeProfit,
    setupTags: [...setupTags],
    ...(ocoGroupId ? { ocoGroupId } : {}),
    createdAt: now,
    note,
  };
  return {
    account: {
      ...account,
      nextId: account.nextId + 1,
      pendingOrders: [order, ...account.pendingOrders],
    },
    order,
  };
}

export function placePaperOcoPair(
  account: LivePaperAccount,
  params: {
    symbol: string;
    exchange: CcxtExchangeId;
    side: LivePaperSide;
    primaryLimitPrice: number;
    secondaryLimitPrice: number;
    sizeUsd: number;
    leverage?: number;
    stopLoss?: number;
    takeProfit?: number;
    note?: string;
    now?: number;
  }
): { account: LivePaperAccount; orders?: [LivePaperOrder, LivePaperOrder]; error?: string } {
  const { primaryLimitPrice, secondaryLimitPrice, now = Date.now(), ...rest } = params;
  if (!Number.isFinite(primaryLimitPrice) || primaryLimitPrice <= 0) {
    return { account, error: 'Enter a valid primary limit price.' };
  }
  if (!Number.isFinite(secondaryLimitPrice) || secondaryLimitPrice <= 0) {
    return { account, error: 'Enter a valid OCO secondary price.' };
  }
  if (Math.abs(primaryLimitPrice - secondaryLimitPrice) < 1e-9) {
    return { account, error: 'OCO prices must be distinct.' };
  }
  const ocoGroupId = `oco-${account.nextId}-${now}`;
  const first = placePaperLimitOrder(account, {
    ...rest,
    limitPrice: primaryLimitPrice,
    ocoGroupId,
    now,
  });
  if (first.error || !first.order) {
    return { account, error: first.error ?? 'Unable to place primary OCO leg.' };
  }
  const secondOrder: LivePaperOrder = {
    id: first.account.nextId,
    symbol: rest.symbol,
    exchange: rest.exchange,
    side: rest.side,
    limitPrice: secondaryLimitPrice,
    sizeUsd: rest.sizeUsd,
    leverage: normalizeLeverage(rest.leverage ?? 1),
    stopLoss: rest.stopLoss,
    takeProfit: rest.takeProfit,
    setupTags: [],
    ocoGroupId,
    createdAt: now,
    note: rest.note ?? '',
  };
  return {
    account: {
      ...first.account,
      nextId: first.account.nextId + 1,
      pendingOrders: [secondOrder, ...first.account.pendingOrders],
    },
    orders: [first.order, secondOrder],
  };
}

export interface PaperPriceTick {
  price: number;
  low?: number;
  high?: number;
  bid?: number;
  ask?: number;
  /** True when low/high are guaranteed to belong to bars revealed strictly after entry (e.g. replay step) */
  barRangeAfterEntry?: boolean;
  /** Bar start timestamp in ms; when >= pos.openedAt, bar low/high happened entirely after entry */
  barStartMs?: number;
}

function normalizePriceTick(input: number | PaperPriceTick | undefined): PaperPriceTick | null {
  if (typeof input === 'number') {
    return Number.isFinite(input) && input > 0 ? { price: input } : null;
  }
  if (input && Number.isFinite(input.price) && input.price > 0) {
    return input;
  }
  return null;
}

/**
 * Evaluate live prices against resting Limit orders, trailing stops, liquidation, and SL/TP.
 * Order of execution: Limit Fills -> Trailing Watermark Ratchet -> Liquidation / SL / Trail / TP.
 */
export function evaluatePaperTriggers(
  account: LivePaperAccount,
  livePrices: Record<string, number | PaperPriceTick>,
  now = Date.now()
): {
  account: LivePaperAccount;
  events: string[];
  changed: boolean;
  triggeredReasons: TriggerSoundReason[];
} {
  let working = account;
  let changed = false;
  const events: string[] = [];
  const triggeredReasons: TriggerSoundReason[] = [];

  // 1. Check pending limit orders (with automatic OCO sibling cancellation)
  if (working.pendingOrders.length > 0) {
    const remaining: LivePaperOrder[] = [];
    const filledOcoGroups = new Set<string>();
    for (const ord of working.pendingOrders) {
      if (ord.ocoGroupId && filledOcoGroups.has(ord.ocoGroupId)) {
        changed = true;
        events.push(`OCO cancelled: ${getDisplaySymbol(ord.symbol)} @ ${formatPaperPrice(ord.limitPrice, ord.symbol)}`);
        continue;
      }
      const key = `${ord.exchange}:${ord.symbol}`;
      const tick = normalizePriceTick(livePrices[key]);
      if (!tick) {
        remaining.push(ord);
        continue;
      }
      const canUseOrderBarRange = Boolean(
        tick.barRangeAfterEntry ||
          (typeof tick.barStartMs === 'number' && tick.barStartMs >= ord.createdAt)
      );
      const buyCheck =
        typeof tick.ask === 'number' && tick.ask > 0
          ? Math.min(tick.price, tick.ask)
          : tick.price;
      const sellCheck =
        typeof tick.bid === 'number' && tick.bid > 0
          ? Math.max(tick.price, tick.bid)
          : tick.price;
      const lowCheck =
        canUseOrderBarRange && typeof tick.low === 'number' && tick.low > 0
          ? Math.min(buyCheck, tick.low)
          : buyCheck;
      const highCheck =
        canUseOrderBarRange && typeof tick.high === 'number' && tick.high > 0
          ? Math.max(sellCheck, tick.high)
          : sellCheck;

      const isStop = ord.triggerKind === 'stop';
      const triggered = isStop
        ? (ord.side === 'long' && highCheck >= ord.limitPrice) ||
          (ord.side === 'short' && lowCheck <= ord.limitPrice)
        : (ord.side === 'long' && lowCheck <= ord.limitPrice) ||
          (ord.side === 'short' && highCheck >= ord.limitPrice);
      if (!triggered) {
        remaining.push(ord);
        continue;
      }

      changed = true;
      if (ord.ocoGroupId) {
        filledOcoGroups.add(ord.ocoGroupId);
      }
      const existing = working.positions.find(
        (p) => p.symbol === ord.symbol && p.exchange === ord.exchange
      );
      const fillPrice = ord.limitPrice;
      const ordLev = normalizeLeverage(ord.leverage);
      const ordMargin = ord.sizeUsd / ordLev;
      const entryFee = ord.sizeUsd * (Math.max(0, working.feePct) / 100);
      if (existing && existing.side === ord.side) {
        const addQty = ord.sizeUsd / fillPrice;
        const newQty = existing.qty + addQty;
        const newEntry = (existing.entryPrice * existing.qty + fillPrice * addQty) / newQty;
        const newSizeUsd = existing.sizeUsd + ord.sizeUsd;
        const newMargin = getPositionMarginUsed(existing) + ordMargin;
        const effLev = newMargin > 0 ? normalizeLeverage(newSizeUsd / newMargin) : ordLev;
        const nextSl = ord.stopLoss ?? existing.stopLoss;
        working = {
          ...working,
          positions: working.positions.map((p) =>
            p.id === existing.id
              ? {
                  ...p,
                  qty: newQty,
                  initialQty: (p.initialQty ?? p.qty) + addQty,
                  sizeUsd: newSizeUsd,
                  leverage: effLev,
                  marginUsed: newMargin,
                  liquidationPrice: calcLiquidationPrice(p.side, newEntry, effLev),
                  entryPrice: newEntry,
                  entryFee: existing.entryFee + entryFee,
                  stopLoss: nextSl,
                  takeProfit: ord.takeProfit ?? p.takeProfit,
                  initialRiskUsd: calcInitialRiskUsd(newEntry, newQty, nextSl),
                  setupTags: Array.from(new Set([...(p.setupTags ?? []), ...(ord.setupTags ?? [])])),
                }
              : p
          ),
        };
      } else {
        if (existing && existing.side !== ord.side) {
          const rev = closePaperPosition(working, existing.id, fillPrice, 'Reverse', now);
          working = rev.account;
        }
        const qty = ord.sizeUsd / fillPrice;
        const pos: LivePaperPosition = {
          id: ord.id,
          symbol: ord.symbol,
          exchange: ord.exchange,
          side: ord.side,
          qty,
          initialQty: qty,
          entryPrice: fillPrice,
          sizeUsd: ord.sizeUsd,
          leverage: ordLev,
          marginUsed: ordMargin,
          liquidationPrice: calcLiquidationPrice(ord.side, fillPrice, ordLev),
          stopLoss: ord.stopLoss,
          takeProfit: ord.takeProfit,
          initialRiskUsd: calcInitialRiskUsd(fillPrice, qty, ord.stopLoss),
          setupTags: ord.setupTags ? [...ord.setupTags] : [],
          entryFee,
          openedAt: now,
          note: ord.note,
        };
        working = {
          ...working,
          positions: [pos, ...working.positions],
        };
      }
      events.push(
        `Limit ${ord.side.toUpperCase()} filled: ${getDisplaySymbol(ord.symbol)} @ ${formatPaperPrice(fillPrice, ord.symbol)}${ord.ocoGroupId ? ' (OCO)' : ''}`
      );
    }
    // Remove any surviving siblings that appeared before their filled partner
    const finalRemaining =
      filledOcoGroups.size > 0
        ? remaining.filter((o) => {
            if (o.ocoGroupId && filledOcoGroups.has(o.ocoGroupId)) {
              events.push(
                `OCO cancelled: ${getDisplaySymbol(o.symbol)} @ ${formatPaperPrice(o.limitPrice, o.symbol)}`
              );
              return false;
            }
            return true;
          })
        : remaining;
    if (finalRemaining.length !== working.pendingOrders.length) {
      working = { ...working, pendingOrders: finalRemaining };
    }
  }

  // 2. Ratchet active trailing stops strictly in the favorable direction
  const trailedPositions: LivePaperPosition[] = [];
  for (const pos of working.positions) {
    if (!pos.trailingStop?.active) {
      trailedPositions.push(pos);
      continue;
    }
    const key = `${pos.exchange}:${pos.symbol}`;
    const tick = normalizePriceTick(livePrices[key]);
    if (!tick) {
      trailedPositions.push(pos);
      continue;
    }
    const canUseBarRange = Boolean(
      tick.barRangeAfterEntry ||
        (typeof tick.barStartMs === 'number' && tick.barStartMs >= pos.openedAt)
    );
    let nextWm = pos.trailingStop.watermark;
    if (pos.side === 'long') {
      const fav = canUseBarRange && tick.high && tick.high > 0 ? Math.max(tick.price, tick.high) : tick.price;
      if (fav > nextWm) nextWm = fav;
    } else {
      const fav = canUseBarRange && tick.low && tick.low > 0 ? Math.min(tick.price, tick.low) : tick.price;
      if (fav < nextWm) nextWm = fav;
    }
    const candidate = computeTrailingCandidate(pos.side, nextWm, pos.trailingStop);
    let nextSl = pos.stopLoss;
    if (candidate !== null) {
      if (pos.side === 'long') {
        if (typeof nextSl !== 'number' || nextSl <= 0 || candidate > nextSl) nextSl = candidate;
      } else {
        if (typeof nextSl !== 'number' || nextSl <= 0 || candidate < nextSl) nextSl = candidate;
      }
    }
    if (nextWm !== pos.trailingStop.watermark || nextSl !== pos.stopLoss) {
      changed = true;
      trailedPositions.push({
        ...pos,
        stopLoss: nextSl,
        trailingStop: {
          ...pos.trailingStop,
          watermark: nextWm,
        },
      });
    } else {
      trailedPositions.push(pos);
    }
  }
  if (changed) {
    working = { ...working, positions: trailedPositions };
  }

  // 3. Check SL / Trailing SL / Liquidation / TP on open positions
  for (const pos of [...working.positions]) {
    const key = `${pos.exchange}:${pos.symbol}`;
    const tick = normalizePriceTick(livePrices[key]);
    if (!tick) continue;

    const canUseBarRange = Boolean(
      tick.barRangeAfterEntry ||
        (typeof tick.barStartMs === 'number' && tick.barStartMs >= pos.openedAt)
    );
    const hasTrailing = Boolean(pos.trailingStop?.active);
    const liqPx =
      typeof pos.liquidationPrice === 'number' && pos.liquidationPrice > 0
        ? pos.liquidationPrice
        : undefined;

    let hitReason: TriggerSoundReason | null = null;
    let fillPrice = tick.price;
    if (pos.side === 'long') {
      const slMark =
        typeof tick.bid === 'number' && tick.bid > 0
          ? Math.min(tick.price, tick.bid)
          : tick.price;
      const slLow =
        canUseBarRange && typeof tick.low === 'number' && tick.low > 0
          ? Math.min(slMark, tick.low)
          : slMark;
      const tpHigh =
        canUseBarRange && typeof tick.high === 'number' && tick.high > 0
          ? Math.max(tick.price, tick.bid ?? 0, tick.high)
          : Math.max(tick.price, tick.bid ?? 0);

      const hitSl = typeof pos.stopLoss === 'number' && pos.stopLoss > 0 && slLow <= pos.stopLoss;
      const hitLiq = liqPx !== undefined && slLow <= liqPx;
      const hitTp = typeof pos.takeProfit === 'number' && pos.takeProfit > 0 && tpHigh >= pos.takeProfit;

      if (hitSl && (!hitLiq || (pos.stopLoss ?? 0) >= (liqPx ?? 0))) {
        hitReason = hasTrailing ? 'Trail' : 'SL';
        fillPrice = pos.stopLoss!;
      } else if (hitLiq) {
        hitReason = 'Liq';
        fillPrice = liqPx!;
      } else if (hitTp) {
        hitReason = 'TP';
        fillPrice = pos.takeProfit!;
      }
    } else {
      const slMark =
        typeof tick.ask === 'number' && tick.ask > 0
          ? Math.max(tick.price, tick.ask)
          : tick.price;
      const slHigh =
        canUseBarRange && typeof tick.high === 'number' && tick.high > 0
          ? Math.max(slMark, tick.high)
          : slMark;
      const tpLow =
        canUseBarRange && typeof tick.low === 'number' && tick.low > 0
          ? Math.min(tick.price, tick.ask && tick.ask > 0 ? tick.ask : tick.price, tick.low)
          : Math.min(tick.price, tick.ask && tick.ask > 0 ? tick.ask : tick.price);

      const hitSl = typeof pos.stopLoss === 'number' && pos.stopLoss > 0 && slHigh >= pos.stopLoss;
      const hitLiq = liqPx !== undefined && slHigh >= liqPx;
      const hitTp = typeof pos.takeProfit === 'number' && pos.takeProfit > 0 && tpLow <= pos.takeProfit;

      if (hitSl && (!hitLiq || (pos.stopLoss ?? Infinity) <= (liqPx ?? Infinity))) {
        hitReason = hasTrailing ? 'Trail' : 'SL';
        fillPrice = pos.stopLoss!;
      } else if (hitLiq) {
        hitReason = 'Liq';
        fillPrice = liqPx!;
      } else if (hitTp) {
        hitReason = 'TP';
        fillPrice = pos.takeProfit!;
      }
    }

    if (hitReason) {
      const res = closePaperPosition(working, pos.id, fillPrice, hitReason, now);
      if (res.closed) {
        working = res.account;
        changed = true;
        triggeredReasons.push(hitReason);
        const sign = res.closed.netPnl >= 0 ? '+' : '';
        events.push(
          `${hitReason} hit on ${pos.symbol} (${pos.side.toUpperCase()}) @ ${formatPaperPrice(
            fillPrice
          )} · ${sign}$${res.closed.netPnl.toFixed(2)}`
        );
      }
    }
  }

  return { account: working, events, changed, triggeredReasons };
}
