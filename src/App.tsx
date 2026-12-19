import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Sun,
  Moon,
  Columns2,
  Maximize2,
  Code2,
  PanelBottom,
  Check,
  AlertCircle,
  SlidersHorizontal,
  Rewind,
  ChevronLeft,
  ChevronRight,
  X,
  List,
  ChevronDown,
  ChevronUp,
  Radio,
  RotateCcw,
  Calendar,
  BarChart2,
  Wallet,
  Trash2,
  Eye,
  EyeOff,
  Plus,
  Search,
  Settings,
} from 'lucide-react';
import {
  CCXT_EXCHANGES,
  CRYPTO_WATCHLIST_SYMBOLS,
  fetchCcxtTicker,
  fetchCcxtWatchlistTickers,
  fetchMarketDataset,
  formatBarDate,
  generateReferenceDataset,
  isCryptoPair,
  TICKER_PRESETS,
  TIMEFRAME_OPTIONS,
  timeframeToSeconds,
} from './data/marketData';
import {
  NEW_INDICATOR_OSCILLATOR_TEMPLATE,
  NEW_INDICATOR_OVERLAY_TEMPLATE,
  NEW_STRATEGY_TEMPLATE,
} from './data/strategies';
import { runPineBacktest } from './engine/pineEngine';
import type {
  BacktestResult,
  CcxtExchangeId,
  ChartDrawing,
  ChartSettings,
  DateRange,
  DrawingTool,
  LiveTickerSnapshot,
  MarketDataset,
  PineInputOverrides,
  QuickIndicatorInstance,
  QuickIndicatorParamValue,
  QuickIndicatorType,
  SavedStrategy,
  Timeframe,
  LivePaperAccount,
  LivePaperOrderType,
  LivePaperSide,
} from './types/trading';
import {
  downloadTextFile,
  loadActiveStrategyId,
  loadSavedStrategies,
  loadTheme,
  saveActiveStrategyId,
  saveStrategies,
  saveTheme,
} from './utils/storage';
import {
  computeQuickIndicators,
  createIndicatorInstance,
  formatIndicatorLabel,
  getIndicatorColor,
  getIndicatorMeta,
  INDICATOR_CATALOG,
  loadQuickIndicators,
  saveQuickIndicators,
} from './utils/quickIndicators';
import { PriceChart, type QuickIndicatorChip } from './components/PriceChart';
import { IndicatorSettingsModal } from './components/IndicatorSettingsModal';
import {
  ChartSettingsModal,
  DEFAULT_CHART_SETTINGS,
  loadChartSettings,
  saveChartSettings,
} from './components/ChartSettingsModal';
import { PineEditor } from './components/PineEditor';
import { StrategyTester } from './components/StrategyTester';
import { WatchlistRail } from './components/WatchlistRail';
import { DrawingRail } from './components/DrawingRail';
import { PairWorkspace } from './components/PairWorkspace';
import { LivePaperTicket } from './components/LivePaperTicket';
import { LivePaperDock } from './components/LivePaperDock';
import {
  closePaperPosition,
  createDefaultPaperAccount,
  evaluatePaperTriggers,
  getExitPrice,
  getFillPrice,
  loadLivePaperAccount,
  openPaperMarketOrder,
  placePaperLimitOrder,
  saveLivePaperAccount,
} from './utils/paperTrading';

type StudioLayout = 'dock' | 'split' | 'chart' | 'editor';
type DockTab = 'tester' | 'editor' | 'paper';

interface ToastMessage {
  kind: 'success' | 'error' | 'info';
  text: string;
}

const DRAWINGS_STORAGE_KEY = 'pinebench.drawings.v1';

function loadDrawingsMap(): Record<string, ChartDrawing[]> {
  try {
    const raw = window.localStorage.getItem(DRAWINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ChartDrawing[]>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [layout, setLayout] = useState<StudioLayout>('dock');
  const [dockTab, setDockTab] = useState<DockTab>('tester');
  const [dockHeight, setDockHeight] = useState<number>(300);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [showWatchlist, setShowWatchlist] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  // Saved strategies (localStorage)
  const [strategies, setStrategies] = useState<SavedStrategy[]>(() => loadSavedStrategies());
  const [activeId, setActiveId] = useState<string>(() => {
    const saved = loadSavedStrategies();
    const id = loadActiveStrategyId();
    return saved.some((s) => s.id === id) ? id : saved[0].id;
  });

  const activeStrategy = useMemo(
    () => strategies.find((s) => s.id === activeId) ?? strategies[0],
    [strategies, activeId]
  );

  // Editor state
  const [code, setCode] = useState<string>(() => activeStrategy.code);
  const [appliedCode, setAppliedCode] = useState<string>(() => activeStrategy.code);
  const [inputOverrides, setInputOverrides] = useState<PineInputOverrides>({});
  const [jumpToLine, setJumpToLine] = useState<{ line: number; seq: number } | null>(null);
  const [focusedTradeId, setFocusedTradeId] = useState<number | null>(null);

  // Market dataset state (boot synchronously with deterministic BTC/USDT, then upgrade to live CCXT)
  const [exchange, setExchange] = useState<CcxtExchangeId>('binance');
  const [symbolInput, setSymbolInput] = useState('BTC/USDT');
  const [interval, setIntervalState] = useState<Timeframe>('15m');
  const [range, setRange] = useState<DateRange>('1y');
  const [dataset, setDataset] = useState<MarketDataset>(() =>
    generateReferenceDataset('BTC/USDT', '15m', '1y', 'binance')
  );
  const [loadingData, setLoadingData] = useState(false);

  // Live candle ticking & watchlist quotes state
  const [liveTickEnabled, setLiveTickEnabled] = useState(true);
  const [liveTick, setLiveTick] = useState<{
    price: number;
    direction: 'up' | 'down' | 'flat';
    seq: number;
  } | null>(null);
  const [liveTickers, setLiveTickers] = useState<Record<string, LiveTickerSnapshot>>({});
  const [activeTicker, setActiveTicker] = useState<LiveTickerSnapshot | null>(null);
  const [extraPaperPrices, setExtraPaperPrices] = useState<Record<string, number>>({});
  const lastPriceRef = useRef<number | null>(null);
  const tickSeqRef = useRef(0);

  // Live Paper Trading state (persisted in localStorage)
  const [showPaperTicket, setShowPaperTicket] = useState<boolean>(false);
  const [paperAccount, setPaperAccount] = useState<LivePaperAccount>(() => loadLivePaperAccount());
  const paperAccountRef = useRef(paperAccount);
  paperAccountRef.current = paperAccount;

  // Timeframe dropdown state
  const [showTimeframeMenu, setShowTimeframeMenu] = useState(false);
  const timeframeMenuRef = useRef<HTMLDivElement>(null);

  // Drawing tools state (per-symbol persisted + undo/redo stack)
  const [activeTool, setActiveTool] = useState<DrawingTool>('crosshair');
  const [drawingsMap, setDrawingsMap] = useState<Record<string, ChartDrawing[]>>(() =>
    loadDrawingsMap()
  );
  const [magnetMode, setMagnetMode] = useState(false);
  const [stayInDrawingMode, setStayInDrawingMode] = useState(false);
  const [hideDrawings, setHideDrawings] = useState(false);
  const undoStackRef = useRef<Record<string, ChartDrawing[][]>>({});
  const redoStackRef = useRef<Record<string, ChartDrawing[][]>>({});
  const [historyTick, setHistoryTick] = useState(0);

  // Configurable indicator instances (never mutates user Pine script)
  const [quickIndicators, setQuickIndicators] = useState<QuickIndicatorInstance[]>(() =>
    loadQuickIndicators()
  );
  const [editingIndicatorId, setEditingIndicatorId] = useState<string | null>(null);
  const [showIndicatorsMenu, setShowIndicatorsMenu] = useState(false);
  const [indicatorSearch, setIndicatorSearch] = useState('');
  const [confirmDeleteScriptId, setConfirmDeleteScriptId] = useState<string | null>(null);
  const indicatorsMenuRef = useRef<HTMLDivElement>(null);

  // Studio & chart appearance settings
  const [chartSettings, setChartSettings] = useState<ChartSettings>(() => loadChartSettings());
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  useEffect(() => {
    saveChartSettings(chartSettings);
  }, [chartSettings]);

  useEffect(() => {
    saveQuickIndicators(quickIndicators);
  }, [quickIndicators]);

  // Strategy visibility / removal state on chart
  const [strategyOnChart, setStrategyOnChart] = useState(true);
  const [strategyVisible, setStrategyVisible] = useState(true);

  // Multi-pair Backtest Workspace state
  const [showWorkspace, setShowWorkspace] = useState(false);

  // Backtest adjustable date window state (empty = full loaded history)
  const [backtestStartDate, setBacktestStartDate] = useState<string>('');
  const [backtestEndDate, setBacktestEndDate] = useState<string>('');
  const [usingCustomSince, setUsingCustomSince] = useState<boolean>(false);

  // Bar Replay mode state
  const [replayActive, setReplayActive] = useState(false);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replayStartIndex, setReplayStartIndex] = useState<number>(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5 | 10>(1);

  // Save modal & toast state
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const mainRef = useRef<HTMLElement>(null);
  const dockResizeRef = useRef<{ active: boolean; startY: number; startHeight: number }>({
    active: false,
    startY: 0,
    startHeight: 300,
  });

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveTheme(theme);
  }, [theme]);

  // Persist strategies & drawings
  useEffect(() => {
    saveStrategies(strategies);
  }, [strategies]);

  useEffect(() => {
    saveActiveStrategyId(activeId);
  }, [activeId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(drawingsMap));
    } catch {
      // ignore storage quota errors
    }
  }, [drawingsMap]);

  useEffect(() => {
    saveLivePaperAccount(paperAccount);
  }, [paperAccount]);

  // Close Indicators & Timeframe dropdowns on outside click
  useEffect(() => {
    if (!showIndicatorsMenu && !showTimeframeMenu) return;
    const onDown = (e: MouseEvent) => {
      if (
        showIndicatorsMenu &&
        indicatorsMenuRef.current &&
        !indicatorsMenuRef.current.contains(e.target as Node)
      ) {
        setShowIndicatorsMenu(false);
      }
      if (
        showTimeframeMenu &&
        timeframeMenuRef.current &&
        !timeframeMenuRef.current.contains(e.target as Node)
      ) {
        setShowTimeframeMenu(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [showIndicatorsMenu, showTimeframeMenu]);

  // Keyboard Escape resets drawing tool; Cmd/Ctrl+Z & Cmd/Ctrl+Shift+Z undo/redo drawings
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'Escape' && activeTool !== 'crosshair') {
        setActiveTool('crosshair');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const stack = undoStackRef.current[dataset.symbol];
        if (stack && stack.length > 0) {
          e.preventDefault();
          const prevList = stack.pop()!;
          const current = drawingsMap[dataset.symbol] ?? [];
          redoStackRef.current[dataset.symbol] = [...(redoStackRef.current[dataset.symbol] ?? []), current];
          setDrawingsMap((m) => ({ ...m, [dataset.symbol]: prevList }));
          setHistoryTick((t) => t + 1);
        }
      } else if (
        (e.metaKey || e.ctrlKey) &&
        ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')
      ) {
        const stack = redoStackRef.current[dataset.symbol];
        if (stack && stack.length > 0) {
          e.preventDefault();
          const nextList = stack.pop()!;
          const current = drawingsMap[dataset.symbol] ?? [];
          undoStackRef.current[dataset.symbol] = [...(undoStackRef.current[dataset.symbol] ?? []), current];
          setDrawingsMap((m) => ({ ...m, [dataset.symbol]: nextList }));
          setHistoryTick((t) => t + 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, dataset.symbol, drawingsMap]);

  // Bar Replay playback timer (clamped to current selected range inside visibleBars effect below)
  const replayMaxLenRef = useRef(0);
  useEffect(() => {
    if (!replayActive || !replayPlaying) return;
    const ms = replaySpeed === 1 ? 650 : replaySpeed === 2 ? 320 : replaySpeed === 5 ? 140 : 65;
    const timer = window.setInterval(() => {
      setReplayIndex((idx) => {
        const maxLen = replayMaxLenRef.current;
        if (idx >= maxLen) {
          setReplayPlaying(false);
          return maxLen;
        }
        return idx + 1;
      });
    }, ms);
    return () => window.clearInterval(timer);
  }, [replayActive, replayPlaying, replaySpeed]);

  const showToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  // Load historical market data via CCXT (crypto pairs) or Yahoo (equities) with fallback
  const loadSymbol = useCallback(
    async (
      sym: string,
      tf: Timeframe,
      rng: DateRange,
      exId: CcxtExchangeId = exchange
    ) => {
      const clean = sym.trim().toUpperCase();
      if (!clean) return;
      setLoadingData(true);
      setFocusedTradeId(null);
      setReplayPlaying(false);
      setReplayActive(false);
      setBacktestStartDate('');
      setBacktestEndDate('');
      setUsingCustomSince(false);
      lastPriceRef.current = null;
      setLiveTick(null);
      setActiveTicker(null);
      try {
        const next = await fetchMarketDataset(clean, tf, rng, exId);
        setDataset(next);
        setSymbolInput(next.symbol);
        if (next.bars.length > 0) {
          lastPriceRef.current = next.bars[next.bars.length - 1].close;
        }
      } finally {
        setLoadingData(false);
      }
    },
    [exchange]
  );

  // Load live CCXT BTC/USDT candles on boot
  useEffect(() => {
    let cancelled = false;
    fetchMarketDataset('BTC/USDT', '15m', '1y', 'binance').then((data) => {
      if (!cancelled && data.source === 'ccxt') {
        setDataset(data);
        if (data.bars.length > 0) {
          lastPriceRef.current = data.bars[data.bars.length - 1].close;
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isCustomEndActive = Boolean(
    backtestEndDate &&
      dataset.bars.length > 0 &&
      backtestEndDate < dataset.bars[dataset.bars.length - 1].date.slice(0, 10)
  );
  const isHistoricalWindow = usingCustomSince || isCustomEndActive;

  // Real-time forming candle ticking via CCXT ticker polling (with automatic candle rollover)
  useEffect(() => {
    if (
      !liveTickEnabled ||
      replayActive ||
      isHistoricalWindow ||
      dataset.source !== 'ccxt' ||
      !isCryptoPair(dataset.symbol)
    ) {
      return;
    }
    let cancelled = false;
    const tfSec = timeframeToSeconds(dataset.interval);

    const pollTick = async () => {
      const snap = await fetchCcxtTicker(exchange, dataset.symbol);
      if (cancelled || !snap) return;

      const prevPrice = lastPriceRef.current;
      const direction: 'up' | 'down' | 'flat' =
        prevPrice === null || snap.last === prevPrice
          ? 'flat'
          : snap.last > prevPrice
            ? 'up'
            : 'down';
      lastPriceRef.current = snap.last;
      tickSeqRef.current += 1;
      setActiveTicker(snap);
      setLiveTick({ price: snap.last, direction, seq: tickSeqRef.current });

      // Check resting limit orders & SL/TP triggers against live price tick
      const liveMap: Record<string, number> = { [`${exchange}:${snap.symbol}`]: snap.last };
      const triggerCheck = evaluatePaperTriggers(paperAccountRef.current, liveMap);
      if (triggerCheck.changed) {
        paperAccountRef.current = triggerCheck.account;
        setPaperAccount(triggerCheck.account);
        if (triggerCheck.events.length > 0) {
          showToast('success', triggerCheck.events[0]);
        }
      }

      const tickSec = Math.floor(snap.timestamp / 1000);
      const bucketSec = Math.floor(tickSec / tfSec) * tfSec;
      let rolledOver = false;

      setDataset((prev) => {
        if (
          prev.source !== 'ccxt' ||
          prev.symbol !== snap.symbol ||
          prev.bars.length === 0
        ) {
          return prev;
        }
        const bars = prev.bars;
        const last = bars[bars.length - 1];

        if (bucketSec > last.time) {
          rolledOver = true;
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
        return {
          ...prev,
          bars: [...bars.slice(0, -1), updatedLast],
        };
      });

      // Re-sync tail OHLCV from exchange right after a candle closes so volume/OHLC match exchange history
      if (rolledOver && !cancelled) {
        fetchMarketDataset(dataset.symbol, dataset.interval, range, exchange).then((fresh) => {
          if (!cancelled && fresh.source === 'ccxt') {
            setDataset(fresh);
          }
        });
      }
    };

    pollTick();
    const timer = window.setInterval(pollTick, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [liveTickEnabled, replayActive, isHistoricalWindow, dataset.source, dataset.symbol, dataset.interval, exchange, range]);

  // Periodic live watchlist batch tickers for crypto pairs
  useEffect(() => {
    if (!showWatchlist || !liveTickEnabled) return;
    let cancelled = false;
    const pollWatchlist = async () => {
      const batch = await fetchCcxtWatchlistTickers(exchange, CRYPTO_WATCHLIST_SYMBOLS);
      if (!cancelled && Object.keys(batch).length > 0) {
        setLiveTickers(batch);
      }
    };
    pollWatchlist();
    const timer = window.setInterval(pollWatchlist, 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [exchange, showWatchlist, liveTickEnabled]);

  // Background ticker poller for open live paper positions / pending orders on non-active symbols
  useEffect(() => {
    const tracked = new Map<CcxtExchangeId, Set<string>>();
    for (const p of paperAccount.positions) {
      if (p.symbol === dataset.symbol && p.exchange === exchange) continue;
      if (!isCryptoPair(p.symbol)) continue;
      if (!tracked.has(p.exchange)) tracked.set(p.exchange, new Set());
      tracked.get(p.exchange)!.add(p.symbol);
    }
    for (const o of paperAccount.pendingOrders) {
      if (o.symbol === dataset.symbol && o.exchange === exchange) continue;
      if (!isCryptoPair(o.symbol)) continue;
      if (!tracked.has(o.exchange)) tracked.set(o.exchange, new Set());
      tracked.get(o.exchange)!.add(o.symbol);
    }
    if (tracked.size === 0) return;

    let cancelled = false;
    const pollExtra = async () => {
      const updates: Record<string, number> = {};
      for (const [exId, symSet] of tracked.entries()) {
        const batch = await fetchCcxtWatchlistTickers(exId, Array.from(symSet));
        for (const [sym, snap] of Object.entries(batch)) {
          if (snap && Number.isFinite(snap.last) && snap.last > 0) {
            updates[`${exId}:${sym}`] = snap.last;
          }
        }
      }
      if (cancelled || Object.keys(updates).length === 0) return;
      setExtraPaperPrices((prev) => ({ ...prev, ...updates }));
      const check = evaluatePaperTriggers(paperAccountRef.current, updates);
      if (check.changed) {
        paperAccountRef.current = check.account;
        setPaperAccount(check.account);
        if (check.events.length > 0) {
          showToast('success', check.events[0]);
        }
      }
    };

    void pollExtra();
    const timer = window.setInterval(() => void pollExtra(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [paperAccount.positions, paperAccount.pendingOrders, dataset.symbol, exchange, showToast]);

  const availableStartDate = dataset.bars.length > 0 ? dataset.bars[0].date.slice(0, 10) : '';
  const availableEndDate =
    dataset.bars.length > 0 ? dataset.bars[dataset.bars.length - 1].date.slice(0, 10) : '';

  // Slice loaded bars by adjustable Backtest Date Range (fallback to full bars if slice is too tiny)
  const backtestRangeBars = useMemo(() => {
    if (!backtestStartDate && !backtestEndDate) return dataset.bars;
    const sliced = dataset.bars.filter((b) => {
      const d = b.date.slice(0, 10);
      if (backtestStartDate && d < backtestStartDate) return false;
      if (backtestEndDate && d > backtestEndDate) return false;
      return true;
    });
    return sliced.length >= 5 ? sliced : dataset.bars;
  }, [dataset.bars, backtestStartDate, backtestEndDate]);

  replayMaxLenRef.current = backtestRangeBars.length;
  const replayMinIdx = Math.min(20, Math.max(1, backtestRangeBars.length));

  // Slice visible bars during Bar Replay inside the selected backtest date range
  const visibleBars = useMemo(() => {
    if (!replayActive) return backtestRangeBars;
    const clamped = Math.max(replayMinIdx, Math.min(backtestRangeBars.length, replayIndex));
    return backtestRangeBars.slice(0, clamped);
  }, [backtestRangeBars, replayActive, replayIndex, replayMinIdx]);

  // Execute Pine Script backtest on visible bars
  const backtestResult: BacktestResult = useMemo(() => {
    return runPineBacktest(appliedCode, visibleBars, dataset.interval, inputOverrides);
  }, [appliedCode, visibleBars, dataset.interval, inputOverrides]);

  // Compute quick-add TradingView overlays and merge with strategy plots
  const quickData = useMemo(
    () => computeQuickIndicators(visibleBars, quickIndicators),
    [visibleBars, quickIndicators]
  );

  const showStrategyOverlays = strategyOnChart && strategyVisible;

  const mergedPlots = useMemo(
    () => (showStrategyOverlays ? [...backtestResult.plots, ...quickData.plots] : quickData.plots),
    [showStrategyOverlays, backtestResult.plots, quickData.plots]
  );

  const activePaperPosition = useMemo(
    () =>
      paperAccount.positions.find(
        (p) => p.symbol === dataset.symbol && p.exchange === exchange
      ) ?? null,
    [paperAccount.positions, dataset.symbol, exchange]
  );

  const handleUpdatePaperPositionSlTp = useCallback(
    (positionId: number, stopLoss?: number, takeProfit?: number) => {
      setPaperAccount((prev) => ({
        ...prev,
        positions: prev.positions.map((p) =>
          p.id === positionId ? { ...p, stopLoss, takeProfit } : p
        ),
      }));
    },
    []
  );

  const mergedHlines = useMemo(
    () => (showStrategyOverlays ? [...backtestResult.hlines, ...quickData.hlines] : quickData.hlines),
    [showStrategyOverlays, backtestResult.hlines, quickData.hlines]
  );

  const mergedPlotShapes = useMemo(
    () =>
      showStrategyOverlays
        ? [...backtestResult.plotShapes, ...quickData.plotShapes]
        : quickData.plotShapes,
    [showStrategyOverlays, backtestResult.plotShapes, quickData.plotShapes]
  );

  const mergedBgColors = useMemo(
    () =>
      showStrategyOverlays
        ? [...backtestResult.bgColors, ...quickData.bgColors]
        : quickData.bgColors,
    [showStrategyOverlays, backtestResult.bgColors, quickData.bgColors]
  );

  const lastBarPrice =
    dataset.bars.length > 0 ? dataset.bars[dataset.bars.length - 1].close : 0;

  const getPaperPrice = useCallback(
    (sym: string, exId: CcxtExchangeId): number => {
      if (sym === dataset.symbol && exId === exchange) {
        if (activeTicker && activeTicker.last > 0) return activeTicker.last;
        if (lastBarPrice > 0) return lastBarPrice;
      }
      const key = `${exId}:${sym}`;
      if (extraPaperPrices[key] && extraPaperPrices[key] > 0) return extraPaperPrices[key];
      if (exId === exchange && liveTickers[sym]?.last) return liveTickers[sym].last;
      return 0;
    },
    [dataset.symbol, exchange, activeTicker, lastBarPrice, extraPaperPrices, liveTickers]
  );

  const handlePlaceLivePaperOrder = useCallback(
    (opts: {
      side: LivePaperSide;
      orderType: LivePaperOrderType;
      sizeUsd: number;
      limitPrice?: number;
      stopLoss?: number;
      takeProfit?: number;
    }) => {
      if (opts.orderType === 'limit') {
        const res = placePaperLimitOrder(paperAccountRef.current, {
          symbol: dataset.symbol,
          exchange,
          side: opts.side,
          limitPrice: opts.limitPrice ?? 0,
          sizeUsd: opts.sizeUsd,
          stopLoss: opts.stopLoss,
          takeProfit: opts.takeProfit,
        });
        if (res.error) {
          showToast('error', res.error);
          return;
        }
        paperAccountRef.current = res.account;
        setPaperAccount(res.account);
        if (layout === 'dock') {
          setDockCollapsed(false);
          setDockTab('paper');
        }
        showToast(
          'success',
          `Limit ${opts.side.toUpperCase()} placed on ${dataset.symbol} @ ${opts.limitPrice}`
        );
        return;
      }

      const fillPrice = getFillPrice(opts.side, activeTicker, lastBarPrice);
      const res = openPaperMarketOrder(paperAccountRef.current, {
        symbol: dataset.symbol,
        exchange,
        side: opts.side,
        fillPrice,
        sizeUsd: opts.sizeUsd,
        stopLoss: opts.stopLoss,
        takeProfit: opts.takeProfit,
      });
      if (res.error) {
        showToast('error', res.error);
        return;
      }
      paperAccountRef.current = res.account;
      setPaperAccount(res.account);
      if (layout === 'dock') {
        setDockCollapsed(false);
        setDockTab('paper');
      }
      showToast(
        'success',
        `${res.closed ? 'Reversed' : 'Opened'} ${opts.side.toUpperCase()} ${dataset.symbol} @ ${fillPrice}`
      );
    },
    [dataset.symbol, exchange, activeTicker, lastBarPrice, showToast, layout]
  );

  const handleCloseLivePaperPosition = useCallback(
    (positionId: number) => {
      const target = paperAccountRef.current.positions.find((p) => p.id === positionId);
      if (!target) return;
      const isCurrent = target.symbol === dataset.symbol && target.exchange === exchange;
      const fallback = getPaperPrice(target.symbol, target.exchange) || target.entryPrice;
      const exitPx = isCurrent
        ? getExitPrice(target.side, activeTicker, fallback)
        : fallback;
      const res = closePaperPosition(paperAccountRef.current, positionId, exitPx, 'Manual');
      if (!res.closed) return;
      paperAccountRef.current = res.account;
      setPaperAccount(res.account);
      const sign = res.closed.netPnl >= 0 ? '+' : '';
      showToast(
        res.closed.netPnl >= 0 ? 'success' : 'info',
        `Closed ${res.closed.symbol} @ ${exitPx} · ${sign}$${res.closed.netPnl.toFixed(2)}`
      );
    },
    [dataset.symbol, exchange, activeTicker, getPaperPrice, showToast]
  );

  const handleCloseAllLivePaperPositions = useCallback(() => {
    let working = paperAccountRef.current;
    let totalPnl = 0;
    let count = 0;
    for (const pos of [...working.positions]) {
      const isCurrent = pos.symbol === dataset.symbol && pos.exchange === exchange;
      const fallback = getPaperPrice(pos.symbol, pos.exchange) || pos.entryPrice;
      const exitPx = isCurrent ? getExitPrice(pos.side, activeTicker, fallback) : fallback;
      const res = closePaperPosition(working, pos.id, exitPx, 'Manual');
      if (res.closed) {
        working = res.account;
        totalPnl += res.closed.netPnl;
        count += 1;
      }
    }
    if (count === 0) return;
    paperAccountRef.current = working;
    setPaperAccount(working);
    const sign = totalPnl >= 0 ? '+' : '';
    showToast('info', `Closed ${count} position${count === 1 ? '' : 's'} · ${sign}$${totalPnl.toFixed(2)}`);
  }, [dataset.symbol, exchange, activeTicker, getPaperPrice, showToast]);

  const quickIndicatorChips: QuickIndicatorChip[] = useMemo(
    () =>
      quickIndicators.map((inst) => ({
        id: inst.id,
        label: formatIndicatorLabel(inst),
        color: getIndicatorColor(inst),
        visible: inst.visible,
      })),
    [quickIndicators]
  );

  const editingIndicator = useMemo(
    () => quickIndicators.find((inst) => inst.id === editingIndicatorId) ?? null,
    [quickIndicators, editingIndicatorId]
  );

  const symbolDrawings = drawingsMap[dataset.symbol] ?? [];

  // Record last backtest summary onto active strategy when valid (outside replay)
  useEffect(() => {
    if (replayActive || !backtestResult.ok || backtestResult.equityCurve.length < 2) return;
    const m = backtestResult.metrics;
    setStrategies((prev) =>
      prev.map((s) =>
        s.id === activeId
          ? {
              ...s,
              lastSummary: {
                symbol: dataset.symbol,
                netProfitPct: m.netProfitPct,
                sharpeRatio: m.sharpeRatio,
                maxDrawdownPct: m.maxDrawdownPct,
                totalTrades: m.all.totalTrades,
                winRatePct: m.all.winRatePct,
              },
            }
          : s
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    replayActive,
    appliedCode,
    dataset.symbol,
    dataset.bars.length,
    backtestResult.ok,
    backtestResult.metrics.netProfitPct,
  ]);

  const isDirty = code !== activeStrategy.code;

  const handleRunBacktest = useCallback(() => {
    setAppliedCode(code);
    setStrategyOnChart(true);
    setStrategyVisible(true);
    setFocusedTradeId(null);
    const res = runPineBacktest(code, visibleBars, dataset.interval, inputOverrides);
    if (res.ok) {
      if (res.config.isIndicator) {
        showToast(
          'success',
          `Added indicator "${res.config.title}" · ${res.plots.length} plot${res.plots.length === 1 ? '' : 's'} · ${res.executionMs}ms`
        );
      } else {
        showToast(
          'success',
          `Applied Pine v${res.config.pineVersion} · ${res.metrics.all.totalTrades} trades · ${res.executionMs}ms`
        );
        if (layout === 'dock') {
          setDockCollapsed(false);
          setDockTab('tester');
        }
      }
    } else {
      const err = res.diagnostics.find((d) => d.severity === 'error');
      showToast('error', err ? `Line ${err.line}: ${err.message}` : 'Script compilation failed.');
      if (layout === 'dock') {
        setDockCollapsed(false);
        setDockTab('editor');
      }
    }
  }, [code, visibleBars, dataset.interval, inputOverrides, showToast, layout]);

  const handleSelectStrategy = useCallback(
    (id: string) => {
      const found = strategies.find((s) => s.id === id);
      if (!found) return;
      setActiveId(found.id);
      setCode(found.code);
      setAppliedCode(found.code);
      setInputOverrides({});
      setStrategyOnChart(true);
      setStrategyVisible(true);
      setFocusedTradeId(null);
    },
    [strategies]
  );

  const handleSaveCurrent = useCallback(() => {
    if (activeStrategy.builtIn) {
      setSaveNameDraft(`${activeStrategy.name} Copy`);
      setShowSaveDialog(true);
      return;
    }
    setStrategies((prev) =>
      prev.map((s) => (s.id === activeStrategy.id ? { ...s, code, updatedAt: Date.now() } : s))
    );
    setAppliedCode(code);
    showToast('success', `Saved "${activeStrategy.name}"`);
  }, [activeStrategy, code, showToast]);

  const handleConfirmSaveAs = () => {
    const cleanName = saveNameDraft.trim();
    if (!cleanName) return;
    const newId = `custom-${Date.now()}`;
    const created: SavedStrategy = {
      id: newId,
      name: cleanName,
      description: 'Custom Pine Script v6 trading strategy.',
      category: 'Custom',
      code,
      builtIn: false,
      updatedAt: Date.now(),
      defaultSymbol: dataset.symbol,
    };
    setStrategies((prev) => [created, ...prev]);
    setActiveId(newId);
    setAppliedCode(code);
    setShowSaveDialog(false);
    setSaveNameDraft('');
    showToast('success', `Created "${cleanName}"`);
  };

  const handleNewStrategy = useCallback(() => {
    const newId = `custom-${Date.now()}`;
    const count = strategies.filter((s) => !s.builtIn).length + 1;
    const created: SavedStrategy = {
      id: newId,
      name: `Untitled Strategy ${count}`,
      description: 'New Pine Script v6 strategy template.',
      category: 'Custom',
      code: NEW_STRATEGY_TEMPLATE,
      builtIn: false,
      updatedAt: Date.now(),
      defaultSymbol: dataset.symbol,
    };
    setStrategies((prev) => [created, ...prev]);
    setActiveId(newId);
    setCode(created.code);
    setAppliedCode(created.code);
    setInputOverrides({});
    setStrategyOnChart(true);
    setStrategyVisible(true);
    if (layout === 'dock') {
      setDockCollapsed(false);
      setDockTab('editor');
    }
    showToast('info', 'Created new Pine Script v6 strategy template');
  }, [strategies, dataset.symbol, showToast, layout]);

  const handleNewIndicator = useCallback(
    (overlay: boolean) => {
      const newId = `ind-${Date.now()}`;
      const count =
        strategies.filter((s) => !s.builtIn && s.category === 'Indicator').length + 1;
      const template = overlay
        ? NEW_INDICATOR_OVERLAY_TEMPLATE
        : NEW_INDICATOR_OSCILLATOR_TEMPLATE;
      const label = overlay ? `Untitled Indicator ${count}` : `Untitled Oscillator ${count}`;
      const created: SavedStrategy = {
        id: newId,
        name: label,
        description: overlay
          ? 'Custom Pine Script v6 overlay indicator.'
          : 'Custom Pine Script v6 oscillator indicator.',
        category: 'Indicator',
        code: template,
        builtIn: false,
        updatedAt: Date.now(),
        defaultSymbol: dataset.symbol,
      };
      setStrategies((prev) => [created, ...prev]);
      setActiveId(newId);
      setCode(created.code);
      setAppliedCode(created.code);
      setInputOverrides({});
      setStrategyOnChart(true);
      setStrategyVisible(true);
      setShowWorkspace(false);
      if (layout === 'dock') {
        setDockCollapsed(false);
        setDockTab('editor');
      }
      showToast(
        'info',
        `Created new Pine v6 ${overlay ? 'overlay' : 'oscillator'} indicator`
      );
    },
    [strategies, dataset.symbol, showToast, layout]
  );

  const handleImportPine = useCallback(
    (importedCode: string, name: string) => {
      const newId = `custom-${Date.now()}`;
      const created: SavedStrategy = {
        id: newId,
        name,
        description: 'Imported from local .pine file.',
        category: 'Custom',
        code: importedCode,
        builtIn: false,
        updatedAt: Date.now(),
      };
      setStrategies((prev) => [created, ...prev]);
      setActiveId(newId);
      setCode(importedCode);
      setAppliedCode(importedCode);
      setInputOverrides({});
      setStrategyOnChart(true);
      setStrategyVisible(true);
      showToast('success', `Imported "${name}"`);
    },
    [showToast]
  );

  const handleDeleteStrategy = useCallback(
    (id: string) => {
      const target = strategies.find((s) => s.id === id);
      if (!target || target.builtIn) return;
      const remaining = strategies.filter((s) => s.id !== id);
      if (remaining.length === 0) return;
      setStrategies(remaining);
      setConfirmDeleteScriptId(null);
      if (activeId === id) {
        const next = remaining[0];
        setActiveId(next.id);
        setCode(next.code);
        setAppliedCode(next.code);
        setInputOverrides({});
        setFocusedTradeId(null);
      }
      showToast('info', `Deleted "${target.name}"`);
    },
    [strategies, activeId, showToast]
  );

  const pushUndo = useCallback((sym: string, current: ChartDrawing[]) => {
    const stack = undoStackRef.current[sym] ?? [];
    undoStackRef.current[sym] = [...stack.slice(-29), current];
    redoStackRef.current[sym] = [];
    setHistoryTick((t) => t + 1);
  }, []);

  const handleAddDrawing = useCallback(
    (drawing: ChartDrawing) => {
      setDrawingsMap((prev) => {
        const cur = prev[dataset.symbol] ?? [];
        pushUndo(dataset.symbol, cur);
        return {
          ...prev,
          [dataset.symbol]: [...cur, drawing],
        };
      });
    },
    [dataset.symbol, pushUndo]
  );

  const handleUpdateDrawing = useCallback(
    (updated: ChartDrawing) => {
      setDrawingsMap((prev) => {
        const cur = prev[dataset.symbol] ?? [];
        return {
          ...prev,
          [dataset.symbol]: cur.map((d) => (d.id === updated.id ? updated : d)),
        };
      });
    },
    [dataset.symbol]
  );

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      setDrawingsMap((prev) => {
        const cur = prev[dataset.symbol] ?? [];
        pushUndo(dataset.symbol, cur);
        return {
          ...prev,
          [dataset.symbol]: cur.filter((d) => d.id !== id),
        };
      });
    },
    [dataset.symbol, pushUndo]
  );

  const handleDuplicateDrawing = useCallback(
    (src: ChartDrawing) => {
      const shiftBar = 4;
      const copy: ChartDrawing = {
        ...src,
        id: `d-${Date.now()}`,
        locked: false,
        bar1: src.bar1 + shiftBar,
        bar2: src.bar2 + shiftBar,
        bar3: typeof src.bar3 === 'number' ? src.bar3 + shiftBar : src.bar3,
        points: src.points ? src.points.map((p) => ({ ...p, bar: p.bar + shiftBar })) : undefined,
      };
      setDrawingsMap((prev) => {
        const cur = prev[dataset.symbol] ?? [];
        pushUndo(dataset.symbol, cur);
        return {
          ...prev,
          [dataset.symbol]: [...cur, copy],
        };
      });
      showToast('info', 'Duplicated drawing');
    },
    [dataset.symbol, pushUndo, showToast]
  );

  const handleUndoDrawing = useCallback(() => {
    const stack = undoStackRef.current[dataset.symbol];
    if (!stack || stack.length === 0) return;
    const prevList = stack.pop()!;
    setDrawingsMap((m) => {
      const cur = m[dataset.symbol] ?? [];
      redoStackRef.current[dataset.symbol] = [...(redoStackRef.current[dataset.symbol] ?? []), cur];
      return { ...m, [dataset.symbol]: prevList };
    });
    setHistoryTick((t) => t + 1);
  }, [dataset.symbol]);

  const handleRedoDrawing = useCallback(() => {
    const stack = redoStackRef.current[dataset.symbol];
    if (!stack || stack.length === 0) return;
    const nextList = stack.pop()!;
    setDrawingsMap((m) => {
      const cur = m[dataset.symbol] ?? [];
      undoStackRef.current[dataset.symbol] = [...(undoStackRef.current[dataset.symbol] ?? []), cur];
      return { ...m, [dataset.symbol]: nextList };
    });
    setHistoryTick((t) => t + 1);
  }, [dataset.symbol]);

  const handleClearDrawings = useCallback(() => {
    setDrawingsMap((prev) => {
      const cur = prev[dataset.symbol] ?? [];
      if (!cur.length) return prev;
      pushUndo(dataset.symbol, cur);
      const next = { ...prev };
      delete next[dataset.symbol];
      return next;
    });
    showToast('info', `Cleared drawings on ${dataset.symbol}`);
  }, [dataset.symbol, pushUndo, showToast]);

  const handleAddQuickIndicator = useCallback(
    (type: QuickIndicatorType) => {
      const inst = createIndicatorInstance(type, quickIndicators);
      setQuickIndicators((prev) => [...prev, inst]);
      showToast('info', `Added ${formatIndicatorLabel(inst)}`);
    },
    [quickIndicators, showToast]
  );

  const handleUpdateQuickIndicator = useCallback(
    (id: string, patch: Record<string, QuickIndicatorParamValue>) => {
      setQuickIndicators((prev) =>
        prev.map((inst) =>
          inst.id === id ? { ...inst, params: { ...inst.params, ...patch } } : inst
        )
      );
    },
    []
  );

  const handleToggleQuickIndicatorVisible = useCallback((id: string) => {
    setQuickIndicators((prev) =>
      prev.map((inst) => (inst.id === id ? { ...inst, visible: !inst.visible } : inst))
    );
  }, []);

  const handleResetQuickIndicator = useCallback((id: string) => {
    setQuickIndicators((prev) =>
      prev.map((inst) => {
        if (inst.id !== id) return inst;
        const meta = getIndicatorMeta(inst.type);
        return { ...inst, params: { ...meta.defaultParams } };
      })
    );
  }, []);

  const handleRemoveQuickIndicator = useCallback((id: string) => {
    setQuickIndicators((prev) => prev.filter((item) => item.id !== id));
    setEditingIndicatorId((cur) => (cur === id ? null : cur));
  }, []);

  const handleFetchHistoricalFromDate = useCallback(
    async (startDateStr: string, startReplayAfter = false) => {
      if (!startDateStr || !isCryptoPair(dataset.symbol)) return;
      const sinceMs = Date.parse(`${startDateStr}T00:00:00Z`);
      if (!Number.isFinite(sinceMs)) return;
      setLoadingData(true);
      setReplayPlaying(false);
      try {
        const next = await fetchMarketDataset(dataset.symbol, dataset.interval, range, exchange, sinceMs);
        setDataset(next);
        setUsingCustomSince(true);
        setBacktestStartDate(startDateStr);
        if (next.bars.length > 0) {
          const lastIso = next.bars[next.bars.length - 1].date.slice(0, 10);
          setBacktestEndDate((prev) => (prev && prev < startDateStr ? lastIso : prev));
          lastPriceRef.current = next.bars[next.bars.length - 1].close;
          if (startReplayAfter) {
            const initIdx = Math.min(Math.max(20, Math.floor(next.bars.length * 0.15)), next.bars.length);
            setReplayStartIndex(initIdx);
            setReplayIndex(initIdx);
            setReplayActive(true);
          }
        }
        showToast('success', `Loaded ${next.bars.length} bars starting from ${startDateStr}`);
      } catch {
        showToast('error', `Could not load historical candles from ${startDateStr}`);
      } finally {
        setLoadingData(false);
      }
    },
    [dataset.symbol, dataset.interval, range, exchange, showToast]
  );

  const toggleReplay = useCallback(() => {
    if (replayActive) {
      setReplayActive(false);
      setReplayPlaying(false);
    } else {
      const startIdx = Math.min(
        Math.max(replayMinIdx, Math.floor(backtestRangeBars.length * 0.55)),
        backtestRangeBars.length
      );
      setReplayStartIndex(startIdx);
      setReplayIndex(startIdx);
      setReplayActive(true);
      setReplayPlaying(false);
      setFocusedTradeId(null);
      if (layout === 'editor') setLayout('dock');
    }
  }, [replayActive, backtestRangeBars.length, replayMinIdx, layout]);

  const handleStartReplayFromRange = useCallback(() => {
    const startIdx = Math.min(
      Math.max(replayMinIdx, Math.floor(backtestRangeBars.length * 0.2)),
      backtestRangeBars.length
    );
    setReplayStartIndex(startIdx);
    setReplayIndex(startIdx);
    setReplayActive(true);
    setReplayPlaying(false);
    setFocusedTradeId(null);
    if (layout === 'editor') setLayout('dock');
    showToast('info', `Replay ready from ${backtestRangeBars[Math.max(0, startIdx - 1)]?.date.slice(0, 10) ?? ''}`);
  }, [backtestRangeBars, replayMinIdx, layout, showToast]);

  const handleReplayJumpToDate = useCallback(
    (dateStr: string) => {
      if (!dateStr) return;
      setReplayPlaying(false);

      // If crypto and user picked an earlier date than currently loaded history, fetch from exchange!
      if (isCryptoPair(dataset.symbol) && availableStartDate && dateStr < availableStartDate) {
        void handleFetchHistoricalFromDate(dateStr, true);
        return;
      }

      // Search inside active backtestRangeBars first; if outside, expand backtest filter to dataset.bars
      const findIdx = (arr: typeof dataset.bars) => {
        const i = arr.findIndex((b) => b.date.slice(0, 10) >= dateStr);
        return i === -1 ? arr.length - 1 : i;
      };

      let targetBars = backtestRangeBars;
      if (
        (backtestStartDate && dateStr < backtestStartDate) ||
        (backtestEndDate && dateStr > backtestEndDate)
      ) {
        setBacktestStartDate('');
        setBacktestEndDate('');
        targetBars = dataset.bars;
      }

      const rawIdx = findIdx(targetBars);
      const nextIdx = Math.max(
        Math.min(20, Math.max(1, targetBars.length)),
        Math.min(targetBars.length, rawIdx + 1)
      );
      setReplayStartIndex(nextIdx);
      setReplayIndex(nextIdx);
    },
    [
      dataset.symbol,
      dataset.bars,
      availableStartDate,
      backtestRangeBars,
      backtestStartDate,
      backtestEndDate,
      handleFetchHistoricalFromDate,
    ]
  );

  // Resizable bottom dock drag handlers
  const handleDockResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dockResizeRef.current = {
      active: true,
      startY: e.clientY,
      startHeight: dockCollapsed ? 280 : dockHeight,
    };
    if (dockCollapsed) setDockCollapsed(false);
  };

  const handleDockResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dockResizeRef.current.active) return;
    const maxH = Math.max(300, (mainRef.current?.clientHeight ?? window.innerHeight - 100) * 0.68);
    const delta = dockResizeRef.current.startY - e.clientY;
    const next = Math.max(180, Math.min(maxH, dockResizeRef.current.startHeight + delta));
    setDockHeight(Math.round(next));
  };

  const handleDockResizeEnd = () => {
    dockResizeRef.current.active = false;
  };

  const exchangeDisplay =
    CCXT_EXCHANGES.find((e) => e.id === dataset.exchange)?.name ??
    CCXT_EXCHANGES.find((e) => e.id === exchange)?.name ??
    dataset.exchange.toUpperCase();

  const sourceLabel =
    dataset.source === 'ccxt'
      ? `${exchangeDisplay} (CCXT)`
      : dataset.source === 'yahoo'
        ? 'Yahoo Finance'
        : 'Reference Dataset';

  const isLiveActive =
    liveTickEnabled &&
    !replayActive &&
    !isHistoricalWindow &&
    dataset.source === 'ccxt' &&
    isCryptoPair(dataset.symbol);

  const dateSpanLabel =
    visibleBars.length > 0
      ? `${visibleBars[0].date.slice(0, 10)} → ${visibleBars[visibleBars.length - 1].date.slice(0, 10)}`
      : '';

  const replayCurrentDate =
    replayActive && visibleBars.length > 0 ? visibleBars[visibleBars.length - 1].date : '';

  const errCount = backtestResult.diagnostics.filter((d) => d.severity === 'error').length;

  const canUndoDrawings = (undoStackRef.current[dataset.symbol]?.length ?? 0) > 0 && historyTick >= 0;
  const canRedoDrawings = (redoStackRef.current[dataset.symbol]?.length ?? 0) > 0 && historyTick >= 0;

  const renderChartPane = () => (
    <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
      {/* TradingView Grouped Left Drawing Rail with Flyout Sub-Menus */}
      <DrawingRail
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        magnetMode={magnetMode}
        onToggleMagnet={() => setMagnetMode((v) => !v)}
        stayInDrawingMode={stayInDrawingMode}
        onToggleStayInDrawingMode={() => setStayInDrawingMode((v) => !v)}
        hideDrawings={hideDrawings}
        onToggleHideDrawings={() => setHideDrawings((v) => !v)}
        canUndo={canUndoDrawings}
        canRedo={canRedoDrawings}
        onUndo={handleUndoDrawing}
        onRedo={handleRedoDrawing}
        drawingCount={symbolDrawings.length}
        symbol={dataset.symbol}
        onClearAll={handleClearDrawings}
      />

      {/* Canvas Superchart */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <PriceChart
          symbol={dataset.symbol}
          bars={visibleBars}
          plots={mergedPlots}
          hlines={mergedHlines}
          plotShapes={mergedPlotShapes}
          bgColors={mergedBgColors}
          trades={showStrategyOverlays ? backtestResult.trades : []}
          isDark={theme === 'dark'}
          focusedTradeId={focusedTradeId}
          onClearFocus={() => setFocusedTradeId(null)}
          activeTool={activeTool}
          drawings={symbolDrawings}
          onAddDrawing={handleAddDrawing}
          onUpdateDrawing={handleUpdateDrawing}
          onDeleteDrawing={handleDeleteDrawing}
          onDuplicateDrawing={handleDuplicateDrawing}
          onFinishTool={() => setActiveTool('crosshair')}
          isReplayActive={replayActive}
          timeframe={dataset.interval}
          isLiveTicking={isLiveActive}
          liveTick={liveTick}
          magnetMode={magnetMode}
          stayInDrawingMode={stayInDrawingMode}
          hideDrawings={hideDrawings}
          strategyTitle={backtestResult.config.title || activeStrategy.name}
          strategyOnChart={strategyOnChart}
          strategyVisible={strategyVisible}
          onToggleStrategyVisible={() => setStrategyVisible((v) => !v)}
          onRemoveStrategy={() => {
            setStrategyOnChart(false);
            setFocusedTradeId(null);
            showToast('info', 'Strategy removed from chart — click Add to Chart to restore');
          }}
          quickIndicatorChips={quickIndicatorChips}
          onToggleQuickIndicatorVisible={handleToggleQuickIndicatorVisible}
          onOpenQuickIndicatorSettings={(id) => setEditingIndicatorId(id)}
          onRemoveQuickIndicator={handleRemoveQuickIndicator}
          positionOverlay={
            activePaperPosition
              ? {
                  id: activePaperPosition.id,
                  side: activePaperPosition.side,
                  entryPrice: activePaperPosition.entryPrice,
                  qty: activePaperPosition.qty,
                  sizeUsd: activePaperPosition.sizeUsd,
                  stopLoss: activePaperPosition.stopLoss,
                  takeProfit: activePaperPosition.takeProfit,
                }
              : null
          }
          onUpdatePositionSlTp={handleUpdatePaperPositionSlTp}
          onClosePosition={handleCloseLivePaperPosition}
          chartSettings={chartSettings}
          onOpenChartSettings={() => setShowSettingsModal(true)}
        />

        {/* Inline Bar Replay Control Bar with Date Picker & Scrubber */}
        {replayActive && (
          <div className="px-3 py-1.5 bg-[#f8f9fd] dark:bg-[#1e222d] border-t border-[#e0e3eb] dark:border-[#2a2e39] flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#2962ff] dark:text-[#5b8cff] whitespace-nowrap">
                Bar Replay
              </span>

              <label className="inline-flex items-center gap-1 text-[11px] text-[#787b86]">
                <Calendar className="w-3.5 h-3.5" />
                <input
                  type="date"
                  value={replayCurrentDate.slice(0, 10) || availableStartDate}
                  max={backtestEndDate || availableEndDate}
                  onChange={(e) => handleReplayJumpToDate(e.target.value)}
                  title="Jump replay to date"
                  aria-label="Jump replay to date"
                  className="px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-[#d1d4dc] focus:outline-none focus:border-[#2962ff] cursor-pointer"
                />
              </label>

              <span className="font-mono tabular-nums text-[11px] text-[#787b86] whitespace-nowrap">
                {replayCurrentDate.length > 10 ? replayCurrentDate.slice(11) : ''}{' '}
                ({visibleBars.length}/{backtestRangeBars.length})
              </span>
            </div>

            {/* Smooth Bar Scrubber Slider */}
            <div className="flex-1 min-w-[120px] flex items-center">
              <input
                type="range"
                min={replayMinIdx}
                max={Math.max(replayMinIdx, backtestRangeBars.length)}
                value={Math.min(Math.max(replayIndex, replayMinIdx), backtestRangeBars.length)}
                onChange={(e) => {
                  setReplayPlaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
                aria-label="Scrub replay position"
                className="w-full h-1 accent-[#2962ff] cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(Math.max(replayMinIdx, replayStartIndex || replayMinIdx));
                }}
                title="Restart replay from start date"
                aria-label="Restart replay"
                className="p-1 rounded text-[#787b86] hover:bg-[#e0e3eb] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((i) => Math.max(replayMinIdx, i - 1));
                }}
                title="Step back 1 bar"
                aria-label="Step back 1 bar"
                className="p-1 rounded text-[#787b86] hover:bg-[#e0e3eb] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (replayIndex >= backtestRangeBars.length) {
                    setReplayIndex(Math.max(replayMinIdx, replayStartIndex || replayMinIdx));
                  }
                  setReplayPlaying((p) => !p);
                }}
                title={replayPlaying ? 'Pause replay' : 'Play replay'}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded cursor-pointer"
              >
                {replayPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                <span>{replayPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((i) => Math.min(backtestRangeBars.length, i + 1));
                }}
                title="Step forward 1 bar"
                aria-label="Step forward 1 bar"
                className="p-1 rounded text-[#787b86] hover:bg-[#e0e3eb] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-0.5 ml-1 bg-[#e0e3eb]/70 dark:bg-[#131722] p-0.5 rounded">
                {([1, 2, 5, 10] as Array<1 | 2 | 5 | 10>).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setReplaySpeed(spd)}
                    className={`px-1.5 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                      replaySpeed === spd
                        ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-[#d1d4dc]'
                        : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={toggleReplay}
                title="Exit Bar Replay"
                className="ml-1 inline-flex items-center gap-1 px-2 py-1 text-xs text-[#787b86] hover:text-[#f23645] rounded hover:bg-[#f23645]/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderPineEditor = () => (
    <PineEditor
      code={code}
      onChange={setCode}
      onRun={handleRunBacktest}
      onSave={handleSaveCurrent}
      onNew={handleNewStrategy}
      onNewIndicator={handleNewIndicator}
      onExport={() =>
        downloadTextFile(
          `${activeStrategy.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pine`,
          code
        )
      }
      onImport={handleImportPine}
      strategyName={activeStrategy.name}
      isDirty={isDirty}
      isIndicator={backtestResult.config.isIndicator}
      isBuiltIn={activeStrategy.builtIn}
      onDelete={() => handleDeleteStrategy(activeStrategy.id)}
      inputs={backtestResult.inputs}
      inputOverrides={inputOverrides}
      onChangeInputOverride={(name, val) =>
        setInputOverrides((prev) => ({ ...prev, [name]: val }))
      }
      onResetInputs={() => setInputOverrides({})}
      diagnostics={backtestResult.diagnostics}
      jumpToLine={jumpToLine}
      pineVersion={backtestResult.config.pineVersion}
    />
  );

  const renderStrategyTester = () => (
    <StrategyTester
      result={backtestResult}
      code={appliedCode}
      symbol={dataset.symbol}
      bars={visibleBars}
      interval={dataset.interval}
      inputOverrides={inputOverrides}
      isDark={theme === 'dark'}
      onSelectTrade={(id) => {
        setFocusedTradeId(id);
        if (layout === 'editor') setLayout('dock');
      }}
      focusedTradeId={focusedTradeId}
      onJumpToLine={(line) => {
        setJumpToLine({ line, seq: Date.now() });
        if (layout === 'dock') {
          setDockCollapsed(false);
          setDockTab('editor');
        } else if (layout === 'chart') {
          setLayout('split');
        }
      }}
      onApplySweepParams={(params) => {
        setInputOverrides(params);
        showToast('success', 'Applied optimized parameter set');
      }}
      availableStartDate={availableStartDate}
      availableEndDate={availableEndDate}
      backtestStartDate={backtestStartDate}
      backtestEndDate={backtestEndDate}
      onChangeBacktestRange={(start, end) => {
        setBacktestStartDate(start);
        setBacktestEndDate(end);
        setFocusedTradeId(null);
        setReplayPlaying(false);
      }}
      onResetBacktestRange={() => {
        setBacktestStartDate('');
        setBacktestEndDate('');
        setFocusedTradeId(null);
        if (usingCustomSince && isCryptoPair(dataset.symbol)) {
          void loadSymbol(dataset.symbol, dataset.interval, range, exchange);
        }
      }}
      onStartReplayFromRange={handleStartReplayFromRange}
      onFetchHistoricalFromDate={(dateStr) => void handleFetchHistoricalFromDate(dateStr, false)}
      isCrypto={isCryptoPair(dataset.symbol)}
      isLoadingData={loadingData}
    />
  );

  return (
    <div className="h-screen flex flex-col bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] overflow-hidden">
      {/* Unified TradingView Top Chart Toolbar */}
      <header className="px-3 py-1.5 border-b border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {/* Compact Brand Wordmark */}
          <span className="text-sm font-bold tracking-tight text-[#131722] dark:text-white whitespace-nowrap shrink-0 pr-1.5 mr-0.5 border-r border-[#e0e3eb] dark:border-[#2a2e39]">
            PineBench
          </span>

          {/* CCXT Exchange Selector */}
          <select
            value={exchange}
            onChange={(e) => {
              const nextEx = e.target.value as CcxtExchangeId;
              setExchange(nextEx);
              const nextSym = isCryptoPair(symbolInput) ? symbolInput : 'BTC/USDT';
              setSymbolInput(nextSym);
              loadSymbol(nextSym, interval, range, nextEx);
            }}
            aria-label="Select CCXT crypto exchange"
            className="px-2 py-1 text-xs font-medium bg-[#f0f3fa] dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-[#d1d4dc] focus:outline-none focus:border-[#2962ff] cursor-pointer"
          >
            {CCXT_EXCHANGES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>

          {/* Ticker Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadSymbol(symbolInput, interval, range, exchange);
            }}
            className="flex items-center"
          >
            <input
              type="text"
              value={symbolInput}
              list="ticker-presets"
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              aria-label="Market ticker or crypto pair"
              placeholder="BTC/USDT"
              className="w-28 px-2.5 py-1 text-xs font-mono font-semibold uppercase bg-[#f0f3fa] dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-white focus:outline-none focus:border-[#2962ff]"
            />
            <datalist id="ticker-presets">
              {TICKER_PRESETS.map((t) => (
                <option key={t.symbol} value={t.symbol}>
                  {t.name}
                </option>
              ))}
            </datalist>
          </form>

          {/* Quick Timeframes + Full 14-Timeframe Dropdown */}
          <div ref={timeframeMenuRef} className="relative flex items-center gap-0.5 bg-[#f0f3fa] dark:bg-[#131722] p-0.5 rounded">
            {TIMEFRAME_OPTIONS.filter((t) => t.quick).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => {
                  setIntervalState(tf.id);
                  loadSymbol(symbolInput, tf.id, range, exchange);
                }}
                className={`px-1.5 py-0.5 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer ${
                  interval === tf.id
                    ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                    : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                }`}
              >
                {tf.label}
              </button>
            ))}

            {/* If selected timeframe is non-quick, display it prominently */}
            {!TIMEFRAME_OPTIONS.find((t) => t.id === interval)?.quick && (
              <span className="px-1.5 py-0.5 text-[11px] font-mono font-medium rounded bg-white dark:bg-[#2a2e39] text-[#2962ff] dark:text-[#5b8cff]">
                {TIMEFRAME_OPTIONS.find((t) => t.id === interval)?.label ?? interval}
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowTimeframeMenu((v) => !v)}
              title="All timeframes"
              aria-label="More timeframes"
              className="px-1 py-0.5 text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc] rounded cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {showTimeframeMenu && (
              <div className="absolute left-0 top-full mt-1 z-40 w-44 rounded-md border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] shadow-xl py-1.5">
                {(['Minutes', 'Hours', 'Days+'] as const).map((group) => (
                  <div key={group} className="mb-1 last:mb-0">
                    <div className="px-2.5 py-0.5 text-[10px] font-semibold text-[#787b86] uppercase tracking-wider">
                      {group}
                    </div>
                    <div className="grid grid-cols-3 gap-0.5 px-1.5">
                      {TIMEFRAME_OPTIONS.filter((t) => t.group === group).map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => {
                            setIntervalState(tf.id);
                            setShowTimeframeMenu(false);
                            loadSymbol(symbolInput, tf.id, range, exchange);
                          }}
                          className={`px-1.5 py-1 text-[11px] font-mono rounded text-center transition-colors cursor-pointer ${
                            interval === tf.id
                              ? 'bg-[#2962ff] text-white font-semibold'
                              : 'text-[#131722] dark:text-[#d1d4dc] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39]'
                          }`}
                        >
                          {tf.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Tick Toggle */}
          <button
            type="button"
            onClick={() => {
              if (isLiveActive) {
                setLiveTickEnabled(false);
                return;
              }
              setReplayPlaying(false);
              setReplayActive(false);
              setLiveTickEnabled(true);
              if (isHistoricalWindow || (isCryptoPair(dataset.symbol) && dataset.source !== 'ccxt')) {
                setBacktestStartDate('');
                setBacktestEndDate('');
                setUsingCustomSince(false);
                void loadSymbol(dataset.symbol, dataset.interval, range, exchange);
              }
            }}
            title={
              isLiveActive
                ? 'Live candle ticking active (2s polling) — click to pause'
                : 'Jump to live CCXT candle ticking'
            }
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isLiveActive
                ? 'border-[#089981]/60 bg-[#089981]/10 text-[#089981]'
                : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f0f3fa] dark:bg-[#131722] text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{isLiveActive ? 'Live' : 'Paused'}</span>
          </button>

          {/* Range Control (only shown for equities / Yahoo Finance datasets) */}
          {!isCryptoPair(dataset.symbol) && (
            <div className="flex items-center gap-0.5 bg-[#f0f3fa] dark:bg-[#131722] p-0.5 rounded">
              {(['6mo', '1y', '2y', '5y'] as DateRange[]).map((rng) => (
                <button
                  key={rng}
                  type="button"
                  onClick={() => {
                    setRange(rng);
                    loadSymbol(symbolInput, interval, rng, exchange);
                  }}
                  className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer ${
                    range === rng
                      ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                      : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                  }`}
                >
                  {rng.toUpperCase()}
                </button>
              ))}
            </div>
          )}

          {/* Strategy Preset Switcher + Quick Delete for custom scripts */}
          <div className="flex items-center gap-1">
            <select
              value={activeStrategy.id}
              onChange={(e) => {
                setConfirmDeleteScriptId(null);
                handleSelectStrategy(e.target.value);
              }}
              aria-label="Select Pine Script strategy"
              className="max-w-[205px] px-2.5 py-1 text-xs font-medium bg-[#f0f3fa] dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded text-[#131722] dark:text-[#d1d4dc] focus:outline-none focus:border-[#2962ff] cursor-pointer"
            >
              {strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {!activeStrategy.builtIn && (
              confirmDeleteScriptId === `top:${activeStrategy.id}` ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDeleteStrategy(activeStrategy.id)}
                    className="px-2 py-1 text-[10px] font-semibold text-white bg-[#f23645] hover:bg-[#d32f3f] rounded cursor-pointer whitespace-nowrap"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteScriptId(null)}
                    className="px-1 py-1 text-[10px] text-[#787b86] hover:text-[#131722] dark:hover:text-white cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteScriptId(`top:${activeStrategy.id}`)}
                  title={`Delete "${activeStrategy.name}"`}
                  aria-label={`Delete ${activeStrategy.name}`}
                  className="p-1.5 text-[#787b86] hover:text-[#f23645] hover:bg-[#f23645]/10 rounded transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )
            )}
          </div>

          {/* Quick-Add Indicators Dropdown */}
          <div ref={indicatorsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowIndicatorsMenu((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                quickIndicators.length > 0 || showIndicatorsMenu
                  ? 'border-[#2962ff]/60 bg-[#2962ff]/10 text-[#2962ff] dark:text-[#5b8cff]'
                  : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] hover:bg-[#e0e3eb]/70 dark:hover:bg-[#2a2e39]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Indicators{quickIndicators.length > 0 ? ` (${quickIndicators.length})` : ''}
              </span>
            </button>

            {showIndicatorsMenu && (
              <div className="absolute left-0 top-full mt-1 z-40 w-80 rounded-md border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] shadow-xl py-1.5">
                {/* Search bar */}
                <div className="px-2.5 pb-1.5 pt-0.5 border-b border-[#e0e3eb] dark:border-[#2a2e39]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#787b86] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={indicatorSearch}
                      onChange={(e) => setIndicatorSearch(e.target.value)}
                      placeholder="Search indicators (SMC, FVG, EMA...)"
                      className="w-full pl-7 pr-6 py-1 text-xs rounded border border-[#e0e3eb] dark:border-[#363a45] bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] placeholder:text-[#787b86] focus:outline-none focus:border-[#2962ff]"
                    />
                    {indicatorSearch && (
                      <button
                        type="button"
                        onClick={() => setIndicatorSearch('')}
                        aria-label="Clear indicator search"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#787b86] hover:text-[#131722] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Grouped Catalog List */}
                <div className="max-h-72 overflow-y-auto py-1">
                  {(['LuxAlgo', 'Classic'] as const).map((group) => {
                    const q = indicatorSearch.trim().toLowerCase();
                    const items = INDICATOR_CATALOG.filter(
                      (m) =>
                        m.group === group &&
                        (!q ||
                          m.name.toLowerCase().includes(q) ||
                          m.shortName.toLowerCase().includes(q) ||
                          m.description.toLowerCase().includes(q) ||
                          m.group.toLowerCase().includes(q))
                    );
                    if (items.length === 0) return null;
                    return (
                      <div key={group} className="mb-1 last:mb-0">
                        <div className="px-3 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
                          <span>{group === 'LuxAlgo' ? 'LuxAlgo Top 10' : 'Classic Indicators'}</span>
                          <span className="font-mono font-normal">{items.length}</span>
                        </div>
                        {items.map((meta) => {
                          const activeCount = quickIndicators.filter((i) => i.type === meta.type).length;
                          const dotColor = String(meta.defaultParams.color ?? '#2962ff');
                          return (
                            <button
                              key={meta.type}
                              type="button"
                              onClick={() => handleAddQuickIndicator(meta.type)}
                              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] text-[#131722] dark:text-[#d1d4dc] cursor-pointer group text-left"
                            >
                              <span className="flex items-start gap-2 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0 mt-1"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <span className="min-w-0">
                                  <span className="flex items-center gap-1.5">
                                    <span className="truncate font-medium">{meta.name}</span>
                                    {activeCount > 0 && (
                                      <span className="text-[10px] font-mono text-[#2962ff] dark:text-[#5b8cff]">
                                        ×{activeCount}
                                      </span>
                                    )}
                                  </span>
                                  <span className="block text-[10px] text-[#787b86] truncate">
                                    {meta.description}
                                  </span>
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 shrink-0">
                                <span className="text-[10px] text-[#787b86]">{meta.category}</span>
                                <Plus className="w-3.5 h-3.5 text-[#787b86] group-hover:text-[#2962ff] dark:group-hover:text-[#5b8cff]" />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {quickIndicators.length > 0 && (
                  <>
                    <div className="my-1.5 border-t border-[#e0e3eb] dark:border-[#2a2e39]" />
                    <div className="px-3 py-1 flex items-center justify-between text-[11px] font-semibold text-[#787b86]">
                      <span>Active on Chart ({quickIndicators.length})</span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickIndicators([]);
                          setEditingIndicatorId(null);
                        }}
                        className="text-[#2962ff] hover:underline cursor-pointer font-normal"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="max-h-44 overflow-y-auto">
                      {quickIndicators.map((inst) => {
                        const label = formatIndicatorLabel(inst);
                        const color = getIndicatorColor(inst);
                        return (
                          <div
                            key={inst.id}
                            className="px-3 py-1 flex items-center justify-between gap-2 text-xs hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39]"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{
                                  backgroundColor: color,
                                  opacity: inst.visible ? 1 : 0.35,
                                }}
                              />
                              <span
                                className={`truncate font-mono text-[11px] ${
                                  inst.visible
                                    ? 'text-[#131722] dark:text-[#d1d4dc]'
                                    : 'text-[#787b86] line-through'
                                }`}
                              >
                                {label}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleQuickIndicatorVisible(inst.id)}
                                title={inst.visible ? `Hide ${label}` : `Show ${label}`}
                                aria-label={inst.visible ? `Hide ${label}` : `Show ${label}`}
                                className="p-1 rounded text-[#787b86] hover:text-[#131722] dark:hover:text-white hover:bg-[#e0e3eb]/60 dark:hover:bg-[#363a45] cursor-pointer"
                              >
                                {inst.visible ? (
                                  <Eye className="w-3 h-3" />
                                ) : (
                                  <EyeOff className="w-3 h-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowIndicatorsMenu(false);
                                  setEditingIndicatorId(inst.id);
                                }}
                                title={`${label} settings`}
                                aria-label={`${label} settings`}
                                className="p-1 rounded text-[#787b86] hover:text-[#2962ff] dark:hover:text-[#5b8cff] hover:bg-[#e0e3eb]/60 dark:hover:bg-[#363a45] cursor-pointer"
                              >
                                <Settings className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveQuickIndicator(inst.id)}
                                title={`Remove ${label}`}
                                aria-label={`Remove ${label}`}
                                className="p-1 rounded text-[#787b86] hover:text-[#f23645] hover:bg-[#f23645]/10 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
                <div className="my-1.5 border-t border-[#e0e3eb] dark:border-[#2a2e39]" />
                <button
                  type="button"
                  onClick={() => {
                    setShowIndicatorsMenu(false);
                    handleNewIndicator(true);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium text-[#2962ff] dark:text-[#5b8cff] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] cursor-pointer"
                >
                  <span>+ New Pine Indicator</span>
                  <span className="text-[10px] text-[#787b86]">Overlay</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowIndicatorsMenu(false);
                    handleNewIndicator(false);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium text-[#a855f7] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] cursor-pointer"
                >
                  <span>+ New Pine Oscillator</span>
                  <span className="text-[10px] text-[#787b86]">Sub-pane</span>
                </button>

                {strategies.some((s) => !s.builtIn) && (
                  <>
                    <div className="my-1.5 border-t border-[#e0e3eb] dark:border-[#2a2e39]" />
                    <div className="px-3 py-1 text-[11px] font-semibold text-[#787b86]">
                      My Custom Scripts
                    </div>
                    <div className="max-h-44 overflow-y-auto">
                      {strategies
                        .filter((s) => !s.builtIn)
                        .map((s) => (
                          <div
                            key={s.id}
                            className={`px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] ${
                              s.id === activeStrategy.id ? 'bg-[#2962ff]/8' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                handleSelectStrategy(s.id);
                                setShowIndicatorsMenu(false);
                              }}
                              className="min-w-0 flex-1 text-left truncate text-[#131722] dark:text-[#d1d4dc] cursor-pointer"
                              title={s.name}
                            >
                              {s.name}
                            </button>
                            {confirmDeleteScriptId === `menu:${s.id}` ? (
                              <div className="inline-flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStrategy(s.id)}
                                  className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-[#f23645] rounded cursor-pointer"
                                >
                                  Del
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteScriptId(null)}
                                  className="text-[10px] text-[#787b86] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteScriptId(`menu:${s.id}`);
                                }}
                                title={`Delete ${s.name}`}
                                aria-label={`Delete ${s.name}`}
                                className="p-0.5 text-[#787b86] hover:text-[#f23645] shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Bar Replay Toggle */}
          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              toggleReplay();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              replayActive && !showWorkspace
                ? 'border-[#2962ff] bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] hover:bg-[#e0e3eb]/70 dark:hover:bg-[#2a2e39]'
            }`}
          >
            <Rewind className="w-3.5 h-3.5" />
            <span>Replay</span>
          </button>

          {/* Pair Backtest Workspace Toggle */}
          <button
            type="button"
            onClick={() => setShowWorkspace((v) => !v)}
            title="Create or open strategy backtest and paper trading workspaces"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showWorkspace
                ? 'border-[#2962ff] bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] hover:bg-[#e0e3eb]/70 dark:hover:bg-[#2a2e39]'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>Workspace</span>
          </button>

          {/* Live Data Paper Trading Toggle */}
          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowPaperTicket((prev) => {
                const next = !prev;
                if (next && layout === 'dock') {
                  setDockCollapsed(false);
                  setDockTab('paper');
                }
                return next;
              });
            }}
            title="Paper trade using live market prices"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showPaperTicket && !showWorkspace
                ? 'border-[#089981] bg-[#089981]/15 text-[#089981]'
                : 'border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] hover:bg-[#e0e3eb]/70 dark:hover:bg-[#2a2e39]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Paper Trade</span>
          </button>
        </div>

        {/* Right Side: Metadata + Layout Mode + Watchlist Toggle + Theme */}
        <div className="flex items-center gap-2.5">
          <span className="hidden xl:inline text-[11px] font-mono tabular-nums text-[#787b86] whitespace-nowrap">
            {loadingData
              ? 'Loading bars...'
              : `${dateSpanLabel} · ${visibleBars.length} bars · ${sourceLabel}`}
          </span>

          <div className="flex items-center gap-0.5 bg-[#f0f3fa] dark:bg-[#131722] p-0.5 rounded">
            <button
              type="button"
              onClick={() => {
                setLayout('dock');
                setDockCollapsed(false);
              }}
              title="Bottom Dock (TradingView Layout)"
              aria-label="Bottom dock layout"
              className={`p-1 rounded cursor-pointer ${
                layout === 'dock'
                  ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                  : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
              }`}
            >
              <PanelBottom className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('split')}
              title="Split Chart & Pine Editor"
              aria-label="Split layout"
              className={`p-1 rounded cursor-pointer ${
                layout === 'split'
                  ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                  : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('chart')}
              title="Expand Chart"
              aria-label="Expand chart"
              className={`p-1 rounded cursor-pointer ${
                layout === 'chart'
                  ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                  : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayout('editor')}
              title="Expand Pine Editor"
              aria-label="Expand editor"
              className={`p-1 rounded cursor-pointer ${
                layout === 'editor'
                  ? 'bg-white dark:bg-[#2a2e39] text-[#131722] dark:text-white'
                  : 'text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowWatchlist((w) => !w)}
            title="Toggle Watchlist"
            aria-label="Toggle watchlist"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              showWatchlist
                ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                : 'text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
            }`}
          >
            <List className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            aria-label="Chart and studio settings"
            title="Settings"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              showSettingsModal
                ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                : 'text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="p-1.5 text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc] rounded transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main ref={mainRef} className="flex-1 min-h-0 flex overflow-hidden">
        {showWorkspace && (
          <PairWorkspace
            strategies={strategies}
            activeStrategyId={activeStrategy.id}
            activeCode={code}
            defaultExchange={exchange}
            defaultTimeframe={interval}
            defaultRange={range}
            defaultStartDate={backtestStartDate}
            defaultEndDate={backtestEndDate}
            inputOverrides={inputOverrides}
            isDark={theme === 'dark'}
            onClose={() => setShowWorkspace(false)}
            onOpenOnChart={({
              symbol: sym,
              exchange: exId,
              timeframe: tf,
              strategyId: sId,
              dataset: ds,
              startDate: sDate,
              endDate: eDate,
              startReplay,
            }) => {
              setExchange(exId);
              setIntervalState(tf);
              setSymbolInput(sym);
              setDataset(ds);
              setBacktestStartDate(sDate);
              setBacktestEndDate(eDate);
              setUsingCustomSince(Boolean(sDate && isCryptoPair(sym)));
              setFocusedTradeId(null);
              if (sId !== activeStrategy.id) {
                const chosen = strategies.find((s) => s.id === sId);
                if (chosen) {
                  setActiveId(chosen.id);
                  setCode(chosen.code);
                  setAppliedCode(chosen.code);
                  setInputOverrides({});
                }
              } else {
                setAppliedCode(code);
              }
              setStrategyOnChart(true);
              setStrategyVisible(true);
              if (ds.bars.length > 0) {
                lastPriceRef.current = ds.bars[ds.bars.length - 1].close;
              }
              if (startReplay && ds.bars.length > 0) {
                const filtered =
                  sDate || eDate
                    ? ds.bars.filter((b) => {
                        const d = b.date.slice(0, 10);
                        if (sDate && d < sDate) return false;
                        if (eDate && d > eDate) return false;
                        return true;
                      })
                    : ds.bars;
                const working = filtered.length >= 5 ? filtered : ds.bars;
                const initIdx = Math.min(
                  Math.max(Math.min(20, working.length), Math.floor(working.length * 0.2)),
                  working.length
                );
                setReplayStartIndex(initIdx);
                setReplayIndex(initIdx);
                setReplayActive(true);
                setReplayPlaying(false);
              } else {
                setReplayPlaying(false);
                setReplayActive(false);
              }
              setShowWorkspace(false);
              showToast('success', `Loaded ${sym} (${tf})${startReplay ? ' in Bar Replay' : ''}`);
            }}
          />
        )}

        <div className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden ${showWorkspace ? 'hidden' : 'flex'}`}>
          {layout === 'dock' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Full-width Superchart with Left Drawing Rail */}
              <div className="flex-1 min-h-[200px] flex overflow-hidden">
                {renderChartPane()}
              </div>

              {/* Draggable Horizontal Resize Handle */}
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize bottom panel"
                onPointerDown={handleDockResizeStart}
                onPointerMove={handleDockResizeMove}
                onPointerUp={handleDockResizeEnd}
                className="h-1.5 bg-[#e0e3eb] dark:bg-[#2a2e39] hover:bg-[#2962ff] dark:hover:bg-[#2962ff] transition-colors cursor-row-resize shrink-0"
              />

              {/* Resizable TradingView Bottom Dock Header (with relocated Add to Chart button) */}
              <div className="flex items-center justify-between px-3 bg-[#f8f9fd] dark:bg-[#1e222d] border-b border-[#e0e3eb] dark:border-[#2a2e39] shrink-0 select-none">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDockTab('tester');
                      setDockCollapsed(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dockTab === 'tester' && !dockCollapsed
                        ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                        : 'border-transparent text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                    }`}
                  >
                    Strategy Tester
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDockTab('editor');
                      setDockCollapsed(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dockTab === 'editor' && !dockCollapsed
                        ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                        : errCount > 0
                          ? 'border-transparent text-[#f23645]'
                          : 'border-transparent text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                    }`}
                  >
                    Pine Editor{errCount > 0 ? ` (${errCount})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDockTab('paper');
                      setDockCollapsed(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dockTab === 'paper' && !dockCollapsed
                        ? 'border-[#089981] text-[#089981]'
                        : 'border-transparent text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
                    }`}
                  >
                    Paper Account
                    {paperAccount.positions.length > 0
                      ? ` (${paperAccount.positions.length})`
                      : ''}
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="hidden sm:inline text-[11px] font-mono text-[#787b86]">
                    Pine v{backtestResult.config.pineVersion}
                  </span>
                  <button
                    type="button"
                    onClick={handleRunBacktest}
                    title="Apply Pine script strategy to chart"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{strategyOnChart ? 'Add to Chart' : 'Restore to Chart'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockCollapsed((c) => !c)}
                    title={dockCollapsed ? 'Expand bottom dock' : 'Collapse bottom dock'}
                    aria-label={dockCollapsed ? 'Expand bottom dock' : 'Collapse bottom dock'}
                    className="p-1 rounded text-[#787b86] hover:text-[#131722] dark:hover:text-[#d1d4dc] hover:bg-[#e0e3eb]/60 dark:hover:bg-[#2a2e39] cursor-pointer"
                  >
                    {dockCollapsed ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Bottom Dock Body */}
              {!dockCollapsed && (
                <div
                  className="shrink-0 min-h-0 flex flex-col overflow-hidden"
                  style={{ height: `${dockHeight}px` }}
                >
                  {dockTab === 'tester'
                    ? renderStrategyTester()
                    : dockTab === 'editor'
                      ? renderPineEditor()
                      : (
                        <LivePaperDock
                          account={paperAccount}
                          activeSymbol={dataset.symbol}
                          getPrice={getPaperPrice}
                          onSelectPair={(sym, exId) => {
                            setExchange(exId);
                            setSymbolInput(sym);
                            void loadSymbol(sym, interval, range, exId);
                          }}
                          onClosePosition={handleCloseLivePaperPosition}
                          onCloseAllPositions={handleCloseAllLivePaperPositions}
                          onCancelOrder={(orderId) => {
                            setPaperAccount((prev) => ({
                              ...prev,
                              pendingOrders: prev.pendingOrders.filter((o) => o.id !== orderId),
                            }));
                            showToast('info', 'Canceled limit order');
                          }}
                          onUpdatePositionNote={(positionId, note) =>
                            setPaperAccount((prev) => ({
                              ...prev,
                              positions: prev.positions.map((p) =>
                                p.id === positionId ? { ...p, note } : p
                              ),
                            }))
                          }
                          onUpdateTradeNote={(tradeId, note) =>
                            setPaperAccount((prev) => ({
                              ...prev,
                              closedTrades: prev.closedTrades.map((t) =>
                                t.id === tradeId ? { ...t, note } : t
                              ),
                            }))
                          }
                          onDeleteTrade={(tradeId) =>
                            setPaperAccount((prev) => ({
                              ...prev,
                              closedTrades: prev.closedTrades.filter((t) => t.id !== tradeId),
                            }))
                          }
                        />
                      )}
                </div>
              )}
            </div>
          )}

          {layout !== 'dock' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div
                className={`grid min-h-0 ${
                  layout === 'split'
                    ? 'flex-[54] grid-cols-1 lg:grid-cols-12'
                    : layout === 'chart'
                      ? 'flex-[56] grid-cols-1'
                      : 'flex-[68] grid-cols-1'
                }`}
              >
                {layout !== 'editor' && (
                  <div
                    className={`${
                      layout === 'split' ? 'lg:col-span-7' : ''
                    } min-h-[240px] flex overflow-hidden`}
                  >
                    {renderChartPane()}
                  </div>
                )}

                {layout !== 'chart' && (
                  <div
                    className={`${
                      layout === 'split' ? 'lg:col-span-5' : ''
                    } min-h-[240px] flex flex-col overflow-hidden`}
                  >
                    {renderPineEditor()}
                  </div>
                )}
              </div>

              <div className={layout === 'editor' ? 'flex-[32] min-h-[200px]' : 'flex-[46] min-h-[250px]'}>
                {renderStrategyTester()}
              </div>
            </div>
          )}
        </div>

        {/* Right Rail: Live Paper Trading Order Ticket OR Watchlist */}
        {showPaperTicket && !showWorkspace && (
          <LivePaperTicket
            symbol={dataset.symbol}
            exchange={exchange}
            ticker={activeTicker}
            lastBarPrice={lastBarPrice}
            isLiveFeed={isLiveActive}
            account={paperAccount}
            getPrice={getPaperPrice}
            onPlaceOrder={handlePlaceLivePaperOrder}
            onClosePosition={handleCloseLivePaperPosition}
            onUpdatePositionSlTp={(positionId, stopLoss, takeProfit) => {
              setPaperAccount((prev) => ({
                ...prev,
                positions: prev.positions.map((p) =>
                  p.id === positionId ? { ...p, stopLoss, takeProfit } : p
                ),
              }));
              showToast('info', 'Updated SL / TP levels');
            }}
            onResetAccount={(startingBalance, feePct) => {
              const fresh = createDefaultPaperAccount(startingBalance, feePct);
              paperAccountRef.current = fresh;
              setPaperAccount(fresh);
              showToast('info', `Paper account reset to $${fresh.startingBalance.toLocaleString()}`);
            }}
            onClosePanel={() => setShowPaperTicket(false)}
          />
        )}

        {/* Toggleable TradingView Watchlist Rail */}
        {showWatchlist && !showPaperTicket && !showWorkspace && (
          <WatchlistRail
            activeSymbol={dataset.symbol}
            activeExchange={exchange}
            activeDataset={dataset}
            liveTickers={liveTickers}
            onSelectSymbol={(sym) => {
              setSymbolInput(sym);
              loadSymbol(sym, interval, range, exchange);
            }}
          />
        )}
      </main>

      {/* Save-As Modal for built-in presets */}
      {showSaveDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-[#131722] dark:text-white">
              {backtestResult.config.isIndicator ? 'Save as New Indicator' : 'Save as New Script'}
            </h2>
            <p className="text-xs text-[#787b86] mt-1">
              Built-in templates remain unchanged. Name your custom copy to save it to your library.
            </p>
            <input
              type="text"
              autoFocus
              value={saveNameDraft}
              onChange={(e) => setSaveNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmSaveAs();
                if (e.key === 'Escape') setShowSaveDialog(false);
              }}
              placeholder={backtestResult.config.isIndicator ? 'My Custom Indicator' : 'My Custom Strategy'}
              className="mt-3 w-full px-3 py-2 text-sm bg-[#f0f3fa] dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#2a2e39] rounded-md text-[#131722] dark:text-white focus:outline-none focus:border-[#2962ff]"
            />
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveDialog(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveAs}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded-md cursor-pointer"
              >
                Save Copy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Indicator Settings Modal */}
      {editingIndicator && (
        <IndicatorSettingsModal
          instance={editingIndicator}
          onChange={handleUpdateQuickIndicator}
          onReset={handleResetQuickIndicator}
          onRemove={handleRemoveQuickIndicator}
          onClose={() => setEditingIndicatorId(null)}
        />
      )}

      {/* Chart & Studio Settings Modal */}
      {showSettingsModal && (
        <ChartSettingsModal
          settings={chartSettings}
          theme={theme}
          paperFeePct={paperAccount.feePct}
          onChange={(patch) => setChartSettings((prev) => ({ ...prev, ...patch }))}
          onReset={() => setChartSettings(DEFAULT_CHART_SETTINGS)}
          onChangeTheme={setTheme}
          onChangePaperFeePct={(feePct) =>
            setPaperAccount((prev) => ({ ...prev, feePct }))
          }
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-md border text-xs font-medium shadow-lg bg-white dark:bg-[#1e222d] border-[#e0e3eb] dark:border-[#2a2e39] text-[#131722] dark:text-[#d1d4dc]">
          {toast.kind === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-[#f23645] shrink-0" />
          ) : (
            <Check className="w-3.5 h-3.5 text-[#089981] shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
