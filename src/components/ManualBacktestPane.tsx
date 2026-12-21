import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  fetchCcxtTicker,
  fetchMarketDataset,
  formatBarDate,
  isCryptoPair,
  timeframeToSeconds,
} from '../data/marketData';
import { runPineBacktest } from '../engine/pineEngine';
import type {
  CcxtExchangeId,
  ChartDrawing,
  DateRange,
  LiveTickerSnapshot,
  ManualBacktestState,
  ManualTrade,
  MarketDataset,
  PineInputOverrides,
  Timeframe,
  TradeRecord,
} from '../types/trading';
import {
  downloadTextFile,
  formatCurrency,
  formatPct,
  formatSignedCurrency,
} from '../utils/storage';
import {
  loadPaperSoundEnabled,
  playPaperTriggerSound,
  unlockPaperAudio,
} from '../utils/paperTrading';
import { PriceChart } from './PriceChart';

interface ManualBacktestPaneProps {
  pairs: string[];
  exchange: CcxtExchangeId;
  timeframe: Timeframe;
  defaultRange: DateRange;
  startDate: string;
  endDate: string;
  strategyCode: string;
  strategyTitle: string;
  inputOverrides: PineInputOverrides;
  isDark: boolean;
  manualState: ManualBacktestState;
  onChangeManualState: (next: ManualBacktestState) => void;
}

function formatPrice(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const a = Math.abs(val);
  if (a >= 1000) return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 1) return val.toFixed(2);
  if (a >= 0.01) return val.toFixed(4);
  return val.toFixed(6);
}

export const ManualBacktestPane: React.FC<ManualBacktestPaneProps> = ({
  pairs,
  exchange,
  timeframe,
  defaultRange,
  startDate,
  endDate,
  strategyCode,
  strategyTitle,
  inputOverrides,
  isDark,
  manualState,
  onChangeManualState,
}) => {
  const activeSymbol = manualState.symbol || pairs[0] || 'BTC/USDT';
  const [dataset, setDataset] = useState<MarketDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 5>(1);
  const [localDrawings, setLocalDrawings] = useState<ChartDrawing[]>([]);
  const [journalOpen, setJournalOpen] = useState(true);
  const [dataMode, setDataMode] = useState<'replay' | 'live'>('replay');
  const [liveTicker, setLiveTicker] = useState<LiveTickerSnapshot | null>(null);
  const [liveTick, setLiveTick] = useState<{
    price: number;
    direction: 'up' | 'down' | 'flat';
    seq: number;
  } | null>(null);
  const lastLivePxRef = useRef<number | null>(null);
  const liveSeqRef = useRef(0);

  const stateRef = useRef(manualState);
  stateRef.current = manualState;

  const commitManualState = useCallback(
    (next: ManualBacktestState) => {
      stateRef.current = next;
      onChangeManualState(next);
    },
    [onChangeManualState]
  );

  // Fetch OHLCV bars whenever symbol, exchange, timeframe, or startDate changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPlaying(false);
    setErrorMsg(null);
    const sinceMs = startDate ? Date.parse(`${startDate}T00:00:00Z`) : undefined;
    const validSince =
      typeof sinceMs === 'number' && Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs : undefined;

    fetchMarketDataset(
      activeSymbol,
      timeframe,
      defaultRange,
      exchange,
      isCryptoPair(activeSymbol) ? validSince : undefined
    )
      .then((ds) => {
        if (cancelled) return;
        setDataset(ds);
        const usable =
          startDate || endDate
            ? ds.bars.filter((b) => {
                const d = b.date.slice(0, 10);
                if (startDate && d < startDate) return false;
                if (endDate && d > endDate) return false;
                return true;
              })
            : ds.bars;
        const len = (usable.length >= 5 ? usable : ds.bars).length;
        const cur = stateRef.current;
        if (cur.barIndex < 20 || cur.barIndex > len) {
          onChangeManualState({
            ...cur,
            symbol: ds.symbol,
            barIndex: Math.min(Math.max(25, Math.floor(len * 0.2)), len),
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load candles.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSymbol, exchange, timeframe, defaultRange, startDate, endDate]);

  const fullBars = useMemo(() => {
    if (!dataset) return [];
    if (!startDate && !endDate) return dataset.bars;
    const sliced = dataset.bars.filter((b) => {
      const d = b.date.slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
    return sliced.length >= 5 ? sliced : dataset.bars;
  }, [dataset, startDate, endDate]);

  const isLiveMode = dataMode === 'live';
  const minBarIdx = Math.min(20, Math.max(1, fullBars.length));
  const clampedIdx = isLiveMode
    ? Math.max(1, fullBars.length)
    : Math.min(Math.max(minBarIdx, manualState.barIndex || minBarIdx), Math.max(minBarIdx, fullBars.length));
  const visibleBars = useMemo(
    () => (isLiveMode ? fullBars : fullBars.slice(0, clampedIdx)),
    [fullBars, clampedIdx, isLiveMode]
  );
  const currentBar = visibleBars[visibleBars.length - 1];

  // Optional Pine strategy signals overlay so user can test manually alongside their script
  const pineOverlay = useMemo(() => {
    if (!manualState.showStrategySignals || visibleBars.length < 5) return null;
    return runPineBacktest(strategyCode, visibleBars, timeframe, inputOverrides);
  }, [manualState.showStrategySignals, strategyCode, visibleBars, timeframe, inputOverrides]);

  const symbolTrades = useMemo(
    () => manualState.trades.filter((t) => t.symbol === activeSymbol),
    [manualState.trades, activeSymbol]
  );

  const openTrade = useMemo(() => symbolTrades.find((t) => t.isOpen) ?? null, [symbolTrades]);

  const realizedPnl = useMemo(
    () => symbolTrades.filter((t) => !t.isOpen).reduce((acc, t) => acc + t.netPnl, 0),
    [symbolTrades]
  );

  const unrealizedPnl = useMemo(() => {
    if (!openTrade || !currentBar) return 0;
    const diff =
      openTrade.direction === 'long'
        ? currentBar.close - openTrade.entryPrice
        : openTrade.entryPrice - currentBar.close;
    return diff * openTrade.qty - openTrade.commission;
  }, [openTrade, currentBar]);

  const currentEquity = manualState.initialCapital + realizedPnl + unrealizedPnl;

  const stats = useMemo(() => {
    const closed = symbolTrades.filter((t) => !t.isOpen);
    const wins = closed.filter((t) => t.netPnl > 0);
    const losses = closed.filter((t) => t.netPnl < 0);
    const grossWin = wins.reduce((s, t) => s + t.netPnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
    const pf = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
    const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : 0;
    let peak = manualState.initialCapital;
    let maxDdPct = 0;
    let running = manualState.initialCapital;
    for (const t of closed) {
      running += t.netPnl;
      if (running > peak) peak = running;
      const dd = peak > 0 ? ((peak - running) / peak) * 100 : 0;
      if (dd > maxDdPct) maxDdPct = dd;
    }
    const totalNet = realizedPnl + unrealizedPnl;
    const totalPct = manualState.initialCapital > 0 ? (totalNet / manualState.initialCapital) * 100 : 0;
    return { closedCount: closed.length, wins: wins.length, winRate, pf, maxDdPct, totalNet, totalPct };
  }, [symbolTrades, manualState.initialCapital, realizedPnl, unrealizedPnl]);

  // Convert closed/open ManualTrades into TradeRecord[] for crisp chart markers
  const chartTradeMarkers: TradeRecord[] = useMemo(
    () =>
      symbolTrades.map((t) => ({
        id: t.id,
        entryId: t.direction === 'long' ? 'MAN-L' : 'MAN-S',
        exitId: t.reason,
        direction: t.direction,
        entryBar: Math.min(t.entryBar, Math.max(0, visibleBars.length - 1)),
        entryTime: 0,
        entryDate: t.entryDate,
        entryPrice: t.entryPrice,
        exitBar: Math.min(t.exitBar, Math.max(0, visibleBars.length - 1)),
        exitTime: 0,
        exitDate: t.exitDate,
        exitPrice: t.exitPrice,
        qty: t.qty,
        entryValue: t.sizeUsd,
        commission: t.commission,
        grossPnl: t.netPnl + t.commission,
        netPnl: t.netPnl,
        returnPct: t.returnPct,
        cumPnl: 0,
        cumReturnPct: 0,
        barsHeld: Math.max(0, t.exitBar - t.entryBar),
        mfePct: 0,
        maePct: 0,
        entryComment: t.note,
        exitComment: t.reason,
        isOpen: t.isOpen,
      })),
    [symbolTrades, visibleBars.length]
  );

  // Close a trade helper
  const closeTradeRecord = useCallback(
    (
      st: ManualBacktestState,
      target: ManualTrade,
      exitBarIdx: number,
      exitDate: string,
      exitPrice: number,
      reason: ManualTrade['reason']
    ): ManualTrade => {
      const feeRate = Math.max(0, st.feePct) / 100;
      const exitFee = exitPrice * target.qty * feeRate;
      const gross =
        target.direction === 'long'
          ? (exitPrice - target.entryPrice) * target.qty
          : (target.entryPrice - exitPrice) * target.qty;
      const totalComm = target.commission + exitFee;
      const net = gross - totalComm;
      const retPct = target.sizeUsd > 0 ? (net / target.sizeUsd) * 100 : 0;
      return {
        ...target,
        exitBar: exitBarIdx,
        exitDate,
        exitPrice,
        commission: totalComm,
        netPnl: net,
        returnPct: retPct,
        reason,
        isOpen: false,
      };
    },
    []
  );

  // Evaluate open trade against a range of bars [fromIdx..toIdx] (0-based into fullBars)
  const evaluateManualTradeOnBars = useCallback(
    (cur: ManualBacktestState, fromIdx: number, toIdx: number): ManualTrade[] => {
      const active = cur.trades.find((t) => t.isOpen && t.symbol === activeSymbol);
      if (!active || fullBars.length === 0) return cur.trades;
      const start = Math.max(0, fromIdx);
      const end = Math.min(fullBars.length - 1, toIdx);
      for (let i = start; i <= end; i++) {
        const bar = fullBars[i];
        if (!bar) continue;
        let exitPrice: number | null = null;
        let reason: ManualTrade['reason'] | null = null;
        if (active.direction === 'long') {
          if (active.stopLoss && bar.low <= active.stopLoss) {
            exitPrice = active.stopLoss;
            reason = 'SL';
          } else if (active.takeProfit && bar.high >= active.takeProfit) {
            exitPrice = active.takeProfit;
            reason = 'TP';
          }
        } else {
          if (active.stopLoss && bar.high >= active.stopLoss) {
            exitPrice = active.stopLoss;
            reason = 'SL';
          } else if (active.takeProfit && bar.low <= active.takeProfit) {
            exitPrice = active.takeProfit;
            reason = 'TP';
          }
        }
        if (exitPrice !== null && reason !== null) {
          if (loadPaperSoundEnabled() && (reason === 'SL' || reason === 'TP')) {
            playPaperTriggerSound(reason);
          }
          return cur.trades.map((t) =>
            t.id === active.id
              ? closeTradeRecord(cur, active, i, bar.date, exitPrice!, reason!)
              : t
          );
        }
      }
      return cur.trades;
    },
    [fullBars, activeSymbol, closeTradeRecord]
  );

  // Step forward 1 bar and auto-check SL/TP hits on the newly revealed bar
  const stepForward = useCallback(() => {
    const cur = stateRef.current;
    if (fullBars.length === 0) return;
    if (cur.barIndex >= fullBars.length) {
      setPlaying(false);
      return;
    }
    const nextIdx = Math.min(fullBars.length, cur.barIndex + 1);
    const updatedTrades = evaluateManualTradeOnBars(cur, nextIdx - 1, nextIdx - 1);

    commitManualState({
      ...cur,
      barIndex: nextIdx,
      trades: updatedTrades,
    });
  }, [fullBars.length, evaluateManualTradeOnBars, commitManualState]);

  const stepBack = useCallback(() => {
    setPlaying(false);
    const cur = stateRef.current;
    const prevIdx = Math.max(minBarIdx, cur.barIndex - 1);
    commitManualState({ ...cur, barIndex: prevIdx });
  }, [minBarIdx, commitManualState]);

  const handleOpenPosition = useCallback(
    (direction: 'long' | 'short') => {
      unlockPaperAudio();
      if (!currentBar) return;
      const cur = stateRef.current;
      let nextTrades = [...cur.trades];
      const existing = nextTrades.find((t) => t.isOpen && t.symbol === activeSymbol);

      if (existing) {
        if (existing.direction === direction) return;
        nextTrades = nextTrades.map((t) =>
          t.id === existing.id
            ? closeTradeRecord(cur, existing, clampedIdx - 1, currentBar.date, currentBar.close, 'Reverse')
            : t
        );
      }

      const eqAfter =
        cur.initialCapital +
        nextTrades
          .filter((t) => t.symbol === activeSymbol && !t.isOpen)
          .reduce((s, t) => s + t.netPnl, 0);
      const sizeUsd = Math.max(10, eqAfter * (Math.max(1, Math.min(100, cur.sizePct)) / 100));
      const qty = sizeUsd / currentBar.close;
      const fee = sizeUsd * (Math.max(0, cur.feePct) / 100);
      const sl =
        cur.stopLossPct > 0
          ? direction === 'long'
            ? currentBar.close * (1 - cur.stopLossPct / 100)
            : currentBar.close * (1 + cur.stopLossPct / 100)
          : undefined;
      const tp =
        cur.takeProfitPct > 0
          ? direction === 'long'
            ? currentBar.close * (1 + cur.takeProfitPct / 100)
            : currentBar.close * (1 - cur.takeProfitPct / 100)
          : undefined;

      const nextId = nextTrades.reduce((max, t) => Math.max(max, t.id), 0) + 1;
      const opened: ManualTrade = {
        id: nextId,
        symbol: activeSymbol,
        direction,
        entryBar: clampedIdx - 1,
        entryDate: currentBar.date,
        entryPrice: currentBar.close,
        exitBar: clampedIdx - 1,
        exitDate: currentBar.date,
        exitPrice: currentBar.close,
        sizeUsd,
        qty,
        stopLoss: sl,
        takeProfit: tp,
        commission: fee,
        netPnl: -fee,
        returnPct: 0,
        reason: 'Manual',
        note: '',
        isOpen: true,
      };
      commitManualState({ ...cur, trades: [...nextTrades, opened] });
    },
    [currentBar, activeSymbol, clampedIdx, closeTradeRecord, commitManualState]
  );

  const handleClosePosition = useCallback(() => {
    if (!currentBar) return;
    const cur = stateRef.current;
    const existing = cur.trades.find((t) => t.isOpen && t.symbol === activeSymbol);
    if (!existing) return;
    const updated = cur.trades.map((t) =>
      t.id === existing.id
        ? closeTradeRecord(cur, existing, clampedIdx - 1, currentBar.date, currentBar.close, 'Manual')
        : t
    );
    commitManualState({ ...cur, trades: updated });
  }, [currentBar, activeSymbol, clampedIdx, closeTradeRecord, commitManualState]);

  // Playback timer (only in replay mode)
  useEffect(() => {
    if (!playing || isLiveMode) return;
    const ms = speed === 1 ? 650 : speed === 2 ? 300 : 120;
    const id = window.setInterval(stepForward, ms);
    return () => window.clearInterval(id);
  }, [playing, speed, stepForward, isLiveMode]);

  // Live CCXT ticker polling (updates forming candle + checks SL/TP hits in real time)
  useEffect(() => {
    if (!isLiveMode || !isCryptoPair(activeSymbol) || dataset?.source !== 'ccxt') {
      return;
    }
    let cancelled = false;
    const tfSec = timeframeToSeconds(timeframe);

    const poll = async () => {
      const snap = await fetchCcxtTicker(exchange, activeSymbol);
      if (cancelled || !snap) return;

      const prevPx = lastLivePxRef.current;
      const direction: 'up' | 'down' | 'flat' =
        prevPx === null || snap.last === prevPx
          ? 'flat'
          : snap.last > prevPx
            ? 'up'
            : 'down';
      lastLivePxRef.current = snap.last;
      liveSeqRef.current += 1;
      setLiveTicker(snap);
      setLiveTick({ price: snap.last, direction, seq: liveSeqRef.current });

      const tickSec = Math.floor(snap.timestamp / 1000);
      const bucketSec = Math.floor(tickSec / tfSec) * tfSec;

      setDataset((prev) => {
        if (!prev || prev.source !== 'ccxt' || prev.bars.length === 0) return prev;
        const bars = prev.bars;
        const last = bars[bars.length - 1];
        if (bucketSec > last.time) {
          const nextBar = {
            time: bucketSec,
            date: formatBarDate(bucketSec, prev.interval),
            open: last.close,
            high: Math.max(last.close, snap.last),
            low: Math.min(last.close, snap.last),
            close: snap.last,
            volume: 0,
          };
          const nextBars = bars.length >= 1000 ? [...bars.slice(1), nextBar] : [...bars, nextBar];
          return { ...prev, bars: nextBars };
        }
        const updatedLast = {
          ...last,
          close: snap.last,
          high: Math.max(last.high, snap.last),
          low: Math.min(last.low, snap.last),
        };
        if (
          updatedLast.close === last.close &&
          updatedLast.high === last.high &&
          updatedLast.low === last.low
        ) {
          return prev;
        }
        return { ...prev, bars: [...bars.slice(0, -1), updatedLast] };
      });

      // Check SL / TP against live tick (last + bid/ask)
      const cur = stateRef.current;
      const active = cur.trades.find((t) => t.isOpen && t.symbol === activeSymbol);
      if (active) {
        let hitPrice: number | null = null;
        let reason: ManualTrade['reason'] | null = null;
        if (active.direction === 'long') {
          const slMark =
            typeof snap.bid === 'number' && snap.bid > 0
              ? Math.min(snap.last, snap.bid)
              : snap.last;
          const tpMark = Math.max(snap.last, snap.bid ?? 0);
          if (active.stopLoss && slMark <= active.stopLoss) {
            hitPrice = active.stopLoss;
            reason = 'SL';
          } else if (active.takeProfit && tpMark >= active.takeProfit) {
            hitPrice = active.takeProfit;
            reason = 'TP';
          }
        } else {
          const slMark =
            typeof snap.ask === 'number' && snap.ask > 0
              ? Math.max(snap.last, snap.ask)
              : snap.last;
          const tpMark =
            typeof snap.ask === 'number' && snap.ask > 0
              ? Math.min(snap.last, snap.ask)
              : snap.last;
          if (active.stopLoss && slMark >= active.stopLoss) {
            hitPrice = active.stopLoss;
            reason = 'SL';
          } else if (active.takeProfit && tpMark <= active.takeProfit) {
            hitPrice = active.takeProfit;
            reason = 'TP';
          }
        }
        if (hitPrice !== null && reason !== null) {
          if (loadPaperSoundEnabled() && (reason === 'SL' || reason === 'TP')) {
            playPaperTriggerSound(reason);
          }
          const updated = cur.trades.map((t) =>
            t.id === active.id
              ? closeTradeRecord(
                  cur,
                  active,
                  Math.max(0, fullBars.length - 1),
                  formatBarDate(Math.floor(snap.timestamp / 1000), timeframe),
                  hitPrice!,
                  reason!
                )
              : t
          );
          commitManualState({ ...cur, trades: updated });
        }
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isLiveMode, activeSymbol, exchange, timeframe, dataset?.source, fullBars.length, closeTradeRecord, commitManualState]);

  // In live mode, also check post-entry bars (catches wicks between polls and non-CCXT / reference feeds)
  useEffect(() => {
    if (!isLiveMode || fullBars.length === 0) return;
    const cur = stateRef.current;
    const active = cur.trades.find((t) => t.isOpen && t.symbol === activeSymbol);
    if (!active) return;
    const postStart = fullBars.findIndex((b) => b.date > active.entryDate);
    if (postStart !== -1) {
      const updated = evaluateManualTradeOnBars(cur, postStart, fullBars.length - 1);
      if (updated !== cur.trades) {
        commitManualState({ ...cur, trades: updated });
        return;
      }
    }
    if (dataset?.source !== 'ccxt') {
      const lastBar = fullBars[fullBars.length - 1];
      if (!lastBar) return;
      let hitPrice: number | null = null;
      let reason: ManualTrade['reason'] | null = null;
      if (active.direction === 'long') {
        if (active.stopLoss && lastBar.close <= active.stopLoss) {
          hitPrice = active.stopLoss;
          reason = 'SL';
        } else if (active.takeProfit && lastBar.close >= active.takeProfit) {
          hitPrice = active.takeProfit;
          reason = 'TP';
        }
      } else {
        if (active.stopLoss && lastBar.close >= active.stopLoss) {
          hitPrice = active.stopLoss;
          reason = 'SL';
        } else if (active.takeProfit && lastBar.close <= active.takeProfit) {
          hitPrice = active.takeProfit;
          reason = 'TP';
        }
      }
      if (hitPrice !== null && reason !== null) {
        if (loadPaperSoundEnabled() && (reason === 'SL' || reason === 'TP')) {
          playPaperTriggerSound(reason);
        }
        commitManualState({
          ...cur,
          trades: cur.trades.map((t) =>
            t.id === active.id
              ? closeTradeRecord(cur, active, fullBars.length - 1, lastBar.date, hitPrice!, reason!)
              : t
          ),
        });
      }
    }
  }, [isLiveMode, fullBars, activeSymbol, dataset?.source, evaluateManualTradeOnBars, closeTradeRecord, commitManualState]);

  // Keyboard shortcuts: B = Long, S = Short, C = Close, Space = Play/Pause, Arrows = Step
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        handleOpenPosition('long');
      } else if (k === 's') {
        e.preventDefault();
        handleOpenPosition('short');
      } else if (k === 'c') {
        e.preventDefault();
        handleClosePosition();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleOpenPosition, handleClosePosition, stepForward, stepBack]);

  const handleJumpDate = (dateStr: string) => {
    if (!dateStr || fullBars.length === 0) return;
    setPlaying(false);
    const cur = stateRef.current;
    const i = fullBars.findIndex((b) => b.date.slice(0, 10) >= dateStr);
    const target = i === -1 ? fullBars.length : Math.max(minBarIdx, i + 1);
    const updatedTrades =
      target > cur.barIndex ? evaluateManualTradeOnBars(cur, cur.barIndex, target - 1) : cur.trades;
    commitManualState({ ...cur, barIndex: target, trades: updatedTrades });
  };

  const handleResetSession = () => {
    setPlaying(false);
    onChangeManualState({
      ...manualState,
      barIndex: Math.min(Math.max(25, Math.floor(fullBars.length * 0.2)), Math.max(1, fullBars.length)),
      trades: manualState.trades.filter((t) => t.symbol !== activeSymbol),
    });
  };

  const handleExportManualCsv = () => {
    if (symbolTrades.length === 0) return;
    const header = [
      'ID',
      'Symbol',
      'Direction',
      'Entry Date',
      'Entry Price',
      'Exit Date',
      'Exit Price',
      'Size ($)',
      'Reason',
      'Net PnL ($)',
      'Return (%)',
      'Note',
    ].join(',');
    const lines = symbolTrades.map((t) =>
      [
        t.id,
        t.symbol,
        t.direction,
        `"${t.entryDate}"`,
        t.entryPrice.toFixed(4),
        `"${t.exitDate}"`,
        t.exitPrice.toFixed(4),
        t.sizeUsd.toFixed(2),
        t.reason,
        t.netPnl.toFixed(2),
        t.returnPct.toFixed(2),
        `"${t.note.replace(/"/g, '""')}"`,
      ].join(',')
    );
    downloadTextFile(
      `manual_backtest_${activeSymbol.replace('/', '_')}_${timeframe}.csv`,
      [header, ...lines].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const firstDate = fullBars[0]?.date.slice(0, 10) ?? '';
  const lastDate = fullBars[fullBars.length - 1]?.date.slice(0, 10) ?? '';
  const balance = manualState.initialCapital + realizedPnl;
  const estOrderUsd = Math.max(
    10,
    Math.max(0, balance) * (Math.max(1, Math.min(100, manualState.sizePct)) / 100)
  );
  const estLongSl =
    currentBar && manualState.stopLossPct > 0
      ? currentBar.close * (1 - manualState.stopLossPct / 100)
      : null;
  const estLongTp =
    currentBar && manualState.takeProfitPct > 0
      ? currentBar.close * (1 + manualState.takeProfitPct / 100)
      : null;
  const openPnlPct =
    openTrade && openTrade.sizeUsd > 0 ? (unrealizedPnl / openTrade.sizeUsd) * 100 : 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#131722] overflow-hidden">
      {/* Main Split: Chart + Replay (left) | Paper Trading Order Ticket (right) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Chart + Replay Playback Strip */}
        <div className="flex-1 min-w-0 min-h-[260px] flex flex-col overflow-hidden">
          {/* Chart Container */}
          <div className="flex-1 min-h-[200px] flex flex-col relative overflow-hidden">
            {loading && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/75 dark:bg-[#131722]/75 gap-2 text-xs font-medium">
                <Loader2 className="w-4 h-4 animate-spin text-[#2962ff]" />
                <span>Loading {activeSymbol} ({timeframe})...</span>
              </div>
            )}
            {errorMsg && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-white dark:bg-[#131722] text-xs text-[#f23645]">
                {errorMsg}
              </div>
            )}

            <PriceChart
              symbol={activeSymbol}
              bars={visibleBars}
              plots={pineOverlay?.plots ?? []}
              hlines={pineOverlay?.hlines ?? []}
              plotShapes={pineOverlay?.plotShapes ?? []}
              bgColors={pineOverlay?.bgColors ?? []}
              trades={chartTradeMarkers}
              isDark={isDark}
              drawings={localDrawings}
              onAddDrawing={(d) => setLocalDrawings((prev) => [...prev, d])}
              onUpdateDrawing={(u) =>
                setLocalDrawings((prev) => prev.map((x) => (x.id === u.id ? u : x)))
              }
              onDeleteDrawing={(id) =>
                setLocalDrawings((prev) => prev.filter((x) => x.id !== id))
              }
              isReplayActive={!isLiveMode}
              isLiveTicking={isLiveMode && dataset?.source === 'ccxt'}
              liveTick={isLiveMode ? liveTick : null}
              timeframe={timeframe}
              strategyTitle={
                manualState.showStrategySignals ? strategyTitle : `Paper · ${activeSymbol}`
              }
              strategyOnChart={true}
              strategyVisible={true}
              positionOverlay={
                openTrade
                  ? {
                      id: openTrade.id,
                      side: openTrade.direction,
                      entryPrice: openTrade.entryPrice,
                      qty: openTrade.qty,
                      sizeUsd: openTrade.sizeUsd,
                      stopLoss: openTrade.stopLoss,
                      takeProfit: openTrade.takeProfit,
                    }
                  : null
              }
              onUpdatePositionSlTp={(posId, stopLoss, takeProfit) => {
                const cur = stateRef.current;
                let nextTrades = cur.trades.map((t) =>
                  t.id === posId ? { ...t, stopLoss, takeProfit } : t
                );
                const edited = nextTrades.find((t) => t.id === posId && t.isOpen);
                const px = isLiveMode ? (liveTicker?.last ?? currentBar?.close ?? 0) : (currentBar?.close ?? 0);
                if (edited && px > 0 && currentBar) {
                  let hitPrice: number | null = null;
                  let reason: ManualTrade['reason'] | null = null;
                  if (edited.direction === 'long') {
                    const slMark =
                      isLiveMode && liveTicker?.bid && liveTicker.bid > 0
                        ? Math.min(px, liveTicker.bid)
                        : px;
                    if (edited.stopLoss && slMark <= edited.stopLoss) {
                      hitPrice = edited.stopLoss;
                      reason = 'SL';
                    } else if (edited.takeProfit && px >= edited.takeProfit) {
                      hitPrice = edited.takeProfit;
                      reason = 'TP';
                    }
                  } else {
                    const slMark =
                      isLiveMode && liveTicker?.ask && liveTicker.ask > 0
                        ? Math.max(px, liveTicker.ask)
                        : px;
                    if (edited.stopLoss && slMark >= edited.stopLoss) {
                      hitPrice = edited.stopLoss;
                      reason = 'SL';
                    } else if (edited.takeProfit && px <= edited.takeProfit) {
                      hitPrice = edited.takeProfit;
                      reason = 'TP';
                    }
                  }
                  if (hitPrice !== null && reason !== null) {
                    if (loadPaperSoundEnabled() && (reason === 'SL' || reason === 'TP')) {
                      playPaperTriggerSound(reason);
                    }
                    const barIdx = isLiveMode ? Math.max(0, fullBars.length - 1) : clampedIdx - 1;
                    nextTrades = nextTrades.map((t) =>
                      t.id === edited.id
                        ? closeTradeRecord(cur, edited, barIdx, currentBar.date, hitPrice!, reason!)
                        : t
                    );
                  }
                }
                commitManualState({
                  ...cur,
                  trades: nextTrades,
                });
              }}
              onClosePosition={() => handleClosePosition()}
            />
          </div>

          {/* Replay Playback Bar OR Live Feed Bar under chart */}
          <div className="px-3 py-1.5 border-t border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f8f9fd] dark:bg-[#1e222d] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 rounded bg-[#e0e3eb]/70 dark:bg-[#131722] text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setDataMode('replay');
                    setLiveTicker(null);
                  }}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    !isLiveMode
                      ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                      : 'text-[#787b86]'
                  }`}
                >
                  Replay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setDataMode('live');
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer ${
                    isLiveMode
                      ? 'bg-white dark:bg-[#2a2e39] text-[#089981]'
                      : 'text-[#787b86]'
                  }`}
                >
                  <Radio className="w-2.5 h-2.5" />
                  Live
                </button>
              </div>

              {isLiveMode ? (
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[#787b86]">
                  <span>
                    Last{' '}
                    <strong className="text-[#131722] dark:text-white">
                      {formatPrice(liveTicker?.last ?? currentBar?.close ?? 0)}
                    </strong>
                  </span>
                  {liveTicker?.bid && (
                    <span>Bid {formatPrice(liveTicker.bid)}</span>
                  )}
                  {liveTicker?.ask && (
                    <span>Ask {formatPrice(liveTicker.ask)}</span>
                  )}
                  {typeof liveTicker?.changePct === 'number' && (
                    <span className={liveTicker.changePct >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
                      {liveTicker.changePct >= 0 ? '+' : ''}
                      {liveTicker.changePct.toFixed(2)}%
                    </span>
                  )}
                  <span className="text-[10px]">
                    {dataset?.source === 'ccxt' ? `${exchange.toUpperCase()} real-time` : 'Reference series'}
                  </span>
                </div>
              ) : (
                <>
                  <label className="inline-flex items-center gap-1 text-[11px] text-[#787b86]">
                    <Calendar className="w-3.5 h-3.5" />
                    <input
                      type="date"
                      value={currentBar?.date.slice(0, 10) || firstDate}
                      min={firstDate || undefined}
                      max={lastDate || undefined}
                      onChange={(e) => handleJumpDate(e.target.value)}
                      aria-label="Paper trading replay date"
                      className="px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded cursor-pointer"
                    />
                  </label>

                  <input
                    type="range"
                    min={minBarIdx}
                    max={Math.max(minBarIdx, fullBars.length)}
                    value={clampedIdx}
                    onChange={(e) => {
                      setPlaying(false);
                      const cur = stateRef.current;
                      const target = Number(e.target.value);
                      const updatedTrades =
                        target > cur.barIndex
                          ? evaluateManualTradeOnBars(cur, cur.barIndex, target - 1)
                          : cur.trades;
                      commitManualState({ ...cur, barIndex: target, trades: updatedTrades });
                    }}
                    aria-label="Paper trading replay scrubber"
                    className="w-28 sm:w-44 h-1 accent-[#2962ff] cursor-pointer"
                  />

                  <span className="font-mono text-[10px] text-[#787b86] tabular-nums">
                    Bar {clampedIdx}/{fullBars.length}
                  </span>
                </>
              )}
            </div>

            {!isLiveMode ? (
              <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={stepBack}
                title="Previous bar (←)"
                className="p-1 rounded text-[#787b86] hover:bg-[#e0e3eb] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                title="Play / Pause (Space)"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded cursor-pointer"
              >
                {playing ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3 fill-current" />
                )}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={stepForward}
                title="Next bar (→)"
                className="p-1 rounded text-[#787b86] hover:bg-[#e0e3eb] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-white cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-0.5 bg-[#e0e3eb]/70 dark:bg-[#131722] p-0.5 rounded">
                {([1, 2, 5] as Array<1 | 2 | 5>).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeed(spd)}
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded cursor-pointer ${
                      speed === spd
                        ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white font-semibold'
                        : 'text-[#787b86]'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <span className="hidden xl:inline text-[10px] text-[#787b86] font-mono ml-1">
                B Long · S Short · C Close · Space Play · ←/→ Step
              </span>

              <button
                type="button"
                onClick={handleResetSession}
                title="Clear paper trades for this pair and reset replay"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded text-[#787b86] hover:text-[#f23645] hover:bg-[#f23645]/10 cursor-pointer ml-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
            ) : (
              <button
                type="button"
                onClick={handleResetSession}
                title="Clear paper trades for this pair"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded text-[#787b86] hover:text-[#f23645] hover:bg-[#f23645]/10 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear Trades</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Paper Trading Order Ticket */}
        <aside className="w-full lg:w-[272px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f8f9fd] dark:bg-[#1e222d] flex flex-col overflow-y-auto">
          {/* Header: Pair Selector + Live Bar Price */}
          <div className="px-3 py-2.5 border-b border-[#e0e3eb] dark:border-[#2a2e39]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#2962ff] dark:text-[#5b8cff]">
                Paper Trading
              </span>
              <span className="text-[10px] font-mono text-[#787b86]">
                {currentBar ? currentBar.date.slice(0, 16).replace('T', ' ') : '—'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <select
                value={activeSymbol}
                onChange={(e) => {
                  setPlaying(false);
                  onChangeManualState({ ...manualState, symbol: e.target.value, barIndex: 25 });
                }}
                aria-label="Paper trading pair"
                className="px-2 py-1 text-xs font-mono font-bold bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded focus:outline-none focus:border-[#2962ff] cursor-pointer"
              >
                {Array.from(new Set([activeSymbol, ...pairs])).map((sym) => (
                  <option key={sym} value={sym}>
                    {sym}
                  </option>
                ))}
              </select>
              <span className="text-sm font-mono font-bold text-[#131722] dark:text-white tabular-nums">
                {currentBar ? formatPrice(currentBar.close) : '—'}
              </span>
            </div>
          </div>

          {/* Buy / Sell Action Buttons */}
          <div className="p-3 border-b border-[#e0e3eb] dark:border-[#2a2e39] space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleOpenPosition('long')}
                disabled={!currentBar}
                className="flex flex-col items-center justify-center py-2 px-2 rounded bg-[#089981] hover:bg-[#077d69] disabled:opacity-40 text-white transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1 text-xs font-bold">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Buy / Long
                </span>
                <span className="text-[10px] font-mono opacity-90 mt-0.5 tabular-nums">
                  {currentBar ? formatPrice(currentBar.close) : '—'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenPosition('short')}
                disabled={!currentBar}
                className="flex flex-col items-center justify-center py-2 px-2 rounded bg-[#f23645] hover:bg-[#d32f3f] disabled:opacity-40 text-white transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1 text-xs font-bold">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  Sell / Short
                </span>
                <span className="text-[10px] font-mono opacity-90 mt-0.5 tabular-nums">
                  {currentBar ? formatPrice(currentBar.close) : '—'}
                </span>
              </button>
            </div>

            {/* Open Position Card */}
            {openTrade ? (
              <div className="p-2.5 rounded border border-[#2962ff]/35 bg-[#2962ff]/5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-bold uppercase ${
                      openTrade.direction === 'long' ? 'text-[#089981]' : 'text-[#f23645]'
                    }`}
                  >
                    Open {openTrade.direction}
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      unrealizedPnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                    }`}
                  >
                    {formatSignedCurrency(unrealizedPnl)} ({formatPct(openPnlPct, 2, true)})
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[10px] text-[#787b86]">
                  <div>
                    Entry:{' '}
                    <span className="text-[#131722] dark:text-[#d1d4dc]">
                      {formatPrice(openTrade.entryPrice)}
                    </span>
                  </div>
                  <div className="text-right">
                    Size:{' '}
                    <span className="text-[#131722] dark:text-[#d1d4dc]">
                      {formatCurrency(openTrade.sizeUsd)}
                    </span>
                  </div>
                  <div>
                    SL:{' '}
                    <span className="text-[#f23645]">
                      {openTrade.stopLoss ? formatPrice(openTrade.stopLoss) : 'Off'}
                    </span>
                  </div>
                  <div className="text-right">
                    TP:{' '}
                    <span className="text-[#089981]">
                      {openTrade.takeProfit ? formatPrice(openTrade.takeProfit) : 'Off'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClosePosition}
                  className="w-full mt-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] text-[#131722] dark:text-white hover:border-[#f23645] hover:text-[#f23645] transition-colors cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  <span>Close Position (C)</span>
                </button>
              </div>
            ) : (
              <div className="px-2 py-1.5 rounded bg-white/60 dark:bg-[#131722]/60 border border-[#e0e3eb]/70 dark:border-[#2a2e39]/70 text-[10px] text-[#787b86] flex items-center justify-between font-mono">
                <span>No open position</span>
                <span>Est: {formatCurrency(estOrderUsd)}</span>
              </div>
            )}
          </div>

          {/* Order Settings */}
          <div className="p-3 border-b border-[#e0e3eb] dark:border-[#2a2e39] space-y-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#787b86]">Position Size</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={manualState.sizePct}
                  onChange={(e) =>
                    onChangeManualState({
                      ...manualState,
                      sizePct: Math.max(1, Math.min(100, Number(e.target.value) || 25)),
                    })
                  }
                  className="w-12 px-1.5 py-0.5 text-right text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-white"
                />
                <span className="text-[#787b86] font-mono">%</span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[10, 25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => onChangeManualState({ ...manualState, sizePct: pct })}
                  className={`py-0.5 text-[10px] font-mono rounded border cursor-pointer transition-colors ${
                    manualState.sizePct === pct
                      ? 'border-[#2962ff] bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff] font-semibold'
                      : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] text-[#787b86] hover:text-[#131722] dark:hover:text-white'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#787b86]">Stop Loss (%)</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={manualState.stopLossPct}
                  onChange={(e) =>
                    onChangeManualState({
                      ...manualState,
                      stopLossPct: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-white"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#787b86]">Take Profit (%)</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={manualState.takeProfitPct}
                  onChange={(e) =>
                    onChangeManualState({
                      ...manualState,
                      takeProfitPct: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-white"
                />
              </label>
            </div>

            {!openTrade && (estLongSl !== null || estLongTp !== null) && (
              <div className="flex items-center justify-between text-[10px] font-mono text-[#787b86]">
                <span>Long SL: {estLongSl ? formatPrice(estLongSl) : 'Off'}</span>
                <span>TP: {estLongTp ? formatPrice(estLongTp) : 'Off'}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#787b86]">Start Bal ($)</span>
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={manualState.initialCapital}
                  onChange={(e) =>
                    onChangeManualState({
                      ...manualState,
                      initialCapital: Math.max(100, Number(e.target.value) || 10000),
                    })
                  }
                  className="px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-white"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-[#787b86]">Fee (%)</span>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={manualState.feePct}
                  onChange={(e) =>
                    onChangeManualState({
                      ...manualState,
                      feePct: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-white"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() =>
                onChangeManualState({
                  ...manualState,
                  showStrategySignals: !manualState.showStrategySignals,
                })
              }
              className={`w-full inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                manualState.showStrategySignals
                  ? 'border-[#2962ff]/50 bg-[#2962ff]/10 text-[#2962ff] dark:text-[#5b8cff]'
                  : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] text-[#787b86] hover:text-[#131722] dark:hover:text-white'
              }`}
              title="Toggle your Pine Script strategy signals on the chart while paper trading"
            >
              {manualState.showStrategySignals ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>
                {manualState.showStrategySignals ? 'Pine Signals: On' : 'Pine Signals: Off'}
              </span>
            </button>
          </div>

          {/* Paper Account Summary */}
          <div className="p-3 space-y-1.5 text-[11px] font-mono tabular-nums">
            <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-[#787b86] mb-1">
              Paper Account
            </div>
            <div className="flex justify-between">
              <span className="text-[#787b86] font-sans">Equity</span>
              <span className="font-bold text-[#131722] dark:text-white">
                {formatCurrency(currentEquity)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#787b86] font-sans">Balance</span>
              <span className="text-[#131722] dark:text-[#d1d4dc]">
                {formatCurrency(balance)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#787b86] font-sans">Total P&L</span>
              <span
                className={
                  stats.totalNet >= 0
                    ? 'text-[#089981] font-semibold'
                    : 'text-[#f23645] font-semibold'
                }
              >
                {formatSignedCurrency(stats.totalNet)} ({formatPct(stats.totalPct, 2, true)})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#787b86] font-sans">Win Rate</span>
              <span className="text-[#131722] dark:text-[#d1d4dc]">
                {stats.winRate.toFixed(0)}% ({stats.wins}/{stats.closedCount})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#787b86] font-sans">Profit Factor</span>
              <span className="text-[#131722] dark:text-[#d1d4dc]">
                {Number.isFinite(stats.pf) ? stats.pf.toFixed(2) : '∞'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#787b86] font-sans">Max Drawdown</span>
              <span className="text-[#f23645]">{formatPct(-stats.maxDdPct, 2)}</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Editable Paper Trade Journal */}
      <div
        className={`${
          journalOpen ? 'h-[148px]' : 'h-auto'
        } border-t border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#131722] flex flex-col shrink-0 overflow-hidden`}
      >
        <div className="px-3 py-1 border-b border-[#e0e3eb]/70 dark:border-[#2a2e39]/70 flex items-center justify-between text-[11px] bg-[#f8f9fd]/70 dark:bg-[#1e222d]/60 shrink-0">
          <button
            type="button"
            onClick={() => setJournalOpen((v) => !v)}
            aria-expanded={journalOpen}
            className="inline-flex items-center gap-1.5 font-semibold text-[#131722] dark:text-[#d1d4dc] hover:text-[#2962ff] dark:hover:text-[#5b8cff] transition-colors cursor-pointer"
          >
            {journalOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#787b86]" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-[#787b86]" />
            )}
            <span>Paper Trade Journal ({symbolTrades.length})</span>
            <span className="text-[10px] font-normal text-[#787b86]">
              {journalOpen ? 'Hide' : 'Show'}
            </span>
          </button>
          {symbolTrades.length > 0 && (
            <button
              type="button"
              onClick={handleExportManualCsv}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-[#e0e3eb] dark:border-[#2a2e39] hover:border-[#2962ff] cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export CSV</span>
            </button>
          )}
        </div>

        {journalOpen && (
        <div className="flex-1 overflow-auto">
          {symbolTrades.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#787b86] px-4 text-center">
              Step forward or press Play, then place Buy / Long or Sell / Short orders from the Paper Trading panel.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead className="sticky top-0 bg-white dark:bg-[#131722] border-b border-[#e0e3eb]/70 dark:border-[#2a2e39] text-[#787b86]">
                <tr>
                  <th className="py-1 px-2.5">#</th>
                  <th className="py-1 px-2">Side</th>
                  <th className="py-1 px-2">Entry</th>
                  <th className="py-1 px-2">Exit</th>
                  <th className="py-1 px-2 text-right">PnL</th>
                  <th className="py-1 px-2">Reason</th>
                  <th className="py-1 px-2">Note</th>
                  <th className="py-1 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e0e3eb]/50 dark:divide-[#2a2e39]/50">
                {[...symbolTrades].reverse().map((t) => {
                  const livePnl =
                    t.isOpen && currentBar
                      ? (t.direction === 'long'
                          ? currentBar.close - t.entryPrice
                          : t.entryPrice - currentBar.close) *
                          t.qty -
                        t.commission
                      : t.netPnl;
                  return (
                    <tr key={t.id} className="hover:bg-[#f0f3fa]/60 dark:hover:bg-[#1e222d]/60">
                      <td className="py-1 px-2.5 text-[#787b86]">{t.id}</td>
                      <td
                        className={`py-1 px-2 font-semibold uppercase ${
                          t.direction === 'long' ? 'text-[#089981]' : 'text-[#f23645]'
                        }`}
                      >
                        {t.direction}
                      </td>
                      <td className="py-1 px-2 whitespace-nowrap">
                        {formatPrice(t.entryPrice)}{' '}
                        <span className="text-[#787b86]">{t.entryDate.slice(5, 16)}</span>
                      </td>
                      <td className="py-1 px-2 whitespace-nowrap">
                        {t.isOpen ? (
                          <span className="text-[#2962ff]">OPEN</span>
                        ) : (
                          <>
                            {formatPrice(t.exitPrice)}{' '}
                            <span className="text-[#787b86]">{t.exitDate.slice(5, 16)}</span>
                          </>
                        )}
                      </td>
                      <td
                        className={`py-1 px-2 text-right font-semibold ${
                          livePnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                        }`}
                      >
                        {formatSignedCurrency(livePnl)}
                      </td>
                      <td className="py-1 px-2 text-[#787b86]">
                        {t.isOpen ? 'Active' : t.reason}
                      </td>
                      <td className="py-1 px-2">
                        <input
                          type="text"
                          value={t.note}
                          onChange={(e) => {
                            const val = e.target.value;
                            const cur = stateRef.current;
                            commitManualState({
                              ...cur,
                              trades: cur.trades.map((x) =>
                                x.id === t.id ? { ...x, note: val } : x
                              ),
                            });
                          }}
                          placeholder="Add trade note..."
                          className="w-full min-w-[110px] px-1.5 py-0.5 text-[10px] font-sans bg-transparent border border-transparent hover:border-[#e0e3eb] dark:hover:border-[#2a2e39] focus:border-[#2962ff] rounded focus:outline-none text-[#131722] dark:text-[#d1d4dc]"
                        />
                      </td>
                      <td className="py-1 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const cur = stateRef.current;
                            commitManualState({
                              ...cur,
                              trades: cur.trades.filter((x) => x.id !== t.id),
                            });
                          }}
                          title="Delete trade record"
                          className="p-0.5 text-[#787b86] hover:text-[#f23645] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
