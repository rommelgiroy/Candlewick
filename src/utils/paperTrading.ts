import type {
  CcxtExchangeId,
  LivePaperAccount,
  LivePaperClosedTrade,
  LivePaperOrder,
  LivePaperPosition,
  LivePaperSide,
  LiveTickerSnapshot,
} from '../types/trading';

const LIVE_PAPER_STORAGE_KEY = 'pinebench.live_paper.v1';
const PAPER_SOUND_STORAGE_KEY = 'pinebench.paper_sound.v1';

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

export function playPaperTriggerSound(reason: 'SL' | 'TP'): void {
  try {
    const ctx = getPaperAudioCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    if (reason === 'TP') {
      // Bright ascending harmonic chime (C5 -> E5 -> G5)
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
    } else {
      // Distinct descending two-tone stop-loss alert (G4 -> D4)
      const notes = [392.0, 293.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.12;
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
      positions: Array.isArray(parsed.positions) ? parsed.positions : [],
      pendingOrders: Array.isArray(parsed.pendingOrders) ? parsed.pendingOrders : [],
      closedTrades: Array.isArray(parsed.closedTrades) ? parsed.closedTrades : [],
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

export function formatPaperPrice(val: number): string {
  if (!Number.isFinite(val)) return '—';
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
    // Closing a long sells at bid; closing a short buys back at ask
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
  const posMargin = account.positions.reduce((s, p) => s + p.sizeUsd, 0);
  const ordMargin = account.pendingOrders.reduce((s, o) => s + o.sizeUsd, 0);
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
  return { total, wins: wins.length, losses: losses.length, winRate, profitFactor, totalFees };
}

export function closePaperPosition(
  account: LivePaperAccount,
  positionId: number,
  exitPrice: number,
  reason: LivePaperClosedTrade['reason'],
  now = Date.now()
): { account: LivePaperAccount; closed: LivePaperClosedTrade | null } {
  const pos = account.positions.find((p) => p.id === positionId);
  if (!pos || !Number.isFinite(exitPrice) || exitPrice <= 0) {
    return { account, closed: null };
  }
  const feeRate = Math.max(0, account.feePct) / 100;
  const exitFee = exitPrice * pos.qty * feeRate;
  const gross =
    pos.side === 'long'
      ? (exitPrice - pos.entryPrice) * pos.qty
      : (pos.entryPrice - exitPrice) * pos.qty;
  const totalComm = pos.entryFee + exitFee;
  const netPnl = gross - totalComm;
  const returnPct = pos.sizeUsd > 0 ? (netPnl / pos.sizeUsd) * 100 : 0;

  const closed: LivePaperClosedTrade = {
    id: pos.id,
    symbol: pos.symbol,
    exchange: pos.exchange,
    side: pos.side,
    qty: pos.qty,
    entryPrice: pos.entryPrice,
    exitPrice,
    sizeUsd: pos.sizeUsd,
    commission: totalComm,
    netPnl,
    returnPct,
    reason,
    openedAt: pos.openedAt,
    closedAt: now,
    note: pos.note,
  };

  // Entry fee was already left in cashBalance via unrealizedPnL subtraction, so adjust cash by netPnl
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

export function openPaperMarketOrder(
  account: LivePaperAccount,
  params: {
    symbol: string;
    exchange: CcxtExchangeId;
    side: LivePaperSide;
    fillPrice: number;
    sizeUsd: number;
    stopLoss?: number;
    takeProfit?: number;
    note?: string;
    now?: number;
  }
): { account: LivePaperAccount; opened?: LivePaperPosition; closed?: LivePaperClosedTrade; error?: string } {
  const { symbol, exchange, side, fillPrice, sizeUsd, stopLoss, takeProfit, note = '', now = Date.now() } = params;
  if (!Number.isFinite(fillPrice) || fillPrice <= 0) {
    return { account, error: 'Waiting for a valid market price.' };
  }

  let working = account;
  let closedOnReverse: LivePaperClosedTrade | undefined;

  // If an opposite position exists on the same symbol, reverse by closing it first
  const existing = working.positions.find((p) => p.symbol === symbol && p.exchange === exchange);
  if (existing) {
    if (existing.side === side) {
      // Scale into existing position (weighted average entry)
      const avail = calcAvailableBalance(working);
      const clampedSize = Math.min(sizeUsd, avail);
      if (clampedSize < 1) {
        return { account, error: 'Insufficient available paper balance.' };
      }
      const addQty = clampedSize / fillPrice;
      const addFee = clampedSize * (Math.max(0, working.feePct) / 100);
      const newQty = existing.qty + addQty;
      const newEntry = (existing.entryPrice * existing.qty + fillPrice * addQty) / newQty;
      const updated: LivePaperPosition = {
        ...existing,
        qty: newQty,
        sizeUsd: existing.sizeUsd + clampedSize,
        entryPrice: newEntry,
        entryFee: existing.entryFee + addFee,
        stopLoss: stopLoss ?? existing.stopLoss,
        takeProfit: takeProfit ?? existing.takeProfit,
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
  const effectiveSize = Math.min(sizeUsd, avail);
  if (effectiveSize < 1) {
    return {
      account: working,
      closed: closedOnReverse,
      error: 'Insufficient available paper balance.',
    };
  }

  const qty = effectiveSize / fillPrice;
  const entryFee = effectiveSize * (Math.max(0, working.feePct) / 100);
  const opened: LivePaperPosition = {
    id: working.nextId,
    symbol,
    exchange,
    side,
    qty,
    entryPrice: fillPrice,
    sizeUsd: effectiveSize,
    stopLoss,
    takeProfit,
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
    limitPrice: number;
    sizeUsd: number;
    stopLoss?: number;
    takeProfit?: number;
    note?: string;
    now?: number;
  }
): { account: LivePaperAccount; order?: LivePaperOrder; error?: string } {
  const { symbol, exchange, side, limitPrice, sizeUsd, stopLoss, takeProfit, note = '', now = Date.now() } = params;
  if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
    return { account, error: 'Enter a valid limit price.' };
  }
  const avail = calcAvailableBalance(account);
  if (sizeUsd < 1) {
    return { account, error: 'Order size must be at least $1.' };
  }
  if (sizeUsd > avail) {
    return { account, error: 'Insufficient available paper balance.' };
  }
  const order: LivePaperOrder = {
    id: account.nextId,
    symbol,
    exchange,
    side,
    limitPrice,
    sizeUsd,
    stopLoss,
    takeProfit,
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
 * Evaluate live prices against resting Limit orders and open positions' SL/TP.
 * Returns updated account plus human-readable fill/close event messages.
 */
export function evaluatePaperTriggers(
  account: LivePaperAccount,
  livePrices: Record<string, number | PaperPriceTick>, // key = `${exchange}:${symbol}`
  now = Date.now()
): { account: LivePaperAccount; events: string[]; changed: boolean; triggeredReasons: Array<'SL' | 'TP'> } {
  let working = account;
  let changed = false;
  const events: string[] = [];
  const triggeredReasons: Array<'SL' | 'TP'> = [];

  // 1. Check pending limit orders
  if (working.pendingOrders.length > 0) {
    const remaining: LivePaperOrder[] = [];
    for (const ord of working.pendingOrders) {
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

      const triggered =
        (ord.side === 'long' && lowCheck <= ord.limitPrice) ||
        (ord.side === 'short' && highCheck >= ord.limitPrice);
      if (!triggered) {
        remaining.push(ord);
        continue;
      }

      changed = true;
      const existing = working.positions.find(
        (p) => p.symbol === ord.symbol && p.exchange === ord.exchange
      );
      const fillPrice = ord.limitPrice;
      const entryFee = ord.sizeUsd * (Math.max(0, working.feePct) / 100);
      if (existing && existing.side === ord.side) {
        const addQty = ord.sizeUsd / fillPrice;
        const newQty = existing.qty + addQty;
        const newEntry = (existing.entryPrice * existing.qty + fillPrice * addQty) / newQty;
        working = {
          ...working,
          positions: working.positions.map((p) =>
            p.id === existing.id
              ? {
                  ...p,
                  qty: newQty,
                  sizeUsd: existing.sizeUsd + ord.sizeUsd,
                  entryPrice: newEntry,
                  entryFee: existing.entryFee + entryFee,
                  stopLoss: ord.stopLoss ?? p.stopLoss,
                  takeProfit: ord.takeProfit ?? p.takeProfit,
                }
              : p
          ),
        };
      } else {
        if (existing && existing.side !== ord.side) {
          const rev = closePaperPosition(working, existing.id, fillPrice, 'Reverse', now);
          working = rev.account;
        }
        const pos: LivePaperPosition = {
          id: ord.id,
          symbol: ord.symbol,
          exchange: ord.exchange,
          side: ord.side,
          qty: ord.sizeUsd / fillPrice,
          entryPrice: fillPrice,
          sizeUsd: ord.sizeUsd,
          stopLoss: ord.stopLoss,
          takeProfit: ord.takeProfit,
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
        `Limit ${ord.side.toUpperCase()} filled: ${ord.symbol} @ ${formatPaperPrice(fillPrice)}`
      );
    }
    if (remaining.length !== working.pendingOrders.length) {
      working = { ...working, pendingOrders: remaining };
    }
  }

  // 2. Check SL/TP on open positions
  for (const pos of [...working.positions]) {
    const key = `${pos.exchange}:${pos.symbol}`;
    const tick = normalizePriceTick(livePrices[key]);
    if (!tick) continue;

    const canUseBarRange = Boolean(
      tick.barRangeAfterEntry ||
        (typeof tick.barStartMs === 'number' && tick.barStartMs >= pos.openedAt)
    );

    let hitReason: 'SL' | 'TP' | null = null;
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

      if (typeof pos.stopLoss === 'number' && pos.stopLoss > 0 && slLow <= pos.stopLoss) {
        hitReason = 'SL';
        fillPrice = pos.stopLoss;
      } else if (
        typeof pos.takeProfit === 'number' &&
        pos.takeProfit > 0 &&
        tpHigh >= pos.takeProfit
      ) {
        hitReason = 'TP';
        fillPrice = pos.takeProfit;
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

      if (typeof pos.stopLoss === 'number' && pos.stopLoss > 0 && slHigh >= pos.stopLoss) {
        hitReason = 'SL';
        fillPrice = pos.stopLoss;
      } else if (
        typeof pos.takeProfit === 'number' &&
        pos.takeProfit > 0 &&
        tpLow <= pos.takeProfit
      ) {
        hitReason = 'TP';
        fillPrice = pos.takeProfit;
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
