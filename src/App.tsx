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
  Undo2,
  Redo2,
  Layers,
  Layers3,
  Bell,
  Activity,
  TrendingUp,
  Keyboard,
  ScanSearch,
  BookOpen,
  Bot,
  Pencil,
  Link2,
} from 'lucide-react';
import {
  CCXT_EXCHANGES,
  CRYPTO_WATCHLIST_SYMBOLS,
  fetchCcxtTicker,
  fetchCcxtWatchlistTickers,
  fetchHistoricalToPresent,
  fetchMarketDataset,
  fetchYahooWatchlistTickers,
  formatBarDate,
  generateReferenceDataset,
  type HistoricalDownloadResult,
  isCryptoPair,
  NON_CRYPTO_WATCHLIST_SYMBOLS,
  TICKER_PRESETS,
  TIMEFRAME_OPTIONS,
  timeframeToSeconds,
} from './data/marketData';
import { runPineBacktest } from './engine/pineEngine';
import type {
  BacktestResult,
  BgColorEvent,
  CcxtExchangeId,
  ChartDrawing,
  ChartSettings,
  DateRange,
  DrawingTool,
  HLineDef,
  LiveTickerSnapshot,
  MarketDataset,
  PineInputOverrides,
  PlotSeries,
  PlotShapeDef,
  QuickIndicatorInstance,
  QuickIndicatorParamValue,
  QuickIndicatorType,
  SavedStrategy,
  Timeframe,
  TradeRecord,
  LivePaperAccount,
  LivePaperOrderType,
  LivePaperSide,
  PaperTicketPreset,
  JournalDayMeta,
  JournalMetaMap,
  ChartTemplate,
} from './types/trading';
import {
  clearDeletedBuiltInStrategies,
  downloadTextFile,
  loadSavedStrategies,
  loadTheme,
  markBuiltInStrategyDeleted,
  saveActiveStrategyId,
  saveStrategies,
  saveTheme,
} from './utils/storage';
import { BUILT_IN_STRATEGIES } from './data/strategies';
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
import {
  DEFAULT_FAVORITE_TOOLS,
  DRAWING_TOOL_MAP,
  DrawingRail,
} from './components/DrawingRail';
import { FavoriteToolsBar } from './components/FavoriteToolsBar';
import { PairWorkspace } from './components/PairWorkspace';
import { LivePaperTicket } from './components/LivePaperTicket';
import { LivePaperDock } from './components/LivePaperDock';
import { SymbolSearchModal, getSymbolBadgeStyle } from './components/SymbolSearchModal';
import { ChartTypePicker } from './components/ChartTypePicker';
import { GridLayoutPicker } from './components/GridLayoutPicker';
import { PaneEyeMenu, SplitChartPane } from './components/SplitChartPane';
import { ObjectTreePanel } from './components/ObjectTreePanel';
import { AlertsPanel, type AlertDraftPrefill } from './components/AlertsPanel';
import { DrawingSettingsModal } from './components/DrawingSettingsModal';
import { TimezoneModal } from './components/TimezoneModal';
import { HotkeysModal } from './components/HotkeysModal';
import { HistoricalDataModal } from './components/HistoricalDataModal';
import { MarketScannerView } from './components/MarketScannerView';
import { OrderBookPanel } from './components/OrderBookPanel';
import { TradeJournalView } from './components/TradeJournalView';
import { TableViewModal } from './components/TableViewModal';
import { loadJournalMetaMap, saveJournalMetaMap } from './utils/journal';
import { getDisplaySymbol } from './utils/marketSpecs';
import {
  formatTimezoneClock,
  getTimezoneOffsetLabel,
  loadSavedTimezone,
  saveTimezone,
} from './utils/timezone';
import { getDisplayBars } from './utils/chartTransforms';
import {
  evaluateSymbolAlerts,
  getDrawingDisplayName,
  loadAlertLogs,
  loadAlerts,
  maybeSendBrowserNotification,
  playAlertChime,
  saveAlertLogs,
  saveAlerts,
} from './utils/alertEngine';
import type {
  AlertLogEntry,
  AlertRule,
  ChartPaneConfig,
  ChartType,
  GridLayoutMode,
  GridSyncOptions,
  GridWorkspaceTemplate,
  LivePaperClosedTrade,
  RenkoBrickMode,
  ReplayTradeContext,
  RightDrawerTab,
} from './types/trading';
import {
  closePaperPosition,
  createDefaultPaperAccount,
  evaluatePaperTriggers,
  getExitPrice,
  getFillPrice,
  loadLivePaperAccount,
  loadPaperSoundEnabled,
  openPaperMarketOrder,
  partialClosePaperPosition,
  placePaperLimitOrder,
  placePaperOcoPair,
  playPaperTriggerSound,
  saveLivePaperAccount,
  savePaperSoundEnabled,
  setPositionBreakeven,
  setPositionTrailingStop,
  unlockPaperAudio,
  updatePendingLimitPrice,
  type PaperPriceTick,
} from './utils/paperTrading';

type StudioLayout = 'dock' | 'split' | 'chart' | 'editor';
type DockTab = 'tester' | 'editor' | 'paper';

interface ChartTab {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  exchange: CcxtExchangeId;
}

const CHART_TABS_KEY = 'pinebench.tabs.v1';

const EMPTY_PLOTS: PlotSeries[] = [];
const EMPTY_HLINES: HLineDef[] = [];
const EMPTY_PLOT_SHAPES: PlotShapeDef[] = [];
const EMPTY_BG_COLORS: BgColorEvent[] = [];
const EMPTY_TRADES: TradeRecord[] = [];
const EMPTY_DRAWINGS: ChartDrawing[] = [];
const EMPTY_INDICATOR_CHIPS: QuickIndicatorChip[] = [];

const DEFAULT_CHART_TABS: ChartTab[] = [
  { id: 'tab-btc', symbol: 'BTC/USDT', timeframe: '15m', exchange: 'binance' },
  { id: 'tab-eth', symbol: 'ETH/USDT', timeframe: '1h', exchange: 'binance' },
];

function loadChartTabs(): ChartTab[] {
  try {
    const raw = window.localStorage.getItem(CHART_TABS_KEY);
    if (!raw) return DEFAULT_CHART_TABS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(0, 8) as ChartTab[];
    }
    return DEFAULT_CHART_TABS;
  } catch {
    return DEFAULT_CHART_TABS;
  }
}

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

const FAVORITE_TOOLS_STORAGE_KEY = 'pinebench.favoriteTools.v1';

function loadFavoriteTools(): DrawingTool[] {
  try {
    const raw = window.localStorage.getItem(FAVORITE_TOOLS_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITE_TOOLS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_FAVORITE_TOOLS;
    const valid = parsed.filter(
      (id): id is DrawingTool =>
        typeof id === 'string' && id !== 'crosshair' && id in DRAWING_TOOL_MAP
    );
    return Array.from(new Set(valid));
  } catch {
    return DEFAULT_FAVORITE_TOOLS;
  }
}

const SHOW_FAVORITE_BAR_STORAGE_KEY = 'pinebench.showFavoriteBar.v1';

function loadShowFavoriteBar(): boolean {
  try {
    const raw = window.localStorage.getItem(SHOW_FAVORITE_BAR_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

const GRID_STORAGE_KEY = 'pinebench.gridLayout.v1';

interface SavedGridState {
  mode: GridLayoutMode;
  sync: GridSyncOptions;
  panes: ChartPaneConfig[];
}

function defaultSplitPanes(symbol: string, exchange: CcxtExchangeId, baseTf: Timeframe): ChartPaneConfig[] {
  const presets: Timeframe[] = [baseTf, '1h', '4h', '1d'];
  // Avoid duplicating baseTf in the secondary panes
  const uniqueTfs: Timeframe[] = [];
  for (const tf of [baseTf, '15m', '1h', '4h', '1d'] as Timeframe[]) {
    if (!uniqueTfs.includes(tf)) uniqueTfs.push(tf);
    if (uniqueTfs.length === 4) break;
  }
  return (presets.length === 4 ? uniqueTfs : presets).map((tf, i) => ({
    id: `pane-${i}`,
    symbol,
    exchange,
    interval: tf,
    chartType: 'candles',
    renkoBrickMode: 'atr',
    renkoBrickSize: 0,
  }));
}

function loadGridState(): SavedGridState {
  const fallback: SavedGridState = {
    mode: '1x1',
    sync: { crosshair: true, symbol: true, interval: false, chartType: false, drawings: true },
    panes: defaultSplitPanes('BTC/USDT', 'binance', '15m'),
  };
  try {
    const raw = window.localStorage.getItem(GRID_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const validModes: GridLayoutMode[] = ['1x1', '1x2', '2x1', '2x2'];
    const mode: GridLayoutMode = validModes.includes(parsed.mode) ? parsed.mode : '1x1';
    const sync: GridSyncOptions = {
      crosshair: parsed.sync?.crosshair !== false,
      symbol: parsed.sync?.symbol !== false,
      interval: Boolean(parsed.sync?.interval),
      chartType: Boolean(parsed.sync?.chartType),
      drawings: parsed.sync?.drawings !== false,
    };
    const panes = Array.isArray(parsed.panes) && parsed.panes.length >= 4 ? parsed.panes : fallback.panes;
    return { mode, sync, panes };
  } catch {
    return fallback;
  }
}

const FooterClock: React.FC<{ timezone: string }> = React.memo(({ timezone }) => {
  const [text, setText] = useState<string>(() => formatTimezoneClock(new Date(), timezone));

  useEffect(() => {
    const tick = () => setText(formatTimezoneClock(new Date(), timezone));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [timezone]);

  return <span className="text-[#111113] dark:text-[#e4e4e7] font-semibold">{text}</span>;
});

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [layout, setLayout] = useState<StudioLayout>('dock');
  const [dockTab, setDockTab] = useState<DockTab>('tester');
  const [dockHeight, setDockHeight] = useState<number>(290);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(true);
  const [rightDrawer, setRightDrawer] = useState<RightDrawerTab>(null);
  const showWatchlist = rightDrawer === 'watchlist';
  const [initialGrid] = useState<SavedGridState>(() => loadGridState());
  const [gridMode, setGridMode] = useState<GridLayoutMode>(initialGrid.mode);
  const [gridSync, setGridSync] = useState<GridSyncOptions>(initialGrid.sync);
  const [gridPanes, setGridPanes] = useState<ChartPaneConfig[]>(initialGrid.panes);
  const [focusedPaneId, setFocusedPaneId] = useState<string>('pane-0');
  const [maximizedPaneId, setMaximizedPaneId] = useState<string | null>(null);
  const [chartType, setChartType] = useState<ChartType>(initialGrid.panes[0]?.chartType ?? 'candles');
  const [renkoBrickMode, setRenkoBrickMode] = useState<RenkoBrickMode>(initialGrid.panes[0]?.renkoBrickMode ?? 'atr');
  const [renkoBrickSize, setRenkoBrickSize] = useState<number>(initialGrid.panes[0]?.renkoBrickSize ?? 0);
  const [alerts, setAlerts] = useState<AlertRule[]>(() => loadAlerts());
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>(() => loadAlertLogs());
  const [alertPrefill, setAlertPrefill] = useState<AlertDraftPrefill | null>(null);
  const [focusedDrawingId, setFocusedDrawingId] = useState<string | null>(null);
  const [editingTreeDrawing, setEditingTreeDrawing] = useState<ChartDrawing | null>(null);
  const [favoriteTools, setFavoriteTools] = useState<DrawingTool[]>(() => loadFavoriteTools());
  const [showFavoriteBar, setShowFavoriteBar] = useState<boolean>(() => loadShowFavoriteBar());
  useEffect(() => {
    try {
      window.localStorage.setItem(SHOW_FAVORITE_BAR_STORAGE_KEY, showFavoriteBar ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [showFavoriteBar]);
  const [chartTabs, setChartTabs] = useState<ChartTab[]>(() => loadChartTabs());
  const [activeTabId, setActiveTabId] = useState<string>(() => loadChartTabs()[0].id);
  const [symbolSearchMode, setSymbolSearchMode] = useState<'switch' | 'new-tab' | null>(null);
  const [showLayoutMenu, setShowLayoutMenu] = useState(false);
  const layoutMenuRef = useRef<HTMLDivElement>(null);
  const [activeQuickRange, setActiveQuickRange] = useState<string>('ALL');
  const [timezone, setTimezone] = useState<string>(() => loadSavedTimezone());
  const [showTimezoneModal, setShowTimezoneModal] = useState<boolean>(false);

  const handleSelectTimezone = useCallback((tzId: string) => {
    setTimezone(tzId);
    saveTimezone(tzId);
  }, []);

  // Saved strategies (localStorage) — Pine Editor opens empty by default
  const [strategies, setStrategies] = useState<SavedStrategy[]>(() => loadSavedStrategies());
  const [activeId, setActiveId] = useState<string>('');

  const activeStrategy = useMemo(
    () => (activeId ? strategies.find((s) => s.id === activeId) ?? null : null),
    [strategies, activeId]
  );

  const customIndicators = useMemo(
    () => strategies.filter((s) => !s.builtIn && s.category === 'Indicator'),
    [strategies]
  );

  const customStrategies = useMemo(
    () => strategies.filter((s) => !s.builtIn && s.category !== 'Indicator'),
    [strategies]
  );

  const builtinStrategies = useMemo(
    () => strategies.filter((s) => s.builtIn),
    [strategies]
  );

  // Editor state (starts empty by default)
  const [code, setCode] = useState<string>('');
  const [appliedCode, setAppliedCode] = useState<string>('');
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
  const [paperTicketPreset, setPaperTicketPreset] = useState<PaperTicketPreset | null>(null);
  const [paperAccount, setPaperAccount] = useState<LivePaperAccount>(() => loadLivePaperAccount());
  const paperAccountRef = useRef(paperAccount);
  paperAccountRef.current = paperAccount;
  const [paperSoundEnabled, setPaperSoundEnabled] = useState<boolean>(() => loadPaperSoundEnabled());
  const paperSoundEnabledRef = useRef(paperSoundEnabled);
  paperSoundEnabledRef.current = paperSoundEnabled;

  // Trade Journal & P&L Calendar state (metadata persisted in localStorage)
  const [showJournal, setShowJournal] = useState<boolean>(false);
  const [domSplitHalf, setDomSplitHalf] = useState<boolean>(true);
  const [journalMeta, setJournalMeta] = useState<JournalMetaMap>(() => loadJournalMetaMap());
  useEffect(() => {
    saveJournalMetaMap(journalMeta);
  }, [journalMeta]);
  const handleSaveJournalDayMeta = useCallback(
    (dateKey: string, patch: Partial<Omit<JournalDayMeta, 'date' | 'updatedAt'>>) => {
      setJournalMeta((prev) => {
        const existing: JournalDayMeta = prev[dateKey] ?? {
          date: dateKey,
          rating: null,
          marketBias: '',
          dailyNotes: '',
          updatedAt: Date.now(),
        };
        return {
          ...prev,
          [dateKey]: {
            ...existing,
            ...patch,
            date: dateKey,
            updatedAt: Date.now(),
          },
        };
      });
    },
    []
  );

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
  const [indicatorsMenuTab, setIndicatorsMenuTab] = useState<'indicators' | 'strategies'>('indicators');
  const [indicatorSearch, setIndicatorSearch] = useState('');
  const [strategySearch, setStrategySearch] = useState('');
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
  const [strategyOnChart, setStrategyOnChart] = useState(false);
  const [strategyVisible, setStrategyVisible] = useState(true);

  // Multi-pair Backtest Workspace state
  const [showWorkspace, setShowWorkspace] = useState(false);

  // Market Scanner, Hotkeys, Historical Data Download & Journal Trade Replay state
  const [showScanner, setShowScanner] = useState(false);
  const [showHotkeys, setShowHotkeys] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [hotkeysEnabled, setHotkeysEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('pinebench.hotkeys_enabled.v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [replayTrade, setReplayTrade] = useState<ReplayTradeContext | null>(null);

  // Resizable Split-Grid Ratios & Saved Templates
  const [splitRatioX, setSplitRatioX] = useState<number>(() => {
    try {
      const n = Number(window.localStorage.getItem('pinebench.grid_split_x.v1'));
      return Number.isFinite(n) && n >= 0.25 && n <= 0.75 ? n : 0.5;
    } catch {
      return 0.5;
    }
  });
  const [splitRatioY, setSplitRatioY] = useState<number>(() => {
    try {
      const n = Number(window.localStorage.getItem('pinebench.grid_split_y.v1'));
      return Number.isFinite(n) && n >= 0.25 && n <= 0.75 ? n : 0.5;
    } catch {
      return 0.5;
    }
  });
  const [gridTemplates, setGridTemplates] = useState<GridWorkspaceTemplate[]>(() => {
    try {
      const raw = window.localStorage.getItem('pinebench.grid_templates.v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [chartTemplates, setChartTemplates] = useState<ChartTemplate[]>(() => {
    try {
      const raw = window.localStorage.getItem('pinebench.chart_templates.v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [showTableView, setShowTableView] = useState(false);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const splitDragRef = useRef<{ axis: 'x' | 'y' | null }>({ axis: null });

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
  const [newScriptType, setNewScriptType] = useState<'indicator' | 'strategy' | null>(null);
  const [newScriptNameDraft, setNewScriptNameDraft] = useState('');
  const [draftScriptMeta, setDraftScriptMeta] = useState<{
    name: string;
    type: 'indicator' | 'strategy';
  } | null>(null);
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
    if (activeId) {
      saveActiveStrategyId(activeId);
    }
  }, [activeId]);

  // Clear Pine Script Editor when closed/collapsed
  const isEditorPanelOpen =
    layout === 'split' ||
    layout === 'editor' ||
    (layout === 'dock' && !dockCollapsed);
  const prevEditorOpenRef = useRef(isEditorPanelOpen);
  useEffect(() => {
    if (prevEditorOpenRef.current && !isEditorPanelOpen) {
      setActiveId('');
      setDraftScriptMeta(null);
      setCode('');
      setInputOverrides({});
    }
    prevEditorOpenRef.current = isEditorPanelOpen;
  }, [isEditorPanelOpen]);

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

  useEffect(() => {
    try {
      window.localStorage.setItem(CHART_TABS_KEY, JSON.stringify(chartTabs));
    } catch {
      // ignore storage quota errors
    }
  }, [chartTabs]);

  // Close Indicators, Timeframe & Layout dropdowns on outside click
  useEffect(() => {
    if (!showIndicatorsMenu && !showTimeframeMenu && !showLayoutMenu) return;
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
      if (
        showLayoutMenu &&
        layoutMenuRef.current &&
        !layoutMenuRef.current.contains(e.target as Node)
      ) {
        setShowLayoutMenu(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [showIndicatorsMenu, showTimeframeMenu, showLayoutMenu]);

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

  const applyPaperAccountUpdate = useCallback(
    (updater: (prev: LivePaperAccount) => LivePaperAccount) => {
      const next = updater(paperAccountRef.current);
      paperAccountRef.current = next;
      setPaperAccount(next);
      return next;
    },
    []
  );

  const runPaperTriggerCheck = useCallback(
    (livePrices: Record<string, number | PaperPriceTick>) => {
      const check = evaluatePaperTriggers(paperAccountRef.current, livePrices);
      if (check.changed) {
        paperAccountRef.current = check.account;
        setPaperAccount(check.account);
        if (check.events.length > 0) {
          showToast('success', check.events[0]);
        }
        if (paperSoundEnabledRef.current && check.triggeredReasons.length > 0) {
          playPaperTriggerSound(check.triggeredReasons[0]);
        }
      }
      return check;
    },
    [showToast]
  );

  // Load historical market data via CCXT (crypto pairs) or Yahoo (equities) with fallback
  const loadReqIdRef = useRef(0);
  const loadSymbol = useCallback(
    async (
      sym: string,
      tf: Timeframe,
      rng: DateRange,
      exId: CcxtExchangeId = exchange
    ) => {
      const clean = sym.trim().toUpperCase();
      if (!clean) return;
      const reqId = ++loadReqIdRef.current;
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
        if (reqId !== loadReqIdRef.current) return;
        setDataset(next);
        setSymbolInput(next.symbol);
        if (next.bars.length > 0) {
          lastPriceRef.current = next.bars[next.bars.length - 1].close;
        }
      } finally {
        if (reqId === loadReqIdRef.current) {
          setLoadingData(false);
        }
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

      // Check resting limit orders & SL/TP triggers against live price tick (last + bid/ask)
      const tickPayload: PaperPriceTick = {
        price: snap.last,
        bid: snap.bid,
        ask: snap.ask,
      };
      const liveMap: Record<string, PaperPriceTick> = {
        [`${exchange}:${snap.symbol}`]: tickPayload,
        [`${exchange}:${dataset.symbol}`]: tickPayload,
      };
      runPaperTriggerCheck(liveMap);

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
          const nextBars = bars.length >= 10000 ? [...bars.slice(-9999), nextBar] : [...bars, nextBar];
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

      // Re-sync tail OHLCV from exchange right after a candle closes without overwriting loaded history
      if (rolledOver && !cancelled) {
        fetchMarketDataset(dataset.symbol, dataset.interval, range, exchange, undefined, 200).then((fresh) => {
          if (cancelled || fresh.source !== 'ccxt' || fresh.bars.length === 0) return;
          setDataset((prev) => {
            if (prev.source !== 'ccxt' || prev.symbol !== fresh.symbol || prev.interval !== fresh.interval) {
              return prev;
            }
            if (prev.bars.length <= fresh.bars.length) {
              return fresh;
            }
            const firstFreshTime = fresh.bars[0].time;
            const keptHead = prev.bars.filter((b) => b.time < firstFreshTime);
            const merged = [...keptHead, ...fresh.bars];
            return {
              ...prev,
              bars: merged.length > 10000 ? merged.slice(-10000) : merged,
            };
          });
        });
      }
    };

    pollTick();
    const timer = window.setInterval(pollTick, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [liveTickEnabled, replayActive, isHistoricalWindow, dataset.source, dataset.symbol, dataset.interval, exchange, range, runPaperTriggerCheck]);

  // Periodic live watchlist batch tickers for crypto, Forex, Futures, and Equities
  useEffect(() => {
    if (!showWatchlist || !liveTickEnabled) return;
    let cancelled = false;
    let tickCount = 0;

    const pollCrypto = async () => {
      const batch = await fetchCcxtWatchlistTickers(exchange, CRYPTO_WATCHLIST_SYMBOLS);
      if (!cancelled && Object.keys(batch).length > 0) {
        setLiveTickers((prev) => ({ ...prev, ...batch }));
      }
    };

    const pollYahoo = async () => {
      const batch = await fetchYahooWatchlistTickers(NON_CRYPTO_WATCHLIST_SYMBOLS);
      if (!cancelled && Object.keys(batch).length > 0) {
        setLiveTickers((prev) => ({ ...prev, ...batch }));
      }
    };

    void pollCrypto();
    void pollYahoo();
    const timer = window.setInterval(() => {
      tickCount += 1;
      void pollCrypto();
      if (tickCount % 2 === 0) {
        void pollYahoo();
      }
    }, 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [exchange, showWatchlist, liveTickEnabled]);

  // Background ticker poller for open live paper positions / pending orders on non-active symbols
  useEffect(() => {
    const ccxtTracked = new Map<CcxtExchangeId, Set<string>>();
    const yahooTracked = new Map<string, Set<CcxtExchangeId>>();

    const trackItem = (sym: string, exId: CcxtExchangeId) => {
      if (sym === dataset.symbol && exId === exchange) return;
      if (isCryptoPair(sym)) {
        if (!ccxtTracked.has(exId)) ccxtTracked.set(exId, new Set());
        ccxtTracked.get(exId)!.add(sym);
      } else {
        if (!yahooTracked.has(sym)) yahooTracked.set(sym, new Set());
        yahooTracked.get(sym)!.add(exId);
      }
    };

    for (const p of paperAccount.positions) {
      trackItem(p.symbol, p.exchange);
    }
    for (const o of paperAccount.pendingOrders) {
      trackItem(o.symbol, o.exchange);
    }
    if (ccxtTracked.size === 0 && yahooTracked.size === 0) return;

    let cancelled = false;
    const pollExtra = async () => {
      const updates: Record<string, PaperPriceTick> = {};
      for (const [exId, symSet] of ccxtTracked.entries()) {
        const batch = await fetchCcxtWatchlistTickers(exId, Array.from(symSet));
        for (const [sym, snap] of Object.entries(batch)) {
          if (snap && Number.isFinite(snap.last) && snap.last > 0) {
            updates[`${exId}:${sym}`] = {
              price: snap.last,
              bid: snap.bid,
              ask: snap.ask,
            };
          }
        }
      }
      if (yahooTracked.size > 0) {
        const yahooBatch = await fetchYahooWatchlistTickers(Array.from(yahooTracked.keys()));
        for (const [sym, snap] of Object.entries(yahooBatch)) {
          if (snap && Number.isFinite(snap.last) && snap.last > 0) {
            const exSet = yahooTracked.get(sym);
            if (!exSet) continue;
            for (const exId of exSet) {
              updates[`${exId}:${sym}`] = {
                price: snap.last,
                bid: snap.bid,
                ask: snap.ask,
              };
            }
          }
        }
      }
      if (cancelled || Object.keys(updates).length === 0) return;
      const flatPrices: Record<string, number> = {};
      for (const [k, v] of Object.entries(updates)) {
        flatPrices[k] = v.price;
      }
      setExtraPaperPrices((prev) => ({ ...prev, ...flatPrices }));
      runPaperTriggerCheck(updates);
    };

    void pollExtra();
    const timer = window.setInterval(() => void pollExtra(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [paperAccount.positions, paperAccount.pendingOrders, dataset.symbol, exchange, runPaperTriggerCheck]);

  // Evaluate SL/TP & limit orders against active dataset bars (catches non-CCXT assets, paused live ticks, and post-entry candle wicks after OHLCV sync)
  useEffect(() => {
    if (replayActive || isHistoricalWindow || dataset.bars.length === 0) return;
    const acct = paperAccountRef.current;
    const hasMatch =
      acct.positions.some((p) => p.symbol === dataset.symbol && p.exchange === exchange) ||
      acct.pendingOrders.some((o) => o.symbol === dataset.symbol && o.exchange === exchange);
    if (!hasMatch) return;

    const tailStart = Math.max(0, dataset.bars.length - 2);
    for (let i = tailStart; i < dataset.bars.length; i++) {
      const b = dataset.bars[i];
      if (!b || !Number.isFinite(b.close) || b.close <= 0) continue;
      const key = `${exchange}:${dataset.symbol}`;
      runPaperTriggerCheck({
        [key]: {
          price: b.close,
          low: b.low,
          high: b.high,
          barStartMs: b.time * 1000,
        },
      });
    }
  }, [dataset.bars, dataset.symbol, exchange, replayActive, isHistoricalWindow, runPaperTriggerCheck]);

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

  // Evaluate SL/TP & limit orders when stepping forward during Bar Replay
  const prevReplayIdxRef = useRef<number>(replayIndex);
  useEffect(() => {
    if (!replayActive) {
      prevReplayIdxRef.current = replayIndex;
      return;
    }
    const prevIdx = prevReplayIdxRef.current;
    prevReplayIdxRef.current = replayIndex;
    if (replayIndex <= prevIdx || backtestRangeBars.length === 0) return;

    const from = Math.max(0, prevIdx);
    const to = Math.min(backtestRangeBars.length, replayIndex);
    const key = `${exchange}:${dataset.symbol}`;
    for (let i = from; i < to; i++) {
      const b = backtestRangeBars[i];
      if (!b) continue;
      runPaperTriggerCheck({
        [key]: {
          price: b.close,
          low: b.low,
          high: b.high,
          barRangeAfterEntry: true,
        },
      });
    }
  }, [replayActive, replayIndex, backtestRangeBars, dataset.symbol, exchange, runPaperTriggerCheck]);

  // Avoid re-running the full Pine interpreter over 5,000 bars on every 2-second intra-bar price tick.
  // Re-evaluate only when bar count, boundary timestamps, replay step, code, interval, or inputs change.
  const backtestBarSig = `${dataset.symbol}:${dataset.interval}:${visibleBars.length}:${visibleBars[0]?.time ?? 0}:${visibleBars[visibleBars.length - 1]?.time ?? 0}`;
  const backtestBarsRef = useRef<{ sig: string; bars: typeof visibleBars }>({ sig: '', bars: [] });
  if (backtestBarsRef.current.sig !== backtestBarSig) {
    backtestBarsRef.current = { sig: backtestBarSig, bars: visibleBars };
  }
  const backtestBars = backtestBarsRef.current.bars;

  // Execute Pine Script backtest only when a strategy is active on chart or the editor/tester is open
  const isStrategyNeeded =
    Boolean(appliedCode.trim()) &&
    (strategyOnChart || isEditorPanelOpen);
  const backtestResult: BacktestResult = useMemo(() => {
    if (!isStrategyNeeded) {
      return runPineBacktest('', [], dataset.interval, inputOverrides);
    }
    return runPineBacktest(appliedCode, backtestBars, dataset.interval, inputOverrides);
  }, [isStrategyNeeded, appliedCode, backtestBars, dataset.interval, inputOverrides]);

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

  const activeSymbolPendingOrders = useMemo(
    () =>
      paperAccount.pendingOrders.filter(
        (o) => o.symbol === dataset.symbol && o.exchange === exchange
      ),
    [paperAccount.pendingOrders, dataset.symbol, exchange]
  );

  const handleUpdatePaperPositionSlTp = useCallback(
    (positionId: number, stopLoss?: number, takeProfit?: number): boolean => {
      unlockPaperAudio();
      const next = applyPaperAccountUpdate((prev) => ({
        ...prev,
        positions: prev.positions.map((p) =>
          p.id === positionId ? { ...p, stopLoss, takeProfit } : p
        ),
      }));
      const pos = next.positions.find((p) => p.id === positionId);
      if (pos) {
        const isCurrent = pos.symbol === dataset.symbol && pos.exchange === exchange;
        const barPx = dataset.bars.length > 0 ? dataset.bars[dataset.bars.length - 1].close : 0;
        const curPx = isCurrent
          ? activeTicker?.last && activeTicker.last > 0
            ? activeTicker.last
            : barPx
          : 0;
        if (curPx > 0) {
          const check = runPaperTriggerCheck({
            [`${pos.exchange}:${pos.symbol}`]: {
              price: curPx,
              bid: isCurrent ? activeTicker?.bid : undefined,
              ask: isCurrent ? activeTicker?.ask : undefined,
            },
          });
          return check.changed;
        }
      }
      return false;
    },
    [applyPaperAccountUpdate, runPaperTriggerCheck, dataset.symbol, dataset.bars, exchange, activeTicker]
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
      triggerKind?: 'limit' | 'stop';
      sizeUsd: number;
      leverage?: number;
      limitPrice?: number;
      ocoLimitPrice?: number;
      stopLoss?: number;
      takeProfit?: number;
      setupTags?: string[];
      note?: string;
    }) => {
      unlockPaperAudio();
      const lev = opts.leverage ?? 1;
      if (opts.orderType === 'limit') {
        if (opts.ocoLimitPrice && opts.ocoLimitPrice > 0) {
          const res = placePaperOcoPair(paperAccountRef.current, {
            symbol: dataset.symbol,
            exchange,
            side: opts.side,
            primaryLimitPrice: opts.limitPrice ?? 0,
            secondaryLimitPrice: opts.ocoLimitPrice,
            sizeUsd: opts.sizeUsd,
            leverage: lev,
            stopLoss: opts.stopLoss,
            takeProfit: opts.takeProfit,
            note: opts.note,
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
            `OCO ${opts.side.toUpperCase()} pair (${lev}x) placed on ${getDisplaySymbol(dataset.symbol)}`
          );
          return;
        }
        const res = placePaperLimitOrder(paperAccountRef.current, {
          symbol: dataset.symbol,
          exchange,
          side: opts.side,
          triggerKind: opts.triggerKind ?? 'limit',
          limitPrice: opts.limitPrice ?? 0,
          sizeUsd: opts.sizeUsd,
          leverage: lev,
          stopLoss: opts.stopLoss,
          takeProfit: opts.takeProfit,
          setupTags: opts.setupTags,
          note: opts.note,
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
        const kindLabel = opts.triggerKind === 'stop' ? 'Stop' : 'Limit';
        showToast(
          'success',
          `${kindLabel} ${opts.side.toUpperCase()} (${lev}x) placed on ${getDisplaySymbol(dataset.symbol)} @ ${opts.limitPrice}`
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
        leverage: lev,
        stopLoss: opts.stopLoss,
        takeProfit: opts.takeProfit,
        setupTags: opts.setupTags,
        note: opts.note,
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
        `${res.closed ? 'Reversed' : 'Opened'} ${opts.side.toUpperCase()} (${lev}x) ${dataset.symbol} @ ${fillPrice}`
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

  const handlePartialCloseLivePaperPosition = useCallback(
    (positionId: number, fraction: number) => {
      unlockPaperAudio();
      const target = paperAccountRef.current.positions.find((p) => p.id === positionId);
      if (!target) return;
      const isCurrent = target.symbol === dataset.symbol && target.exchange === exchange;
      const fallback = getPaperPrice(target.symbol, target.exchange) || target.entryPrice;
      const exitPx = isCurrent
        ? getExitPrice(target.side, activeTicker, fallback)
        : fallback;
      const res = partialClosePaperPosition(
        paperAccountRef.current,
        positionId,
        fraction,
        exitPx,
        'Partial TP'
      );
      if (!res.closed) return;
      paperAccountRef.current = res.account;
      setPaperAccount(res.account);
      if (paperSoundEnabledRef.current && res.closed.netPnl > 0) {
        playPaperTriggerSound('TP');
      }
      const sign = res.closed.netPnl >= 0 ? '+' : '';
      showToast(
        res.closed.netPnl >= 0 ? 'success' : 'info',
        `Scaled out ${Math.round(fraction * 100)}% ${res.closed.symbol} @ ${exitPx} · ${sign}$${res.closed.netPnl.toFixed(2)}`
      );
    },
    [dataset.symbol, exchange, activeTicker, getPaperPrice, showToast]
  );

  const handleSetPaperPositionBreakeven = useCallback(
    (positionId: number) => {
      unlockPaperAudio();
      const target = paperAccountRef.current.positions.find((p) => p.id === positionId);
      if (!target) return;
      const curPx = getPaperPrice(target.symbol, target.exchange) || target.entryPrice;
      const res = setPositionBreakeven(paperAccountRef.current, positionId, curPx);
      if (res.error) {
        showToast('error', res.error);
        return;
      }
      paperAccountRef.current = res.account;
      setPaperAccount(res.account);
      showToast('success', `Stop moved to fee-offset breakeven (${res.stopLoss})`);
    },
    [getPaperPrice, showToast]
  );

  const handleSetPaperPositionTrailing = useCallback(
    (
      positionId: number,
      config: { mode: 'pct' | 'price'; distance: number; active: boolean } | null
    ) => {
      unlockPaperAudio();
      const target = paperAccountRef.current.positions.find((p) => p.id === positionId);
      if (!target) return;
      const curPx = getPaperPrice(target.symbol, target.exchange) || target.entryPrice;
      const res = setPositionTrailingStop(paperAccountRef.current, positionId, config, curPx);
      paperAccountRef.current = res.account;
      setPaperAccount(res.account);
      showToast(
        'info',
        config?.active
          ? `Trailing SL enabled (${config.distance}${config.mode === 'pct' ? '%' : '$'})`
          : 'Trailing SL disabled'
      );
    },
    [getPaperPrice, showToast]
  );

  const handleUpdatePendingLimitPrice = useCallback(
    (orderId: number, limitPrice: number) => {
      unlockPaperAudio();
      const res = updatePendingLimitPrice(paperAccountRef.current, orderId, limitPrice);
      if (!res.order) return;
      paperAccountRef.current = res.account;
      setPaperAccount(res.account);
      showToast('info', `Limit order moved to ${res.order.limitPrice}`);
      const isCurrent = res.order.symbol === dataset.symbol && res.order.exchange === exchange;
      const barPx = dataset.bars.length > 0 ? dataset.bars[dataset.bars.length - 1].close : 0;
      const curPx = isCurrent
        ? activeTicker?.last && activeTicker.last > 0
          ? activeTicker.last
          : barPx
        : getPaperPrice(res.order.symbol, res.order.exchange);
      if (curPx > 0) {
        runPaperTriggerCheck({
          [`${res.order.exchange}:${res.order.symbol}`]: {
            price: curPx,
            bid: isCurrent ? activeTicker?.bid : undefined,
            ask: isCurrent ? activeTicker?.ask : undefined,
          },
        });
      }
    },
    [dataset.symbol, dataset.bars, exchange, activeTicker, getPaperPrice, runPaperTriggerCheck, showToast]
  );

  const handleCancelPendingOrder = useCallback(
    (orderId: number) => {
      applyPaperAccountUpdate((prev) => ({
        ...prev,
        pendingOrders: prev.pendingOrders.filter((o) => o.id !== orderId),
      }));
      showToast('info', 'Canceled limit order');
    },
    [applyPaperAccountUpdate, showToast]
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

  const isDirty = activeStrategy
    ? code !== activeStrategy.code
    : code.trim().length > 0;

  const handleRunBacktest = useCallback(() => {
    if (!code || code.trim().length === 0) {
      showToast('error', 'Pine Editor is empty. Write a script or select a strategy first.');
      return;
    }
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
      setDraftScriptMeta(null);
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

  const handleEditScript = useCallback(
    (id: string) => {
      handleSelectStrategy(id);
      setConfirmDeleteScriptId(null);
      setShowIndicatorsMenu(false);
      setShowWorkspace(false);
      setShowJournal(false);
      setShowScanner(false);
      if (layout === 'dock') {
        setDockTab('editor');
        setDockCollapsed(false);
      } else if (layout === 'chart') {
        setLayout('dock');
        setDockTab('editor');
        setDockCollapsed(false);
      }
    },
    [handleSelectStrategy, layout]
  );

  const handleSaveCurrent = useCallback(() => {
    if (!code || code.trim().length === 0) {
      showToast('error', 'Cannot save an empty script');
      return;
    }
    if (!activeStrategy && draftScriptMeta) {
      const hasIndDecl = /(?:^|\n)\s*indicator\s*\(/.test(code);
      const hasStratDecl = /(?:^|\n)\s*strategy\s*\(/.test(code);
      const isInd = hasIndDecl && !hasStratDecl
        ? true
        : hasStratDecl
          ? false
          : draftScriptMeta.type === 'indicator';
      const newId = `${isInd ? 'ind' : 'custom'}-${Date.now()}`;
      const created: SavedStrategy = {
        id: newId,
        name: draftScriptMeta.name,
        description: isInd ? 'Custom Pine Script v6 indicator.' : 'Custom Pine Script v6 trading strategy.',
        category: isInd ? 'Indicator' : 'Custom',
        code,
        builtIn: false,
        updatedAt: Date.now(),
        defaultSymbol: dataset.symbol,
      };
      setStrategies((prev) => [created, ...prev]);
      setActiveId(newId);
      setDraftScriptMeta(null);
      setAppliedCode(code);
      showToast('success', `Saved "${draftScriptMeta.name}"`);
      return;
    }
    if (!activeStrategy || activeStrategy.builtIn) {
      const isIndCode = /(?:^|\n)\s*indicator\s*\(/.test(code) && !/(?:^|\n)\s*strategy\s*\(/.test(code);
      setSaveNameDraft(
        activeStrategy
          ? `${activeStrategy.name} Copy`
          : isIndCode
            ? 'Custom Indicator'
            : 'Custom Strategy'
      );
      setShowSaveDialog(true);
      return;
    }
    setStrategies((prev) =>
      prev.map((s) => (s.id === activeStrategy.id ? { ...s, code, updatedAt: Date.now() } : s))
    );
    setAppliedCode(code);
    showToast('success', `Saved "${activeStrategy.name}"`);
  }, [activeStrategy, draftScriptMeta, code, dataset.symbol, showToast]);

  const handleConfirmSaveAs = () => {
    const cleanName = saveNameDraft.trim();
    if (!cleanName || !code || code.trim().length === 0) return;
    const isInd = /(?:^|\n)\s*indicator\s*\(/.test(code) && !/(?:^|\n)\s*strategy\s*\(/.test(code);
    const newId = `${isInd ? 'ind' : 'custom'}-${Date.now()}`;
    const created: SavedStrategy = {
      id: newId,
      name: cleanName,
      description: isInd ? 'Custom Pine Script v6 indicator.' : 'Custom Pine Script v6 trading strategy.',
      category: isInd ? 'Indicator' : 'Custom',
      code,
      builtIn: false,
      updatedAt: Date.now(),
      defaultSymbol: dataset.symbol,
    };
    setStrategies((prev) => [created, ...prev]);
    setActiveId(newId);
    setDraftScriptMeta(null);
    setAppliedCode(code);
    setShowSaveDialog(false);
    setSaveNameDraft('');
    showToast('success', `Saved "${cleanName}"`);
  };

  const handleNewStrategy = useCallback(() => {
    const count = strategies.filter((s) => !s.builtIn && s.category !== 'Indicator').length + 1;
    setNewScriptNameDraft(`Untitled Strategy ${count}`);
    setNewScriptType('strategy');
  }, [strategies]);

  const handleNewIndicator = useCallback(
    (_overlay = true) => {
      const count = strategies.filter((s) => !s.builtIn && s.category === 'Indicator').length + 1;
      setNewScriptNameDraft(`Untitled Indicator ${count}`);
      setNewScriptType('indicator');
    },
    [strategies]
  );

  const handleConfirmNewScript = useCallback(() => {
    const cleanName = newScriptNameDraft.trim();
    if (!cleanName || !newScriptType) return;
    const isInd = newScriptType === 'indicator';
    setActiveId('');
    setDraftScriptMeta({ name: cleanName, type: isInd ? 'indicator' : 'strategy' });
    setCode('');
    setAppliedCode('');
    setInputOverrides({});
    setStrategyOnChart(false);
    setStrategyVisible(true);
    setShowWorkspace(false);
    if (layout === 'dock') {
      setDockCollapsed(false);
      setDockTab('editor');
    }
    setNewScriptType(null);
    setNewScriptNameDraft('');
    showToast('info', `Opened draft ${isInd ? 'Indicator' : 'Strategy'}: "${cleanName}" — click Save when ready`);
  }, [newScriptNameDraft, newScriptType, layout, showToast]);

  const handleImportPine = useCallback(
    (importedCode: string, name: string) => {
      const isInd = /(?:^|\n)\s*indicator\s*\(/.test(importedCode) && !/(?:^|\n)\s*strategy\s*\(/.test(importedCode);
      setActiveId('');
      setDraftScriptMeta({ name, type: isInd ? 'indicator' : 'strategy' });
      setCode(importedCode);
      setAppliedCode(importedCode);
      setInputOverrides({});
      setStrategyOnChart(true);
      setStrategyVisible(true);
      showToast('info', `Loaded "${name}" — click Save to add to ${isInd ? 'Indicators' : 'Strategies'}`);
    },
    [showToast]
  );

  const handleDeleteStrategy = useCallback(
    (id: string) => {
      const target = strategies.find((s) => s.id === id);
      if (!target) return;
      const remaining = strategies.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        setConfirmDeleteScriptId(null);
        showToast('error', 'At least one strategy must remain in your library.');
        return;
      }
      if (target.builtIn) {
        markBuiltInStrategyDeleted(target.id);
      }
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

  const handleRestoreBuiltInStrategies = useCallback(() => {
    clearDeletedBuiltInStrategies();
    setStrategies((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const missing = BUILT_IN_STRATEGIES.filter((b) => !existingIds.has(b.id));
      if (missing.length === 0) return prev;
      return [...prev, ...missing];
    });
    showToast('success', 'Restored default built-in strategies');
  }, [showToast]);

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
      setHideDrawings(false);
      setGridPanes((panes) =>
        panes.some((p) => p.id === (drawing.paneId ?? 'pane-0') && p.hideDrawings)
          ? panes.map((p) =>
              p.id === (drawing.paneId ?? 'pane-0') ? { ...p, hideDrawings: false } : p
            )
          : panes
      );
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

  const handleReorderDrawing = useCallback(
    (id: string, direction: 'up' | 'down') => {
      setDrawingsMap((prev) => {
        const cur = [...(prev[dataset.symbol] ?? [])];
        const idx = cur.findIndex((d) => d.id === id);
        if (idx < 0) return prev;
        const swap = direction === 'up' ? idx + 1 : idx - 1;
        if (swap < 0 || swap >= cur.length) return prev;
        const tmp = cur[idx];
        cur[idx] = cur[swap];
        cur[swap] = tmp;
        return { ...prev, [dataset.symbol]: cur };
      });
    },
    [dataset.symbol]
  );

  const handleBulkUpdateDrawings = useCallback(
    (mode: 'show_all' | 'hide_all' | 'lock_all' | 'unlock_all' | 'clear_unlocked') => {
      setDrawingsMap((prev) => {
        const cur = prev[dataset.symbol] ?? [];
        if (cur.length === 0) return prev;
        pushUndo(dataset.symbol, cur);
        if (mode === 'show_all') return { ...prev, [dataset.symbol]: cur.map((d) => ({ ...d, visible: true })) };
        if (mode === 'hide_all') return { ...prev, [dataset.symbol]: cur.map((d) => ({ ...d, visible: false })) };
        if (mode === 'lock_all') return { ...prev, [dataset.symbol]: cur.map((d) => ({ ...d, locked: true })) };
        if (mode === 'unlock_all') return { ...prev, [dataset.symbol]: cur.map((d) => ({ ...d, locked: false })) };
        return { ...prev, [dataset.symbol]: cur.filter((d) => Boolean(d.locked)) };
      });
    },
    [dataset.symbol, pushUndo]
  );

  const handleAddDrawingForSymbol = useCallback(
    (sym: string, drawing: ChartDrawing) => {
      setDrawingsMap((prev) => {
        const cur = prev[sym] ?? [];
        pushUndo(sym, cur);
        return { ...prev, [sym]: [...cur, drawing] };
      });
      setHideDrawings(false);
      if (drawing.paneId) {
        setGridPanes((panes) =>
          panes.some((p) => p.id === drawing.paneId && p.hideDrawings)
            ? panes.map((p) => (p.id === drawing.paneId ? { ...p, hideDrawings: false } : p))
            : panes
        );
      }
    },
    [pushUndo]
  );

  const handleUpdateDrawingForSymbol = useCallback((sym: string, updated: ChartDrawing) => {
    setDrawingsMap((prev) => ({
      ...prev,
      [sym]: (prev[sym] ?? []).map((d) => (d.id === updated.id ? updated : d)),
    }));
  }, []);

  const handleDeleteDrawingForSymbol = useCallback(
    (sym: string, id: string) => {
      setDrawingsMap((prev) => {
        const cur = prev[sym] ?? [];
        pushUndo(sym, cur);
        return { ...prev, [sym]: cur.filter((d) => d.id !== id) };
      });
    },
    [pushUndo]
  );

  const handleDuplicateDrawingForSymbol = useCallback(
    (sym: string, src: ChartDrawing) => {
      const shiftBar = 4;
      const paneTf =
        gridPanes.find((p) => p.id === src.paneId)?.interval ?? dataset.interval;
      const dt = shiftBar * timeframeToSeconds(paneTf);
      const copy: ChartDrawing = {
        ...src,
        id: `d-${Date.now()}`,
        locked: false,
        bar1: src.bar1 + shiftBar,
        bar2: src.bar2 + shiftBar,
        bar3: src.bar3 !== undefined ? src.bar3 + shiftBar : undefined,
        time1: typeof src.time1 === 'number' ? src.time1 + dt : undefined,
        time2: typeof src.time2 === 'number' ? src.time2 + dt : undefined,
        time3: typeof src.time3 === 'number' ? src.time3 + dt : undefined,
        points: src.points?.map((p) => ({ bar: p.bar + shiftBar, price: p.price })),
        pointsTime: src.pointsTime?.map((t) => t + dt),
      };
      handleAddDrawingForSymbol(sym, copy);
    },
    [handleAddDrawingForSymbol, gridPanes, dataset.interval]
  );

  const handleDuplicateDrawing = useCallback(
    (src: ChartDrawing) => {
      const shiftBar = 4;
      const dt = shiftBar * timeframeToSeconds(dataset.interval);
      const copy: ChartDrawing = {
        ...src,
        id: `d-${Date.now()}`,
        locked: false,
        bar1: src.bar1 + shiftBar,
        bar2: src.bar2 + shiftBar,
        bar3: typeof src.bar3 === 'number' ? src.bar3 + shiftBar : src.bar3,
        time1: typeof src.time1 === 'number' ? src.time1 + dt : undefined,
        time2: typeof src.time2 === 'number' ? src.time2 + dt : undefined,
        time3: typeof src.time3 === 'number' ? src.time3 + dt : undefined,
        points: src.points ? src.points.map((p) => ({ ...p, bar: p.bar + shiftBar })) : undefined,
        pointsTime: src.pointsTime?.map((t) => t + dt),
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
    [dataset.symbol, dataset.interval, pushUndo, showToast]
  );

  const handleUndoDrawing = useCallback((targetSym?: string | unknown) => {
    const sym =
      typeof targetSym === 'string' && targetSym
        ? targetSym
        : gridMode === '1x1' || focusedPaneId === 'pane-0'
          ? dataset.symbol
          : (gridPanes.find((p) => p.id === focusedPaneId)?.symbol ?? dataset.symbol);
    const stack = undoStackRef.current[sym];
    if (!stack || stack.length === 0) return;
    const prevList = stack.pop()!;
    setDrawingsMap((m) => {
      const cur = m[sym] ?? [];
      redoStackRef.current[sym] = [...(redoStackRef.current[sym] ?? []), cur];
      return { ...m, [sym]: prevList };
    });
    setHistoryTick((t) => t + 1);
  }, [dataset.symbol, gridMode, focusedPaneId, gridPanes]);

  const handleRedoDrawing = useCallback((targetSym?: string | unknown) => {
    const sym =
      typeof targetSym === 'string' && targetSym
        ? targetSym
        : gridMode === '1x1' || focusedPaneId === 'pane-0'
          ? dataset.symbol
          : (gridPanes.find((p) => p.id === focusedPaneId)?.symbol ?? dataset.symbol);
    const stack = redoStackRef.current[sym];
    if (!stack || stack.length === 0) return;
    const nextList = stack.pop()!;
    setDrawingsMap((m) => {
      const cur = m[sym] ?? [];
      undoStackRef.current[sym] = [...(undoStackRef.current[sym] ?? []), cur];
      return { ...m, [sym]: nextList };
    });
    setHistoryTick((t) => t + 1);
  }, [dataset.symbol, gridMode, focusedPaneId, gridPanes]);

  const handleClearDrawings = useCallback((targetSym?: string | unknown) => {
    const sym =
      typeof targetSym === 'string' && targetSym
        ? targetSym
        : gridMode === '1x1' || focusedPaneId === 'pane-0'
          ? dataset.symbol
          : (gridPanes.find((p) => p.id === focusedPaneId)?.symbol ?? dataset.symbol);
    setDrawingsMap((prev) => {
      const cur = prev[sym] ?? [];
      if (!cur.length) return prev;
      pushUndo(sym, cur);
      const next = { ...prev };
      delete next[sym];
      return next;
    });
    showToast('info', `Cleared drawings on ${sym}`);
  }, [dataset.symbol, gridMode, focusedPaneId, gridPanes, pushUndo, showToast]);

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

  const handleLoadHistoricalDataset = useCallback(
    (next: HistoricalDownloadResult) => {
      setReplayPlaying(false);
      setReplayActive(false);
      setFocusedTradeId(null);
      setDataset(next);
      setSymbolInput(next.symbol);
      if (isCryptoPair(next.symbol) && next.exchange) {
        setExchange(next.exchange as CcxtExchangeId);
      }
      setIntervalState(next.actualInterval);
      setUsingCustomSince(true);
      setBacktestStartDate(next.fromDate);
      setBacktestEndDate(next.toDate);
      if (next.bars.length > 0) {
        lastPriceRef.current = next.bars[next.bars.length - 1].close;
      }
      showToast(
        'success',
        `Loaded ${next.count.toLocaleString()} bars (${next.fromDate} → ${next.toDate})`
      );
    },
    [showToast]
  );

  const handleFetchHistoricalFromDate = useCallback(
    async (startDateStr: string, startReplayAfter = false) => {
      if (!startDateStr) return;
      setLoadingData(true);
      setReplayPlaying(false);
      try {
        const next = await fetchHistoricalToPresent({
          symbol: dataset.symbol,
          exchange,
          interval: dataset.interval,
          fromDate: startDateStr,
        });
        setDataset(next);
        setUsingCustomSince(true);
        setBacktestStartDate(next.fromDate);
        if (next.bars.length > 0) {
          const lastIso = next.bars[next.bars.length - 1].date.slice(0, 10);
          setBacktestEndDate((prev) => (prev && prev < next.fromDate ? lastIso : prev));
          lastPriceRef.current = next.bars[next.bars.length - 1].close;
          if (startReplayAfter) {
            const initIdx = Math.min(Math.max(20, Math.floor(next.bars.length * 0.15)), next.bars.length);
            setReplayStartIndex(initIdx);
            setReplayIndex(initIdx);
            setReplayActive(true);
          }
        }
        showToast(
          'success',
          `Loaded ${next.count.toLocaleString()} bars (${next.fromDate} → ${next.toDate})`
        );
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : `Could not load historical candles from ${startDateStr}`
        );
      } finally {
        setLoadingData(false);
      }
    },
    [dataset.symbol, dataset.interval, exchange, showToast]
  );

  const handleExitBacktest = useCallback(
    (collapseDock = false) => {
      setReplayPlaying(false);
      setReplayActive(false);
      setReplayTrade(null);
      setFocusedTradeId(null);
      setBacktestStartDate('');
      setBacktestEndDate('');
      setActiveQuickRange('ALL');
      setLiveTickEnabled(true);
      if (usingCustomSince || isCustomEndActive) {
        setUsingCustomSince(false);
        void loadSymbol(dataset.symbol, dataset.interval, range, exchange);
      }
      if (collapseDock) {
        setDockCollapsed(true);
      }
    },
    [usingCustomSince, isCustomEndActive, loadSymbol, dataset.symbol, dataset.interval, range, exchange]
  );

  const toggleReplay = useCallback(() => {
    if (replayActive) {
      handleExitBacktest(false);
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
  }, [replayActive, handleExitBacktest, backtestRangeBars.length, replayMinIdx, layout]);

  const handleReplayJournalTrade = useCallback(
    async (trade: LivePaperClosedTrade) => {
      setShowScanner(false);
      setShowWorkspace(false);
      const ctx: ReplayTradeContext = {
        symbol: trade.symbol,
        interval: dataset.interval,
        side: trade.side,
        entryPrice: trade.entryPrice,
        exitPrice: trade.exitPrice,
        openedAt: trade.openedAt,
        closedAt: trade.closedAt,
        reason: trade.reason,
        netPnl: trade.netPnl,
      };
      setReplayTrade(ctx);

      let workingBars = backtestRangeBars;
      if (trade.symbol !== dataset.symbol || trade.exchange !== exchange) {
        setExchange(trade.exchange);
        setSymbolInput(trade.symbol);
        void loadSymbol(trade.symbol, interval, range, trade.exchange);
        try {
          const ds = await fetchMarketDataset(trade.symbol, interval, range, trade.exchange);
          if (ds.bars.length > 0) workingBars = ds.bars;
        } catch {
          // keep fallback
        }
      }
      if (workingBars.length === 0) return;

      const entrySec = Math.floor(trade.openedAt / 1000);
      let foundIdx = workingBars.findIndex((b) => b.time >= entrySec);
      if (foundIdx < 0) {
        foundIdx = Math.max(replayMinIdx, Math.floor(workingBars.length * 0.7));
      }
      const startIdx = Math.max(replayMinIdx, Math.min(workingBars.length, foundIdx - 12));
      setReplayStartIndex(startIdx);
      setReplayIndex(startIdx);
      setReplayActive(true);
      setReplayPlaying(false);
      if (layout === 'editor') setLayout('dock');
      showToast('info', `Replaying ${getDisplaySymbol(trade.symbol)} ${trade.side.toUpperCase()} trade`);
    },
    [dataset.symbol, dataset.interval, exchange, backtestRangeBars, interval, range, loadSymbol, replayMinIdx, layout, showToast]
  );

  // Save/load grid templates & persist split ratios
  useEffect(() => {
    try {
      window.localStorage.setItem('pinebench.hotkeys_enabled.v1', String(hotkeysEnabled));
    } catch {
      // ignore
    }
  }, [hotkeysEnabled]);

  useEffect(() => {
    try {
      window.localStorage.setItem('pinebench.grid_split_x.v1', String(splitRatioX));
      window.localStorage.setItem('pinebench.grid_split_y.v1', String(splitRatioY));
    } catch {
      // ignore
    }
  }, [splitRatioX, splitRatioY]);

  useEffect(() => {
    try {
      window.localStorage.setItem('pinebench.grid_templates.v1', JSON.stringify(gridTemplates));
    } catch {
      // ignore
    }
  }, [gridTemplates]);

  const handleSaveGridTemplate = useCallback(
    (name: string) => {
      const tpl: GridWorkspaceTemplate = {
        id: `gtpl-${Date.now()}`,
        name,
        mode: gridMode,
        splitRatioX,
        splitRatioY,
        sync: { ...gridSync },
        panes: gridPanes.map((p) => ({ ...p })),
        createdAt: Date.now(),
      };
      setGridTemplates((prev) => [tpl, ...prev].slice(0, 12));
      showToast('success', `Saved layout "${name}"`);
    },
    [gridMode, splitRatioX, splitRatioY, gridSync, gridPanes, showToast]
  );

  const handleLoadGridTemplate = useCallback(
    (tpl: GridWorkspaceTemplate) => {
      setGridMode(tpl.mode);
      setSplitRatioX(Math.max(0.25, Math.min(0.75, tpl.splitRatioX || 0.5)));
      setSplitRatioY(Math.max(0.25, Math.min(0.75, tpl.splitRatioY || 0.5)));
      setGridSync({ ...tpl.sync });
      setGridPanes(tpl.panes.map((p) => ({ ...p })));
      setMaximizedPaneId(null);
      showToast('info', `Loaded layout "${tpl.name}"`);
    },
    [showToast]
  );

  const handleDeleteGridTemplate = useCallback((id: string) => {
    setGridTemplates((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('pinebench.chart_templates.v1', JSON.stringify(chartTemplates));
    } catch {
      // ignore storage quota errors
    }
  }, [chartTemplates]);

  const handleSaveChartTemplate = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const tpl: ChartTemplate = {
        id: `ctpl-${Date.now()}`,
        name: clean,
        settings: { ...chartSettings },
        quickIndicators: quickIndicators.map((q) => ({ ...q, params: { ...q.params } })),
        createdAt: Date.now(),
      };
      setChartTemplates((prev) => [tpl, ...prev].slice(0, 16));
      showToast('success', `Saved chart template "${clean}"`);
    },
    [chartSettings, quickIndicators, showToast]
  );

  const handleApplyChartTemplate = useCallback(
    (id: string) => {
      const tpl = chartTemplates.find((t) => t.id === id);
      if (!tpl) return;
      setChartSettings({ ...tpl.settings });
      setQuickIndicators(tpl.quickIndicators.map((q) => ({ ...q, params: { ...q.params } })));
      showToast('info', `Applied chart template "${tpl.name}"`);
    },
    [chartTemplates, showToast]
  );

  const handleDeleteChartTemplate = useCallback((id: string) => {
    setChartTemplates((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleResetChartTemplate = useCallback(() => {
    setChartSettings(DEFAULT_CHART_SETTINGS);
    showToast('info', 'Applied default chart template');
  }, [showToast]);

  // Global keyboard shortcuts (?, Shift+B/S/F/E/1/2/3)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? '';
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setShowHotkeys((v) => !v);
        return;
      }

      if (!hotkeysEnabled || !e.shiftKey) return;
      const k = e.key.toUpperCase();
      if (k === 'B' || k === 'S') {
        e.preventDefault();
        const side: LivePaperSide = k === 'B' ? 'long' : 'short';
        const refPx = getFillPrice(side, activeTicker, lastBarPrice);
        if (!Number.isFinite(refPx) || refPx <= 0) return;
        const sizeUsd = Math.max(25, Math.round(paperAccountRef.current.cashBalance * 0.1));
        handlePlaceLivePaperOrder({ side, orderType: 'market', sizeUsd, leverage: 1 });
        return;
      }
      if (!activePaperPosition) return;
      if (k === 'F') {
        e.preventDefault();
        handleCloseLivePaperPosition(activePaperPosition.id);
      } else if (k === 'E') {
        e.preventDefault();
        handleSetPaperPositionBreakeven(activePaperPosition.id);
      } else if (e.key === '!' || e.key === '1') {
        e.preventDefault();
        handlePartialCloseLivePaperPosition(activePaperPosition.id, 0.25);
      } else if (e.key === '@' || e.key === '2') {
        e.preventDefault();
        handlePartialCloseLivePaperPosition(activePaperPosition.id, 0.5);
      } else if (e.key === '#' || e.key === '3') {
        e.preventDefault();
        handlePartialCloseLivePaperPosition(activePaperPosition.id, 0.75);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hotkeysEnabled,
    activeTicker,
    lastBarPrice,
    activePaperPosition,
    handlePlaceLivePaperOrder,
    handleCloseLivePaperPosition,
    handleSetPaperPositionBreakeven,
    handlePartialCloseLivePaperPosition,
  ]);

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

  const handleToggleFavoriteTool = useCallback((tool: DrawingTool) => {
    if (tool === 'crosshair') return;
    setFavoriteTools((prev) => {
      const next = prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool];
      try {
        window.localStorage.setItem(FAVORITE_TOOLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleResetFavoriteTools = useCallback(() => {
    setFavoriteTools(DEFAULT_FAVORITE_TOOLS);
    try {
      window.localStorage.setItem(
        FAVORITE_TOOLS_STORAGE_KEY,
        JSON.stringify(DEFAULT_FAVORITE_TOOLS)
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  // Persist split grid state
  useEffect(() => {
    try {
      window.localStorage.setItem(
        GRID_STORAGE_KEY,
        JSON.stringify({ mode: gridMode, sync: gridSync, panes: gridPanes })
      );
    } catch {
      // ignore storage errors
    }
  }, [gridMode, gridSync, gridPanes]);

  // Persist alerts & alert logs
  useEffect(() => {
    saveAlerts(alerts);
  }, [alerts]);

  useEffect(() => {
    saveAlertLogs(alertLogs);
  }, [alertLogs]);

  // Evaluate live alerts on every bar / live tick change
  const alertsRef = useRef<AlertRule[]>(alerts);
  alertsRef.current = alerts;
  useEffect(() => {
    if (visibleBars.length === 0 || alertsRef.current.length === 0) return;
    const { nextAlerts, triggeredLogs, shouldPlaySound } = evaluateSymbolAlerts(
      alertsRef.current,
      dataset.symbol,
      visibleBars,
      mergedPlots,
      symbolDrawings,
      liveTick?.price
    );
    if (nextAlerts !== alertsRef.current) {
      setAlerts(nextAlerts);
    }
    if (triggeredLogs.length > 0) {
      setAlertLogs((prev) => [...triggeredLogs, ...prev].slice(0, 200));
      if (shouldPlaySound) playAlertChime();
      const first = triggeredLogs[0];
      showToast('info', `Alert: ${first.message}`);
      maybeSendBrowserNotification(`Candlewick Alert · ${first.symbol}`, first.message);
    }
  }, [dataset.symbol, visibleBars, mergedPlots, symbolDrawings, liveTick?.seq, liveTick?.price, showToast]);

  // Derived transformed bars for primary chart (Heikin Ashi / Renko / standard)
  const primaryTransformed = useMemo(
    () => getDisplayBars(visibleBars, chartType, renkoBrickMode, renkoBrickSize),
    [visibleBars, chartType, renkoBrickMode, renkoBrickSize]
  );

  const primaryRenkoLabel =
    chartType === 'renko'
      ? renkoBrickMode === 'atr'
        ? `ATR ${primaryTransformed.effectiveBrickSize ?? ''}`
        : `${primaryTransformed.effectiveBrickSize ?? ''}`
      : undefined;

  const focusedPane = gridPanes.find((p) => p.id === focusedPaneId) ?? gridPanes[0];
  const activeChartType: ChartType = gridMode === '1x1' || focusedPaneId === 'pane-0' ? chartType : focusedPane.chartType;
  const activeRenkoMode: RenkoBrickMode = gridMode === '1x1' || focusedPaneId === 'pane-0' ? renkoBrickMode : focusedPane.renkoBrickMode;
  const activeRenkoSize: number = gridMode === '1x1' || focusedPaneId === 'pane-0' ? renkoBrickSize : focusedPane.renkoBrickSize;

  const handleChangeChartType = (next: ChartType) => {
    if (gridSync.chartType || gridMode === '1x1' || focusedPaneId === 'pane-0') {
      setChartType(next);
    }
    setGridPanes((prev) =>
      prev.map((p) =>
        gridSync.chartType || p.id === focusedPaneId ? { ...p, chartType: next } : p
      )
    );
  };

  const handleChangeRenko = (mode: RenkoBrickMode, size: number) => {
    if (gridSync.chartType || gridMode === '1x1' || focusedPaneId === 'pane-0') {
      setRenkoBrickMode(mode);
      setRenkoBrickSize(size);
    }
    setGridPanes((prev) =>
      prev.map((p) =>
        gridSync.chartType || p.id === focusedPaneId
          ? { ...p, renkoBrickMode: mode, renkoBrickSize: size }
          : p
      )
    );
  };

  const handleChangeGridMode = (next: GridLayoutMode) => {
    setGridMode(next);
    setMaximizedPaneId(null);
    if (next !== '1x1') {
      // Seed secondary panes cleanly with complementary timeframes for active symbol if still default
      setGridPanes((prev) => {
        const nextPanes = [...prev];
        const fallbackTfs: Timeframe[] = [interval, '1h', '4h', '1d'];
        for (let i = 0; i < 4; i++) {
          if (!nextPanes[i]) {
            nextPanes[i] = {
              id: `pane-${i}`,
              symbol: dataset.symbol,
              exchange,
              interval: fallbackTfs[i],
              chartType,
              renkoBrickMode,
              renkoBrickSize,
            };
          } else if (i > 0 && gridSync.symbol) {
            nextPanes[i] = { ...nextPanes[i], symbol: dataset.symbol, exchange };
          }
        }
        return nextPanes;
      });
    } else {
      setFocusedPaneId('pane-0');
    }
  };

  const handleToggleGridSync = (key: keyof GridSyncOptions) => {
    const enabling = !gridSync[key];
    setGridSync((prev) => ({ ...prev, [key]: !prev[key] }));
    if (enabling && key === 'symbol') {
      setGridPanes((panes) =>
        panes.map((p) => ({ ...p, symbol: dataset.symbol, exchange }))
      );
    } else if (enabling && key === 'chartType') {
      setGridPanes((panes) =>
        panes.map((p) => ({ ...p, chartType, renkoBrickMode, renkoBrickSize }))
      );
    } else if (enabling && key === 'interval') {
      setGridPanes((panes) => panes.map((p) => ({ ...p, interval })));
    }
  };

  const handleCreateAlertFromDrawing = useCallback(
    (sym: string, drawing: ChartDrawing, price: number) => {
      setShowWorkspace(false);
      setShowPaperTicket(false);
      setAlertPrefill({
        kind: 'drawing',
        symbol: sym,
        targetValue: price,
        drawingId: drawing.id,
        drawingLabel: getDrawingDisplayName(drawing),
      });
      setRightDrawer('alerts');
    },
    []
  );

  const unreadAlertCount = alertLogs.filter((l) => !l.acknowledged).length;

  const getPaneDrawings = useCallback(
    (sym: string, paneId: string): ChartDrawing[] => {
      const list = drawingsMap[sym];
      if (!list || list.length === 0) return EMPTY_DRAWINGS;
      if (gridSync.drawings !== false) return list;
      return list.filter((d) => (d.paneId ?? 'pane-0') === paneId);
    },
    [drawingsMap, gridSync.drawings]
  );

  const primaryPaneConfig = gridPanes[0];
  const pane0HideDrawings = gridMode === '1x1' ? hideDrawings : Boolean(primaryPaneConfig?.hideDrawings);
  const pane0HideIndicators = gridMode === '1x1' ? false : Boolean(primaryPaneConfig?.hideIndicators);

  const handleToggleGlobalHideDrawings = useCallback(() => {
    setHideDrawings((prev) => {
      const next = !prev;
      setGridPanes((panes) => panes.map((p) => ({ ...p, hideDrawings: next })));
      return next;
    });
  }, []);

  const handleTogglePaneDrawings = useCallback((paneId: string) => {
    setGridPanes((panes) => {
      const target = panes.find((p) => p.id === paneId);
      const nextHidden = !Boolean(target?.hideDrawings);
      if (!nextHidden) setHideDrawings(false);
      return panes.map((p) => (p.id === paneId ? { ...p, hideDrawings: nextHidden } : p));
    });
  }, []);

  const handleTogglePaneIndicators = useCallback((paneId: string) => {
    setGridPanes((panes) =>
      panes.map((p) => (p.id === paneId ? { ...p, hideIndicators: !Boolean(p.hideIndicators) } : p))
    );
  }, []);

  const handleSetPaneVisibilityBoth = useCallback((paneId: string, hidden: boolean) => {
    if (!hidden) setHideDrawings(false);
    setGridPanes((panes) =>
      panes.map((p) =>
        p.id === paneId ? { ...p, hideDrawings: hidden, hideIndicators: hidden } : p
      )
    );
  }, []);

  const handleToggleStrategyVisible = useCallback(() => {
    setStrategyVisible((v) => !v);
  }, []);

  const handleRemoveStrategy = useCallback(() => {
    setStrategyOnChart(false);
    setFocusedTradeId(null);
    showToast('info', 'Strategy removed from chart — click Add to Chart to restore');
  }, [showToast]);

  const renderPrimaryPriceChart = (compactMode = false, hideFavBar = false) => (
    <PriceChart
      paneId="pane-0"
      symbol={dataset.symbol}
      bars={primaryTransformed.bars}
      plots={pane0HideIndicators ? EMPTY_PLOTS : mergedPlots}
      hlines={pane0HideIndicators ? EMPTY_HLINES : mergedHlines}
      plotShapes={pane0HideIndicators ? EMPTY_PLOT_SHAPES : mergedPlotShapes}
      bgColors={pane0HideIndicators ? EMPTY_BG_COLORS : mergedBgColors}
      fills={!pane0HideIndicators && showStrategyOverlays ? backtestResult.fills : undefined}
      polylines={!pane0HideIndicators && showStrategyOverlays ? backtestResult.polylines : undefined}
      lines={!pane0HideIndicators && showStrategyOverlays ? backtestResult.lines : undefined}
      boxes={!pane0HideIndicators && showStrategyOverlays ? backtestResult.boxes : undefined}
      labels={!pane0HideIndicators && showStrategyOverlays ? backtestResult.labels : undefined}
      lineFills={!pane0HideIndicators && showStrategyOverlays ? backtestResult.lineFills : undefined}
      barColors={!pane0HideIndicators && showStrategyOverlays ? backtestResult.barColors : undefined}
      trades={!pane0HideIndicators && showStrategyOverlays ? backtestResult.trades : EMPTY_TRADES}
      isDark={theme === 'dark'}
      focusedTradeId={focusedTradeId}
      onClearFocus={() => setFocusedTradeId(null)}
      activeTool={activeTool}
      drawings={getPaneDrawings(dataset.symbol, 'pane-0')}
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
      hideDrawings={pane0HideDrawings}
      strategyTitle={backtestResult.config.title || activeStrategy?.name || ''}
      strategyOnChart={!pane0HideIndicators && strategyOnChart && appliedCode.trim().length > 0}
      strategyVisible={strategyVisible}
      onToggleStrategyVisible={handleToggleStrategyVisible}
      onRemoveStrategy={handleRemoveStrategy}
      quickIndicatorChips={pane0HideIndicators ? EMPTY_INDICATOR_CHIPS : quickIndicatorChips}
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
              leverage: activePaperPosition.leverage,
              liquidationPrice: activePaperPosition.liquidationPrice,
              isTrailingStop: Boolean(activePaperPosition.trailingStop?.active),
              stopLoss: activePaperPosition.stopLoss,
              takeProfit: activePaperPosition.takeProfit,
            }
          : null
      }
      pendingOrders={activeSymbolPendingOrders.map((o) => ({
        id: o.id,
        side: o.side,
        triggerKind: o.triggerKind,
        limitPrice: o.limitPrice,
        sizeUsd: o.sizeUsd,
        leverage: o.leverage,
        ocoGroupId: o.ocoGroupId,
      }))}
      onUpdatePositionSlTp={handleUpdatePaperPositionSlTp}
      onUpdatePendingOrderPrice={handleUpdatePendingLimitPrice}
      onCancelPendingOrder={handleCancelPendingOrder}
      onClosePosition={handleCloseLivePaperPosition}
      chartSettings={chartSettings}
      onOpenChartSettings={() => setShowSettingsModal(true)}
      exchangeLabel={exchangeDisplay}
      chartType={chartType}
      renkoBrickLabel={primaryRenkoLabel}
      onSelectTool={setActiveTool}
      favoriteTools={favoriteTools}
      onToggleFavoriteTool={handleToggleFavoriteTool}
      onResetFavoriteTools={handleResetFavoriteTools}
      alerts={alerts}
      onCreateAlertFromDrawing={(d, price) => handleCreateAlertFromDrawing(dataset.symbol, d, price)}
      focusedDrawingId={focusedDrawingId}
      onClearFocusedDrawing={() => setFocusedDrawingId(null)}
      syncCrosshair={gridSync.crosshair}
      compact={compactMode}
      hideFavoriteBar={hideFavBar || !showFavoriteBar}
      timezone={timezone}
      replayTrade={replayActive && replayTrade?.symbol === dataset.symbol ? replayTrade : null}
      onFocus={() => setFocusedPaneId('pane-0')}
      onCopyPrice={(_p, formatted) => showToast('info', `Copied price ${formatted}`)}
      onAddAlertAtPrice={(price) => {
        setShowWorkspace(false);
        setShowPaperTicket(false);
        setAlertPrefill({
          kind: 'price',
          symbol: dataset.symbol,
          targetValue: price,
        });
        setRightDrawer('alerts');
      }}
      onPlaceOrderAtPrice={(side, price, triggerKind) => {
        const sizeUsd = Math.max(25, Math.round(paperAccountRef.current.cashBalance * 0.1));
        handlePlaceLivePaperOrder({
          side,
          orderType: 'limit',
          triggerKind,
          limitPrice: price,
          sizeUsd,
          leverage: 1,
        });
      }}
      onOpenOrderTicketAtPrice={(price, side) => {
        setShowWorkspace(false);
        setShowJournal(false);
        setPaperTicketPreset({
          side,
          orderType: 'limit',
          limitPrice: price,
          seq: Date.now(),
        });
        setShowPaperTicket(true);
      }}
      defaultOrderQtyLabel="1"
      onOpenTableView={() => setShowTableView(true)}
      onOpenObjectTree={() => {
        setShowWorkspace(false);
        setShowPaperTicket(false);
        setRightDrawer('layers');
      }}
      onRemoveAllIndicators={() => {
        setQuickIndicators([]);
        setStrategyOnChart(false);
        setFocusedTradeId(null);
        showToast('info', 'Removed indicators from chart');
      }}
      onRemoveAllDrawings={() => {
        handleClearDrawings(dataset.symbol);
      }}
      chartTemplates={chartTemplates}
      onSaveChartTemplate={handleSaveChartTemplate}
      onApplyChartTemplate={handleApplyChartTemplate}
      onDeleteChartTemplate={handleDeleteChartTemplate}
      onResetChartTemplate={handleResetChartTemplate}
    />
  );

  const visibleGridCount =
    gridMode === '1x1' ? 1 : gridMode === '1x2' || gridMode === '2x1' ? 2 : 4;

  const gridClassName =
    maximizedPaneId || gridMode === '1x1'
      ? 'grid grid-cols-1 grid-rows-1'
      : gridMode === '1x2'
        ? 'grid grid-cols-1 md:grid-cols-2 grid-rows-1 gap-px bg-[#e4e4e7] dark:bg-[#242427]'
        : gridMode === '2x1'
          ? 'grid grid-cols-1 grid-rows-2 gap-px bg-[#e4e4e7] dark:bg-[#242427]'
          : 'grid grid-cols-1 md:grid-cols-2 grid-rows-2 gap-px bg-[#e4e4e7] dark:bg-[#242427]';

  const renderChartPane = () => {
    const focusedSymbol =
      gridMode === '1x1' || focusedPaneId === 'pane-0'
        ? dataset.symbol
        : (gridPanes.find((p) => p.id === focusedPaneId)?.symbol ?? dataset.symbol);
    const focusedSymbolDrawings = drawingsMap[focusedSymbol] ?? [];

    return (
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
          onToggleHideDrawings={handleToggleGlobalHideDrawings}
          canUndo={(undoStackRef.current[focusedSymbol]?.length ?? 0) > 0 && historyTick >= 0}
          canRedo={(redoStackRef.current[focusedSymbol]?.length ?? 0) > 0 && historyTick >= 0}
          onUndo={() => handleUndoDrawing(focusedSymbol)}
          onRedo={() => handleRedoDrawing(focusedSymbol)}
          drawingCount={focusedSymbolDrawings.length}
          symbol={focusedSymbol}
          onClearAll={() => handleClearDrawings(focusedSymbol)}
          favoriteTools={favoriteTools}
          onToggleFavoriteTool={handleToggleFavoriteTool}
          showFavoriteBar={showFavoriteBar}
          onToggleShowFavoriteBar={() => setShowFavoriteBar((v) => !v)}
        />

      {/* Canvas Superchart / Synchronized Multi-Chart Split Grid */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {gridMode === '1x1' ? (
          renderPrimaryPriceChart(false, false)
        ) : (
          <div
            ref={gridContainerRef}
            onPointerMove={(e) => {
              const axis = splitDragRef.current.axis;
              if (!axis || !gridContainerRef.current) return;
              const rect = gridContainerRef.current.getBoundingClientRect();
              if (axis === 'x' && rect.width > 0) {
                const ratio = (e.clientX - rect.left) / rect.width;
                setSplitRatioX(Math.max(0.25, Math.min(0.75, ratio)));
              } else if (axis === 'y' && rect.height > 0) {
                const ratio = (e.clientY - rect.top) / rect.height;
                setSplitRatioY(Math.max(0.25, Math.min(0.75, ratio)));
              }
            }}
            onPointerUp={() => {
              splitDragRef.current.axis = null;
            }}
            onPointerLeave={() => {
              splitDragRef.current.axis = null;
            }}
            style={
              maximizedPaneId
                ? undefined
                : gridMode === '1x2'
                  ? { gridTemplateColumns: `${(splitRatioX * 100).toFixed(2)}% 1fr` }
                  : gridMode === '2x1'
                    ? { gridTemplateRows: `${(splitRatioY * 100).toFixed(2)}% 1fr` }
                    : gridMode === '2x2'
                      ? {
                          gridTemplateColumns: `${(splitRatioX * 100).toFixed(2)}% 1fr`,
                          gridTemplateRows: `${(splitRatioY * 100).toFixed(2)}% 1fr`,
                        }
                      : undefined
            }
            className={`relative flex-1 min-h-0 min-w-0 overflow-hidden ${gridClassName}`}
          >
            {/* Primary Pane (Pane 0) */}
            {(!maximizedPaneId || maximizedPaneId === 'pane-0') && (
              <div
                onMouseDown={() => setFocusedPaneId('pane-0')}
                onPointerDown={() => setFocusedPaneId('pane-0')}
                className={`relative flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-[#121212] border transition-colors ${
                  focusedPaneId === 'pane-0'
                    ? 'border-[#0fa981] ring-1 ring-[#0fa981]/50'
                    : 'border-[#e4e4e7] dark:border-[#242427]'
                }`}
              >
                <div className="h-7 px-2 border-b border-[#e4e4e7] dark:border-[#242427] bg-[#f8f8fa] dark:bg-[#141416] flex items-center justify-between gap-2 shrink-0 select-none text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <select
                      value={dataset.symbol}
                      onChange={(e) => {
                        const sym = e.target.value;
                        setSymbolInput(sym);
                        if (gridSync.symbol) {
                          setGridPanes((prev) => prev.map((p) => ({ ...p, symbol: sym, exchange })));
                        }
                        void loadSymbol(sym, interval, range, exchange);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label="Symbol for primary pane"
                      className={`bg-transparent font-semibold truncate max-w-[110px] focus:outline-none cursor-pointer ${
                        focusedPaneId === 'pane-0' ? 'text-[#0fa981]' : 'text-[#111113] dark:text-[#e4e4e7]'
                      }`}
                    >
                      {TICKER_PRESETS.map((preset) => (
                        <option
                          key={preset.symbol}
                          value={preset.symbol}
                          className="bg-white dark:bg-[#1a1a1d] text-[#111113] dark:text-white"
                        >
                          {getDisplaySymbol(preset.symbol)}
                        </option>
                      ))}
                    </select>
                    <span className="text-[#a1a1aa] dark:text-[#52525b]">·</span>
                    <select
                      value={interval}
                      onChange={(e) => {
                        const tf = e.target.value as Timeframe;
                        setIntervalState(tf);
                        setChartTabs((prev) =>
                          prev.map((t) => (t.id === activeTabId ? { ...t, timeframe: tf } : t))
                        );
                        setGridPanes((prev) =>
                          prev.map((p) => (p.id === 'pane-0' ? { ...p, interval: tf } : p))
                        );
                        void loadSymbol(dataset.symbol, tf, range, exchange);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label={`Timeframe for ${dataset.symbol}`}
                      className="bg-transparent font-mono text-[11px] text-[#52525b] dark:text-[#b4b4ba] focus:outline-none cursor-pointer"
                    >
                      {TIMEFRAME_OPTIONS.map((tf) => (
                        <option
                          key={tf.id}
                          value={tf.id}
                          className="bg-white dark:bg-[#1a1a1d] text-[#111113] dark:text-white"
                        >
                          {tf.label}
                        </option>
                      ))}
                    </select>
                    <span className="text-[#a1a1aa] dark:text-[#52525b]">·</span>
                    <span className="text-[10px] font-mono text-[#71717a]">Primary</span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <PaneEyeMenu
                      paneLabel={`${getDisplaySymbol(dataset.symbol)} ${dataset.interval}`}
                      hideDrawings={pane0HideDrawings}
                      hideIndicators={pane0HideIndicators}
                      onToggleDrawings={() => handleTogglePaneDrawings('pane-0')}
                      onToggleIndicators={() => handleTogglePaneIndicators('pane-0')}
                      onSetBoth={(hidden) => handleSetPaneVisibilityBoth('pane-0', hidden)}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMaximizedPaneId((id) => (id === 'pane-0' ? null : 'pane-0'));
                      }}
                      title={maximizedPaneId === 'pane-0' ? 'Restore grid' : 'Maximize pane'}
                      className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0 min-w-0 flex flex-col">
                  {renderPrimaryPriceChart(true, true)}
                </div>
              </div>
            )}

            {/* Secondary Independent Multi-Timeframe Panes */}
            {gridPanes.slice(1, visibleGridCount).map((pane) => {
              if (maximizedPaneId && maximizedPaneId !== pane.id) return null;
              return (
                <SplitChartPane
                  key={pane.id}
                  pane={pane}
                  isFocused={focusedPaneId === pane.id}
                  isMaximized={maximizedPaneId === pane.id}
                  isDark={theme === 'dark'}
                  isLiveActive={liveTickEnabled && !replayActive}
                  range={range}
                  syncCrosshair={gridSync.crosshair}
                  chartSettings={chartSettings}
                  activeTool={activeTool}
                  magnetMode={magnetMode}
                  stayInDrawingMode={stayInDrawingMode}
                  hideDrawings={Boolean(pane.hideDrawings)}
                  hideIndicators={Boolean(pane.hideIndicators)}
                  onToggleHideDrawings={() => handleTogglePaneDrawings(pane.id)}
                  onToggleHideIndicators={() => handleTogglePaneIndicators(pane.id)}
                  onSetHideBoth={(hidden) => handleSetPaneVisibilityBoth(pane.id, hidden)}
                  quickIndicators={quickIndicators}
                  quickIndicatorChips={quickIndicatorChips}
                  onToggleQuickIndicatorVisible={handleToggleQuickIndicatorVisible}
                  onOpenQuickIndicatorSettings={(id) => setEditingIndicatorId(id)}
                  onRemoveQuickIndicator={handleRemoveQuickIndicator}
                  pineCode={appliedCode}
                  pineInputOverrides={inputOverrides}
                  strategyOnChart={strategyOnChart}
                  strategyVisible={strategyVisible}
                  strategyTitle={backtestResult.config.title || activeStrategy?.name || ''}
                  onToggleStrategyVisible={handleToggleStrategyVisible}
                  onRemoveStrategy={handleRemoveStrategy}
                  drawings={getPaneDrawings(pane.symbol, pane.id)}
                  alerts={alerts}
                  isReplayActive={replayActive}
                  replayCutoffTime={
                    replayActive && visibleBars.length > 0
                      ? visibleBars[visibleBars.length - 1].time
                      : null
                  }
                  backtestStartDate={backtestStartDate}
                  backtestEndDate={backtestEndDate}
                  replayRefTick={
                    replayActive && visibleBars.length > 0
                      ? {
                          symbol: dataset.symbol,
                          price: visibleBars[visibleBars.length - 1].close,
                          time: visibleBars[visibleBars.length - 1].time,
                        }
                      : null
                  }
                  onFocus={() => setFocusedPaneId(pane.id)}
                  onToggleMaximize={() =>
                    setMaximizedPaneId((id) => (id === pane.id ? null : pane.id))
                  }
                  onUpdatePane={(patch) => {
                    // Per-pane header timeframe changes always affect only that pane
                    setGridPanes((prev) =>
                      prev.map((p) => {
                        if (patch.symbol && gridSync.symbol) {
                          return { ...p, symbol: patch.symbol, exchange: patch.exchange ?? p.exchange };
                        }
                        return p.id === pane.id ? { ...p, ...patch } : p;
                      })
                    );
                  }}
                  onAddDrawing={handleAddDrawingForSymbol}
                  onUpdateDrawing={handleUpdateDrawingForSymbol}
                  onDeleteDrawing={handleDeleteDrawingForSymbol}
                  onDuplicateDrawing={handleDuplicateDrawingForSymbol}
                  onFinishTool={() => setActiveTool('crosshair')}
                  onCreateAlertFromDrawing={handleCreateAlertFromDrawing}
                  onOpenChartSettings={() => setShowSettingsModal(true)}
                  timezone={timezone}
                  onCopyPrice={(_p, formatted) => showToast('info', `Copied price ${formatted}`)}
                  onAddAlertAtPrice={(sym, price) => {
                    setShowWorkspace(false);
                    setShowPaperTicket(false);
                    setAlertPrefill({
                      kind: 'price',
                      symbol: sym,
                      targetValue: price,
                    });
                    setRightDrawer('alerts');
                  }}
                  onOpenObjectTree={() => {
                    setShowWorkspace(false);
                    setShowPaperTicket(false);
                    setRightDrawer('layers');
                  }}
                  onRemoveAllIndicators={() => {
                    setQuickIndicators([]);
                    setStrategyOnChart(false);
                    setFocusedTradeId(null);
                    showToast('info', 'Removed indicators from chart');
                  }}
                  onRemoveAllDrawings={handleClearDrawings}
                  chartTemplates={chartTemplates}
                  onSaveChartTemplate={handleSaveChartTemplate}
                  onApplyChartTemplate={handleApplyChartTemplate}
                  onDeleteChartTemplate={handleDeleteChartTemplate}
                  onResetChartTemplate={handleResetChartTemplate}
                />
              );
            })}

            {/* Draggable Split-Grid Resizers (double-click to reset 50/50) */}
            {!maximizedPaneId && (gridMode === '1x2' || gridMode === '2x2') && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize columns"
                title="Drag to resize · Double-click to reset 50/50"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  splitDragRef.current.axis = 'x';
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                }}
                onPointerUp={(e) => {
                  splitDragRef.current.axis = null;
                  if ((e.currentTarget as HTMLDivElement).hasPointerCapture(e.pointerId)) {
                    (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
                  }
                }}
                onDoubleClick={() => setSplitRatioX(0.5)}
                style={{ left: `calc(${(splitRatioX * 100).toFixed(2)}% - 3px)` }}
                className="hidden md:block absolute top-0 bottom-0 w-1.5 z-20 cursor-col-resize hover:bg-[#0fa981]/50 transition-colors"
              />
            )}
            {!maximizedPaneId && (gridMode === '2x1' || gridMode === '2x2') && (
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize rows"
                title="Drag to resize · Double-click to reset 50/50"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  splitDragRef.current.axis = 'y';
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                }}
                onPointerUp={(e) => {
                  splitDragRef.current.axis = null;
                  if ((e.currentTarget as HTMLDivElement).hasPointerCapture(e.pointerId)) {
                    (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
                  }
                }}
                onDoubleClick={() => setSplitRatioY(0.5)}
                style={{ top: `calc(${(splitRatioY * 100).toFixed(2)}% - 3px)` }}
                className="absolute left-0 right-0 h-1.5 z-20 cursor-row-resize hover:bg-[#0fa981]/50 transition-colors"
              />
            )}

            {/* Shared Floating Quick-Favorites Drawing Tools Bar across the Chart Grid */}
            {showFavoriteBar && (
              <FavoriteToolsBar
                containerRef={gridContainerRef}
                activeTool={activeTool}
                onSelectTool={setActiveTool}
                favoriteTools={favoriteTools}
                onToggleFavoriteTool={handleToggleFavoriteTool}
                onResetFavoriteTools={handleResetFavoriteTools}
                defaultPositionClass="top-9 right-20"
              />
            )}
          </div>
        )}

        {/* Inline Bar Replay Control Bar with Date Picker & Scrubber */}
        {replayActive && (
          <div className="px-3 py-1.5 bg-[#f4f4f6] dark:bg-[#18181a] border-t border-[#e4e4e7] dark:border-[#262629] flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#2962ff] dark:text-[#5b8cff] whitespace-nowrap">
                Bar Replay
              </span>

              <label className="inline-flex items-center gap-1 text-[11px] text-[#7a7a82]">
                <Calendar className="w-3.5 h-3.5" />
                <input
                  type="date"
                  value={replayCurrentDate.slice(0, 10) || availableStartDate}
                  max={backtestEndDate || availableEndDate}
                  onChange={(e) => handleReplayJumpToDate(e.target.value)}
                  title="Jump replay to date"
                  aria-label="Jump replay to date"
                  className="px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded text-[#121212] dark:text-[#e4e4e7] focus:outline-none focus:border-[#2962ff] cursor-pointer"
                />
              </label>

              <span className="font-mono tabular-nums text-[11px] text-[#7a7a82] whitespace-nowrap">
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
                className="p-1 rounded text-[#7a7a82] hover:bg-[#e4e4e7] dark:hover:bg-[#262629] hover:text-[#121212] dark:hover:text-[#e4e4e7] cursor-pointer"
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
                className="p-1 rounded text-[#7a7a82] hover:bg-[#e4e4e7] dark:hover:bg-[#262629] hover:text-[#121212] dark:hover:text-[#e4e4e7] cursor-pointer"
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
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0fa981] hover:bg-[#0d9470] rounded-md cursor-pointer"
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
                className="p-1 rounded text-[#7a7a82] hover:bg-[#e4e4e7] dark:hover:bg-[#262629] hover:text-[#121212] dark:hover:text-[#e4e4e7] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-0.5 ml-1 bg-[#e4e4e7]/70 dark:bg-[#121212] p-0.5 rounded">
                {([1, 2, 5, 10] as Array<1 | 2 | 5 | 10>).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setReplaySpeed(spd)}
                    className={`px-1.5 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                      replaySpeed === spd
                        ? 'bg-white dark:bg-[#262629] text-[#121212] dark:text-[#e4e4e7]'
                        : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-[#e4e4e7]'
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
                className="ml-1 inline-flex items-center gap-1 px-2 py-1 text-xs text-[#7a7a82] hover:text-[#e53945] rounded hover:bg-[#e53945]/10 cursor-pointer"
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
};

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
          `${(activeStrategy?.name ?? draftScriptMeta?.name ?? 'pine_script').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pine`,
          code
        )
      }
      onImport={handleImportPine}
      strategyName={activeStrategy?.name ?? draftScriptMeta?.name ?? 'Untitled Script'}
      isDirty={isDirty}
      isIndicator={
        draftScriptMeta
          ? draftScriptMeta.type === 'indicator'
          : backtestResult.config.isIndicator
      }
      isBuiltIn={activeStrategy?.builtIn ?? false}
      onDelete={activeStrategy && strategies.length > 1 ? () => handleDeleteStrategy(activeStrategy.id) : undefined}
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
        if (usingCustomSince) {
          void loadSymbol(dataset.symbol, dataset.interval, range, exchange);
        }
      }}
      onStartReplayFromRange={handleStartReplayFromRange}
      onFetchHistoricalFromDate={(dateStr) => void handleFetchHistoricalFromDate(dateStr, false)}
      onOpenDownloadData={() => setShowHistoryModal(true)}
      onExitBacktest={() => handleExitBacktest(true)}
      isCrypto={isCryptoPair(dataset.symbol)}
      isLoadingData={loadingData}
      onSendToPaper={(preset) => {
        setPaperTicketPreset({ ...preset, seq: Date.now() });
        setShowPaperTicket(true);
        setRightDrawer(null);
        showToast('info', 'Copied SL/TP preset into Paper Trade ticket');
      }}
    />
  );

  const handleSelectTab = (tab: ChartTab) => {
    setActiveTabId(tab.id);
    setExchange(tab.exchange);
    setIntervalState(tab.timeframe);
    setSymbolInput(tab.symbol);
    setShowWorkspace(false);
    setActiveQuickRange('ALL');
    void loadSymbol(tab.symbol, tab.timeframe, range, tab.exchange);
  };

  const handleCloseTab = (tabId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (chartTabs.length <= 1) return;
    const idx = chartTabs.findIndex((t) => t.id === tabId);
    const next = chartTabs.filter((t) => t.id !== tabId);
    setChartTabs(next);
    if (activeTabId === tabId) {
      const fallback = next[Math.max(0, idx - 1)] ?? next[0];
      handleSelectTab(fallback);
    }
  };

  const handleSymbolSearchSelect = (sym: string, exId: CcxtExchangeId) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setShowWorkspace(false);

    // If a secondary split-grid pane is focused and Symbol sync is OFF, update just that pane
    if (gridMode !== '1x1' && focusedPaneId !== 'pane-0' && !gridSync.symbol) {
      setGridPanes((prev) =>
        prev.map((p) => (p.id === focusedPaneId ? { ...p, symbol: clean, exchange: exId } : p))
      );
      return;
    }

    setExchange(exId);
    setSymbolInput(clean);
    setActiveQuickRange('ALL');
    if (symbolSearchMode === 'new-tab') {
      const newTab: ChartTab = {
        id: `tab-${Date.now()}`,
        symbol: clean,
        timeframe: interval,
        exchange: exId,
      };
      setChartTabs((prev) => [...prev.slice(-6), newTab]);
      setActiveTabId(newTab.id);
    } else {
      setChartTabs((prev) =>
        prev.map((t) => (t.id === activeTabId ? { ...t, symbol: clean, exchange: exId } : t))
      );
    }
    if (gridSync.symbol) {
      setGridPanes((prev) => prev.map((p) => ({ ...p, symbol: clean, exchange: exId })));
    }
    void loadSymbol(clean, interval, range, exId);
  };

  const activeToolbarTimeframe: Timeframe =
    gridMode !== '1x1' && focusedPaneId !== 'pane-0' && !gridSync.interval
      ? focusedPane.interval
      : interval;

  const handleSelectTimeframe = (tf: Timeframe) => {
    if (gridMode !== '1x1' && focusedPaneId !== 'pane-0' && !gridSync.interval) {
      setGridPanes((prev) =>
        prev.map((p) => (p.id === focusedPaneId ? { ...p, interval: tf } : p))
      );
      setShowTimeframeMenu(false);
      return;
    }
    setIntervalState(tf);
    setShowTimeframeMenu(false);
    setChartTabs((prev) =>
      prev.map((t) => (t.id === activeTabId ? { ...t, timeframe: tf } : t))
    );
    if (gridSync.interval) {
      setGridPanes((prev) => prev.map((p) => ({ ...p, interval: tf })));
    } else {
      setGridPanes((prev) =>
        prev.map((p) => (p.id === 'pane-0' ? { ...p, interval: tf } : p))
      );
    }
    void loadSymbol(dataset.symbol || symbolInput, tf, range, exchange);
  };

  const handleApplyQuickRange = (key: string) => {
    setActiveQuickRange(key);
    setFocusedTradeId(null);
    setReplayPlaying(false);
    if (key === 'ALL') {
      setBacktestStartDate('');
      setBacktestEndDate('');
      if (!isCryptoPair(dataset.symbol)) {
        setRange('5y');
        void loadSymbol(dataset.symbol, dataset.interval, '5y', exchange);
      }
      return;
    }
    const now = new Date();
    const lastBarDate =
      dataset.bars.length > 0 ? new Date(`${dataset.bars[dataset.bars.length - 1].date.slice(0, 10)}T00:00:00Z`) : now;
    const ref = Number.isFinite(lastBarDate.getTime()) ? lastBarDate : now;
    const start = new Date(ref.getTime());
    if (key === '1D') start.setUTCDate(start.getUTCDate() - 1);
    else if (key === '7D') start.setUTCDate(start.getUTCDate() - 7);
    else if (key === '1M') start.setUTCMonth(start.getUTCMonth() - 1);
    else if (key === '3M') start.setUTCMonth(start.getUTCMonth() - 3);
    else if (key === '6M') start.setUTCMonth(start.getUTCMonth() - 6);
    else if (key === 'YTD') {
      start.setUTCMonth(0);
      start.setUTCDate(1);
    } else if (key === '1Y') start.setUTCFullYear(start.getUTCFullYear() - 1);
    else if (key === '5Y') start.setUTCFullYear(start.getUTCFullYear() - 5);
    const startStr = start.toISOString().slice(0, 10);
    setBacktestStartDate(startStr);
    setBacktestEndDate('');
    if (!isCryptoPair(dataset.symbol) && (key === '1Y' || key === '2Y' || key === '5Y')) {
      const targetRng: DateRange = key === '5Y' ? '5y' : '1y';
      setRange(targetRng);
      void loadSymbol(dataset.symbol, dataset.interval, targetRng, exchange);
    }
  };

  const handleToggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
    } catch {
      // ignore if iframe disallows fullscreen
    }
  };

  const activeLayoutLabel =
    showWorkspace
      ? 'Workspace'
      : layout === 'dock'
        ? 'Layout'
        : layout === 'split'
          ? 'Split'
          : layout === 'chart'
            ? 'Chart'
            : 'Editor';

  return (
    <div className="h-screen flex flex-col bg-[#f4f4f6] dark:bg-[#121212] text-[#111113] dark:text-[#e8e8ec] overflow-hidden">
      {/* Row 1: Browser-Style Multi-Chart Tab Bar */}
      <div className="h-10 px-2.5 border-b border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex items-center justify-between gap-3 shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
          {/* Minimal geometric brand mark + Candlewick wordmark */}
          <div className="flex items-center gap-2 pr-2 shrink-0">
            <span className="w-5 h-5 rounded-md bg-[#111113] dark:bg-white flex items-center justify-center shrink-0">
              <svg viewBox="0 0 16 16" className="w-3 h-3 text-white dark:text-[#121212]" fill="currentColor" aria-hidden="true">
                <path d="M8 2L14 13H10.6L8 8.2L5.4 13H2L8 2Z" />
              </svg>
            </span>
            <span className="text-[#a1a1aa] dark:text-[#3f3f46] text-xs" aria-hidden="true">/</span>
            <span className="text-sm font-semibold tracking-tight text-[#111113] dark:text-white whitespace-nowrap">
              Candlewick
            </span>
          </div>

          {/* Open Chart Tabs */}
          <div className="flex items-center gap-1 min-w-0">
            {chartTabs.map((tab) => {
              const isActive = tab.id === activeTabId && !showWorkspace;
              const badge = getSymbolBadgeStyle(tab.symbol);
              return (
                <div
                  key={tab.id}
                  onClick={() => handleSelectTab(tab)}
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleSelectTab(tab);
                  }}
                  className={`group flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#f4f4f6] dark:bg-[#222226] text-[#111113] dark:text-white border border-[#e4e4e7] dark:border-[#2f2f34]'
                      : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6]/70 dark:hover:bg-[#1c1c20] hover:text-[#111113] dark:hover:text-[#e4e4e7] border border-transparent'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[8px] font-bold text-white shrink-0"
                    style={{ backgroundColor: badge.bg }}
                    aria-hidden="true"
                  >
                    {badge.label}
                  </span>
                  <span className="font-medium tracking-tight">{tab.symbol}</span>
                  <span className="text-[11px] text-[#71717a] font-mono">{tab.timeframe}</span>
                  {chartTabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(tab.id, e)}
                      aria-label={`Close ${tab.symbol} tab`}
                      className="ml-0.5 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 text-[#71717a] hover:text-[#111113] dark:hover:text-white transition-opacity cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setSymbolSearchMode('new-tab')}
              title="Open new symbol tab"
              aria-label="Open new symbol tab"
              className="w-7 h-7 flex items-center justify-center rounded-lg text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Top-Right Compact Utilities */}
        <div className="flex items-center gap-1.5 shrink-0">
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
            title={isLiveActive ? 'Live feed active (click to pause)' : 'Resume live feed'}
            className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              isLiveActive
                ? 'text-[#0fa981] hover:bg-[#0fa981]/10'
                : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{isLiveActive ? 'Live' : 'Paused'}</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="w-7 h-7 flex items-center justify-center rounded-md text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Row 2: Slim Secondary Chart Toolbar */}
      <header className="h-11 px-3 border-b border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          {/* Search Symbol Button */}
          <button
            type="button"
            onClick={() => setSymbolSearchMode('switch')}
            title="Search symbols & exchanges"
            className="inline-flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-[#71717a]" />
            <span className="text-[13px] font-semibold tracking-tight text-[#111113] dark:text-white">
              {dataset.symbol}
            </span>
          </button>

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629] mx-1.5 shrink-0" />

          {/* Timeframe Dropdown Button */}
          <div ref={timeframeMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowTimeframeMenu((v) => !v)}
              title={
                gridMode !== '1x1' && gridSync.interval
                  ? 'Timeframe synced across all grid panes'
                  : 'Select timeframe for active chart'
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer whitespace-nowrap"
            >
              {gridMode !== '1x1' && gridSync.interval && (
                <Link2 className="w-3 h-3 text-[#0fa981]" />
              )}
              <span className="font-mono">
                {TIMEFRAME_OPTIONS.find((t) => t.id === activeToolbarTimeframe)?.label ??
                  activeToolbarTimeframe}
              </span>
              <ChevronDown className="w-3 h-3 text-[#71717a]" />
            </button>

            {showTimeframeMenu && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-48 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-2">
                {(['Minutes', 'Hours', 'Days+'] as const).map((group) => (
                  <div key={group} className="mb-1.5 last:mb-0">
                    <div className="px-3 py-0.5 text-[10px] font-semibold text-[#71717a] uppercase tracking-wider">
                      {group}
                    </div>
                    <div className="grid grid-cols-3 gap-1 px-2">
                      {TIMEFRAME_OPTIONS.filter((t) => t.group === group).map((tf) => (
                        <button
                          key={tf.id}
                          type="button"
                          onClick={() => handleSelectTimeframe(tf.id)}
                          className={`px-1.5 py-1 text-[11px] font-mono rounded-md text-center transition-colors cursor-pointer ${
                            activeToolbarTimeframe === tf.id
                              ? 'bg-[#0fa981] text-white font-semibold'
                              : 'text-[#111113] dark:text-[#d4d4d8] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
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

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629] mx-1 shrink-0" />

          {/* Chart Style Picker (Candles, Hollow, Bars, Line, Area, Heikin Ashi, Renko) */}
          <ChartTypePicker
            value={activeChartType}
            renkoBrickMode={activeRenkoMode}
            renkoBrickSize={activeRenkoSize}
            effectiveBrickSize={primaryTransformed.effectiveBrickSize}
            onChangeType={handleChangeChartType}
            onChangeRenko={handleChangeRenko}
          />

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629] mx-1 shrink-0" />

          {/* Indicators & Strategies Navigation Toolbar */}
          <div ref={indicatorsMenuRef} className="relative shrink-0">
            {/* Indicators Button */}
            <button
              type="button"
              onClick={() => setShowIndicatorsMenu((v) => !v)}
              title="Indicators & Strategies"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                showIndicatorsMenu
                  ? 'bg-[#0fa981]/15 text-[#0fa981]'
                  : 'text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-[#0fa981]" />
              <span>Indicators</span>
              {quickIndicators.length > 0 && (
                <span className="text-[11px] font-mono text-[#0fa981]">
                  {quickIndicators.length}
                </span>
              )}
              <ChevronDown className="w-3 h-3 text-[#71717a]" />
            </button>

            {/* Dropdown Popover */}
            {showIndicatorsMenu && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-96 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-2 flex flex-col max-h-[520px]">
                {/* Clean Top Tab Switcher */}
                <div className="flex border-b border-[#e4e4e7] dark:border-[#262629] px-3 pb-2 gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIndicatorsMenuTab('indicators')}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      indicatorsMenuTab === 'indicators'
                        ? 'bg-[#0fa981]/15 text-[#0fa981]'
                        : 'text-[#71717a] hover:text-[#111113] dark:hover:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#242428]'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Indicators</span>
                    {quickIndicators.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#0fa981]/20 font-mono">
                        {quickIndicators.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIndicatorsMenuTab('strategies')}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      indicatorsMenuTab === 'strategies'
                        ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                        : 'text-[#71717a] hover:text-[#111113] dark:hover:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#242428]'
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Strategies</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#2962ff]/20 font-mono">
                      {builtinStrategies.length + customStrategies.length}
                    </span>
                  </button>
                </div>


                {/* TAB 1: INDICATORS */}
                {indicatorsMenuTab === 'indicators' && (
                  <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    {/* Search bar */}
                    <div className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#262629] shrink-0">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={indicatorSearch}
                          onChange={(e) => setIndicatorSearch(e.target.value)}
                          placeholder="Search indicators (EMA, RSI, MACD, Bollinger...)"
                          className="w-full pl-8 pr-6 py-1.5 text-xs rounded-lg border border-[#e4e4e7] dark:border-[#2c2c30] bg-[#f4f4f6] dark:bg-[#121212] text-[#111113] dark:text-[#f0f0f2] placeholder:text-[#71717a] focus:outline-none focus:border-[#0fa981]"
                        />
                        {indicatorSearch && (
                          <button
                            type="button"
                            onClick={() => setIndicatorSearch('')}
                            aria-label="Clear indicator search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Scrollable list */}
                    <div className="overflow-y-auto flex-1 py-1">
                      {/* Active Indicators on Chart */}
                      {quickIndicators.length > 0 && (
                        <div className="mb-2 pb-2 border-b border-[#e4e4e7] dark:border-[#262629]">
                          <div className="px-3 py-1 flex items-center justify-between text-[11px] font-semibold text-[#71717a]">
                            <span>Active on Chart ({quickIndicators.length})</span>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickIndicators([]);
                                setEditingIndicatorId(null);
                              }}
                              className="text-[#0fa981] hover:underline cursor-pointer font-normal text-[11px]"
                            >
                              Clear all
                            </button>
                          </div>
                          <div>
                            {quickIndicators.map((inst) => {
                              const label = formatIndicatorLabel(inst);
                              const color = getIndicatorColor(inst);
                              return (
                                <div
                                  key={inst.id}
                                  className="px-3 py-1 flex items-center justify-between gap-2 text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#242428]"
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
                                          ? 'text-[#111113] dark:text-[#e4e4e7]'
                                          : 'text-[#71717a] line-through'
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
                                      className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                                    >
                                      {inst.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowIndicatorsMenu(false);
                                        setEditingIndicatorId(inst.id);
                                      }}
                                      title={`${label} settings`}
                                      aria-label={`${label} settings`}
                                      className="p-1 rounded text-[#71717a] hover:text-[#0fa981] cursor-pointer"
                                    >
                                      <Settings className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveQuickIndicator(inst.id)}
                                      title={`Remove ${label}`}
                                      aria-label={`Remove ${label}`}
                                      className="p-1 rounded text-[#71717a] hover:text-[#e53945] cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Technical Indicators Catalog */}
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
                          <div key={group} className="mb-2 last:mb-0">
                            <div className="px-3 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                              <span>{group === 'LuxAlgo' ? 'LuxAlgo Top 10' : 'Classic Indicators'}</span>
                              <span className="font-mono font-normal">{items.length}</span>
                            </div>
                            {items.map((meta) => {
                              const activeCount = quickIndicators.filter((i) => i.type === meta.type).length;
                              const dotColor = String(meta.defaultParams.color ?? '#0fa981');
                              return (
                                <button
                                  key={meta.type}
                                  type="button"
                                  onClick={() => handleAddQuickIndicator(meta.type)}
                                  className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#242428] text-[#111113] dark:text-[#e4e4e7] cursor-pointer group text-left"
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
                                          <span className="text-[10px] font-mono text-[#0fa981]">
                                            ×{activeCount}
                                          </span>
                                        )}
                                      </span>
                                      <span className="block text-[10px] text-[#71717a] truncate">
                                        {meta.description}
                                      </span>
                                    </span>
                                  </span>
                                  <span className="inline-flex items-center gap-1 shrink-0">
                                    <span className="text-[10px] text-[#71717a]">{meta.category}</span>
                                    <Plus className="w-3.5 h-3.5 text-[#71717a] group-hover:text-[#0fa981]" />
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}

                      {/* Custom Pine Indicators */}
                      {customIndicators.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[#e4e4e7] dark:border-[#262629]">
                          <div className="px-3 py-1 flex items-center justify-between text-[11px] font-semibold text-[#71717a]">
                            <span>Custom Pine Indicators ({customIndicators.length})</span>
                          </div>
                          <div>
                            {customIndicators.map((s) => {
                              const isActive = activeStrategy ? s.id === activeStrategy.id : false;
                              return (
                                <div
                                  key={s.id}
                                  className={`px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#242428] ${
                                    isActive ? 'bg-[#0fa981]/10 text-[#0fa981]' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectStrategy(s.id);
                                      setShowIndicatorsMenu(false);
                                    }}
                                    className="min-w-0 flex-1 text-left truncate cursor-pointer font-medium"
                                    title={s.name}
                                  >
                                    <div className="truncate">{s.name}</div>
                                    <div className="text-[10px] text-[#71717a] font-normal truncate">
                                      {s.description || 'Pine Script indicator'}
                                    </div>
                                  </button>
                                  {confirmDeleteScriptId === `ind:${s.id}` ? (
                                    <div className="inline-flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteStrategy(s.id)}
                                        className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-[#e53945] rounded cursor-pointer"
                                      >
                                        Del
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteScriptId(null)}
                                        className="text-[10px] text-[#71717a] cursor-pointer"
                                      >
                                        No
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleEditScript(s.id);
                                        }}
                                        title={`Edit ${s.name} in Pine Editor`}
                                        aria-label={`Edit ${s.name}`}
                                        className="p-1 text-[#71717a] hover:text-[#0fa981] shrink-0 cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmDeleteScriptId(`ind:${s.id}`);
                                        }}
                                        title={`Delete ${s.name}`}
                                        aria-label={`Delete ${s.name}`}
                                        className="p-1 text-[#71717a] hover:text-[#e53945] shrink-0 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Bottom Action: New Indicator */}
                    <div className="p-2 border-t border-[#e4e4e7] dark:border-[#262629] shrink-0 bg-[#fbfbfa] dark:bg-[#151518]">
                      <button
                        type="button"
                        onClick={() => {
                          setShowIndicatorsMenu(false);
                          handleNewIndicator(true);
                        }}
                        className="w-full py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#0fa981] hover:bg-[#0d9470] transition-colors cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Indicator</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* TAB 2: STRATEGIES */}
                {indicatorsMenuTab === 'strategies' && (
                  <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    {/* Strategy Search */}
                    <div className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#262629] shrink-0">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={strategySearch}
                          onChange={(e) => setStrategySearch(e.target.value)}
                          placeholder="Search strategies (EMA Crossover, RSI, MACD...)"
                          className="w-full pl-8 pr-6 py-1.5 text-xs rounded-lg border border-[#e4e4e7] dark:border-[#2c2c30] bg-[#f4f4f6] dark:bg-[#121212] text-[#111113] dark:text-[#f0f0f2] placeholder:text-[#71717a] focus:outline-none focus:border-[#2962ff]"
                        />
                        {strategySearch && (
                          <button
                            type="button"
                            onClick={() => setStrategySearch('')}
                            aria-label="Clear strategy search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Scrollable strategies list */}
                    <div className="overflow-y-auto flex-1 py-1">
                      {/* Built-in Strategies */}
                      {(() => {
                        const q = strategySearch.trim().toLowerCase();
                        const items = builtinStrategies.filter(
                          (s) =>
                            !q ||
                            s.name.toLowerCase().includes(q) ||
                            s.description.toLowerCase().includes(q) ||
                            s.category.toLowerCase().includes(q)
                        );
                        const hasDeletedBuiltIns = builtinStrategies.length < BUILT_IN_STRATEGIES.length;
                        if (items.length === 0 && !hasDeletedBuiltIns) return null;
                        if (items.length === 0 && q) return null;
                        return (
                          <div className="mb-2">
                            <div className="px-3 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                              <span>Built-in Strategies</span>
                              <div className="flex items-center gap-2">
                                {hasDeletedBuiltIns && (
                                  <button
                                    type="button"
                                    onClick={handleRestoreBuiltInStrategies}
                                    className="text-[10px] font-medium normal-case tracking-normal text-[#2962ff] hover:underline cursor-pointer"
                                  >
                                    Restore defaults
                                  </button>
                                )}
                                <span className="font-mono font-normal">{items.length}</span>
                              </div>
                            </div>
                            {items.map((s) => {
                              const isActive = activeStrategy ? s.id === activeStrategy.id : false;
                              return (
                                <div
                                  key={s.id}
                                  className={`group px-3 py-2 flex items-start justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#242428] transition-colors ${
                                    isActive ? 'bg-[#2962ff]/10' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectStrategy(s.id);
                                      setShowIndicatorsMenu(false);
                                    }}
                                    className="min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`font-semibold text-xs truncate ${
                                          isActive
                                            ? 'text-[#2962ff] dark:text-[#5b8cff]'
                                            : 'text-[#111113] dark:text-[#e4e4e7]'
                                        }`}
                                      >
                                        {s.name}
                                      </span>
                                      <span className="text-[9px] font-medium px-1.5 py-0.2 rounded bg-[#f4f4f6] dark:bg-[#28282c] text-[#71717a]">
                                        {s.category}
                                      </span>
                                    </div>
                                    <p className="text-[10px] text-[#71717a] line-clamp-1 mt-0.5">
                                      {s.description}
                                    </p>
                                  </button>
                                  <div className="inline-flex items-center gap-1.5 shrink-0 mt-0.5">
                                    {confirmDeleteScriptId === `strat:${s.id}` ? (
                                      <div className="inline-flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteStrategy(s.id)}
                                          className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-[#e53945] rounded cursor-pointer"
                                        >
                                          Del
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteScriptId(null)}
                                          className="text-[10px] text-[#71717a] cursor-pointer"
                                        >
                                          No
                                        </button>
                                      </div>
                                    ) : (
                                      <>
                                        {isActive ? (
                                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#2962ff] dark:text-[#5b8cff]">
                                            <Check className="w-3.5 h-3.5" />
                                            Active
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              handleSelectStrategy(s.id);
                                              setShowIndicatorsMenu(false);
                                            }}
                                            className="text-[10px] text-[#71717a] hover:text-[#2962ff] cursor-pointer"
                                          >
                                            Select
                                          </button>
                                        )}
                                        {strategies.length > 1 && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setConfirmDeleteScriptId(`strat:${s.id}`);
                                            }}
                                            title={`Delete ${s.name}`}
                                            aria-label={`Delete ${s.name}`}
                                            className="p-1 text-[#71717a] hover:text-[#e53945] shrink-0 cursor-pointer"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {/* Custom Strategies */}
                      {(() => {
                        const q = strategySearch.trim().toLowerCase();
                        const items = customStrategies.filter(
                          (s) =>
                            !q ||
                            s.name.toLowerCase().includes(q) ||
                            s.description.toLowerCase().includes(q)
                        );
                        return (
                          <div className="mt-2 pt-2 border-t border-[#e4e4e7] dark:border-[#262629]">
                            <div className="px-3 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                              <span>Custom Strategies</span>
                              <span className="font-mono font-normal">{items.length}</span>
                            </div>
                            {items.length === 0 ? (
                              <div className="px-3 py-3 text-center text-xs text-[#71717a]">
                                {strategySearch ? 'No matching custom strategies.' : 'No custom strategies yet.'}
                              </div>
                            ) : (
                              items.map((s) => {
                                const isActive = activeStrategy ? s.id === activeStrategy.id : false;
                                return (
                                  <div
                                    key={s.id}
                                    className={`px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#242428] ${
                                      isActive ? 'bg-[#2962ff]/10 text-[#2962ff]' : ''
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleSelectStrategy(s.id);
                                        setShowIndicatorsMenu(false);
                                      }}
                                      className="min-w-0 flex-1 text-left truncate cursor-pointer font-medium"
                                      title={s.name}
                                    >
                                      <div className="truncate">{s.name}</div>
                                      <div className="text-[10px] text-[#71717a] font-normal truncate">
                                        {s.description || 'Pine Script strategy'}
                                      </div>
                                    </button>
                                    {confirmDeleteScriptId === `strat:${s.id}` ? (
                                      <div className="inline-flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteStrategy(s.id)}
                                          className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-[#e53945] rounded cursor-pointer"
                                        >
                                          Del
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteScriptId(null)}
                                          className="text-[10px] text-[#71717a] cursor-pointer"
                                        >
                                          No
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleEditScript(s.id);
                                          }}
                                          title={`Edit ${s.name} in Pine Editor`}
                                          aria-label={`Edit ${s.name}`}
                                          className="p-1 text-[#71717a] hover:text-[#2962ff] shrink-0 cursor-pointer"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setConfirmDeleteScriptId(`strat:${s.id}`);
                                          }}
                                          title={`Delete ${s.name}`}
                                          aria-label={`Delete ${s.name}`}
                                          className="p-1 text-[#71717a] hover:text-[#e53945] shrink-0 cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Bottom Action: New Strategy */}
                    <div className="p-2 border-t border-[#e4e4e7] dark:border-[#262629] shrink-0 bg-[#fbfbfa] dark:bg-[#151518]">
                      <button
                        type="button"
                        onClick={() => {
                          setShowIndicatorsMenu(false);
                          handleNewStrategy();
                        }}
                        className="w-full py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#2962ff] hover:bg-[#1e53e5] transition-colors cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Strategy</span>
                      </button>
                    </div>
                  </div>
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
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              replayActive && !showWorkspace
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
            }`}
          >
            <Rewind className="w-3.5 h-3.5" />
            <span>Replay</span>
          </button>

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629] mx-1 shrink-0 hidden sm:block" />

          {/* Undo / Redo Drawings */}
          <button
            type="button"
            onClick={() => handleUndoDrawing()}
            disabled={!canUndoDrawings}
            title="Undo drawing (Cmd/Ctrl+Z)"
            aria-label="Undo drawing"
            className="hidden sm:flex p-1.5 rounded-lg text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] disabled:opacity-25 disabled:pointer-events-none transition-colors shrink-0 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleRedoDrawing()}
            disabled={!canRedoDrawings}
            title="Redo drawing (Cmd/Ctrl+Shift+Z)"
            aria-label="Redo drawing"
            className="hidden sm:flex p-1.5 rounded-lg text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] disabled:opacity-25 disabled:pointer-events-none transition-colors shrink-0 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Side of Secondary Toolbar: Grid Picker + Layout Dropdown + Fullscreen + Trade Paper Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Market Scanner Button */}
          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowScanner((v) => !v);
            }}
            title="Live market scanner & multi-timeframe matrix"
            aria-label="Open market scanner"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showScanner
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#52525b] dark:text-[#d4d4d8] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Scanner</span>
          </button>

          {/* Multi-Chart Split Grid Switcher */}
          <GridLayoutPicker
            mode={gridMode}
            sync={gridSync}
            templates={gridTemplates}
            onChangeMode={handleChangeGridMode}
            onToggleSync={handleToggleGridSync}
            onSaveTemplate={handleSaveGridTemplate}
            onLoadTemplate={handleLoadGridTemplate}
            onDeleteTemplate={handleDeleteGridTemplate}
          />

          {/* Layout Switcher Dropdown */}
          <div ref={layoutMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowLayoutMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors whitespace-nowrap cursor-pointer"
            >
              <PanelBottom className="w-3.5 h-3.5 text-[#71717a]" />
              <span>{activeLayoutLabel}</span>
              <ChevronDown className="w-3 h-3 text-[#71717a]" />
            </button>

            {showLayoutMenu && (
              <div className="absolute right-0 top-full mt-1.5 z-40 w-44 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1.5">
                {[
                  { id: 'split' as const, label: 'Split Editor', icon: Columns2 },
                  { id: 'chart' as const, label: 'Focus Chart', icon: Maximize2 },
                  { id: 'editor' as const, label: 'Pine Editor', icon: Code2 },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setShowWorkspace(false);
                      setLayout(id);
                      setShowLayoutMenu(false);
                    }}
                    className={`w-full px-3 py-1.5 flex items-center gap-2.5 text-xs transition-colors cursor-pointer ${
                      !showWorkspace && layout === id
                        ? 'bg-[#0fa981]/15 text-[#0fa981] font-medium'
                        : 'text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
                <div className="my-1 border-t border-[#e4e4e7] dark:border-[#262629]" />
                <button
                  type="button"
                  onClick={() => {
                    setShowWorkspace((v) => !v);
                    setShowLayoutMenu(false);
                  }}
                  className={`w-full px-3 py-1.5 flex items-center gap-2.5 text-xs transition-colors cursor-pointer ${
                    showWorkspace
                      ? 'bg-[#0fa981]/15 text-[#0fa981] font-medium'
                      : 'text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Workspace</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowHotkeys(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            className="hidden sm:flex p-1.5 rounded-lg text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
            className="hidden sm:flex p-1.5 rounded-lg text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          {/* Trade · Paper Button matching screenshot */}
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
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showPaperTicket && !showWorkspace
                ? 'border-[#0fa981] bg-[#0fa981]/12 text-[#0fa981]'
                : 'border-[#e4e4e7] dark:border-[#2c2c30] bg-[#f4f4f6] dark:bg-[#1e1e22] text-[#111113] dark:text-white hover:border-[#a1a1aa] dark:hover:border-[#3f3f46]'
            }`}
          >
            <span className="w-3.5 h-3.5 rounded-sm bg-gradient-to-br from-[#0fa981] to-[#3b82f6] flex items-center justify-center shrink-0" aria-hidden="true">
              <Wallet className="w-2.5 h-2.5 text-white" />
            </span>
            <span>Trade</span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[#52525b] dark:text-[#a1a1aa]">
              Paper
            </span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main ref={mainRef} className="flex-1 min-h-0 flex overflow-hidden">
        {showWorkspace && (
          <PairWorkspace
            strategies={strategies}
            activeStrategyId={activeStrategy?.id ?? strategies[0]?.id ?? ''}
            activeCode={activeStrategy ? code : strategies[0]?.code ?? ''}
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
              if (sId !== (activeStrategy?.id ?? '')) {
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

        {showScanner && !showWorkspace && !showJournal && (
          <MarketScannerView
            exchange={exchange}
            liveTickers={liveTickers}
            onOpenSymbol={(sym, tf) => {
              setShowScanner(false);
              setSymbolInput(sym);
              setChartTabs((prev) =>
                prev.map((t) => (t.id === activeTabId ? { ...t, symbol: sym } : t))
              );
              if (gridSync.symbol) {
                setGridPanes((prev) => prev.map((p) => ({ ...p, symbol: sym, exchange })));
              }
              void loadSymbol(sym, tf ?? interval, range, exchange);
            }}
            onOpenInPane2={(sym) => {
              setShowScanner(false);
              setGridMode((m) => (m === '1x1' ? '1x2' : m));
              setGridPanes((prev) =>
                prev.map((p, idx) => (idx === 1 ? { ...p, symbol: sym, exchange } : p))
              );
              showToast('info', `Loaded ${getDisplaySymbol(sym)} in Pane 2`);
            }}
            onQuickAlert={(sym, price) => {
              setShowScanner(false);
              setAlertPrefill({
                kind: 'price',
                symbol: sym,
                targetValue: price,
              });
              setShowPaperTicket(false);
              setRightDrawer('alerts');
            }}
            onClose={() => setShowScanner(false)}
          />
        )}

        {showJournal && !showWorkspace && (
          <TradeJournalView
            account={paperAccount}
            journalMeta={journalMeta}
            timezone={timezone}
            onSaveDayMeta={handleSaveJournalDayMeta}
            onUpdateTradeNote={(tradeId, note) =>
              applyPaperAccountUpdate((prev) => ({
                ...prev,
                closedTrades: prev.closedTrades.map((t) =>
                  t.id === tradeId ? { ...t, note } : t
                ),
              }))
            }
            onUpdateTradeTags={(tradeId, tags) =>
              applyPaperAccountUpdate((prev) => ({
                ...prev,
                closedTrades: prev.closedTrades.map((t) =>
                  t.id === tradeId ? { ...t, setupTags: tags } : t
                ),
              }))
            }
            onDeleteTrade={(tradeId) =>
              applyPaperAccountUpdate((prev) => ({
                ...prev,
                closedTrades: prev.closedTrades.filter((t) => t.id !== tradeId),
              }))
            }
            onReplayTrade={(trade) => {
              setShowJournal(false);
              void handleReplayJournalTrade(trade);
            }}
            onSelectPair={(sym, exId) => {
              setShowJournal(false);
              setExchange(exId);
              setSymbolInput(sym);
              void loadSymbol(sym, interval, range, exId);
            }}
            onOpenPaperTicket={() => {
              setShowJournal(false);
              setShowPaperTicket(true);
            }}
            onClose={() => setShowJournal(false)}
          />
        )}

        <div className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden ${showWorkspace || showScanner || showJournal ? 'hidden' : 'flex'}`}>
          {layout === 'dock' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Full-width Superchart with Left Drawing Rail */}
              <div className="flex-1 min-h-[200px] flex overflow-hidden">
                {renderChartPane()}
              </div>

              {/* Draggable Horizontal Resize Handle (only when dock is expanded) */}
              {!dockCollapsed && (
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Resize bottom panel"
                  onPointerDown={handleDockResizeStart}
                  onPointerMove={handleDockResizeMove}
                  onPointerUp={handleDockResizeEnd}
                  className="h-1 bg-[#e4e4e7] dark:bg-[#242427] hover:bg-[#0fa981] dark:hover:bg-[#0fa981] transition-colors cursor-row-resize shrink-0"
                />
              )}

              {/* Collapsible Bottom Dock Header (hidden when collapsed to maximize clean chart viewport) */}
              {!dockCollapsed && (
                <div className="flex items-center justify-between px-3 bg-white dark:bg-[#141416] border-b border-[#e4e4e7] dark:border-[#242427] shrink-0 select-none">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDockTab('tester');
                        setDockCollapsed(false);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        dockTab === 'tester'
                          ? 'border-[#0fa981] text-[#111113] dark:text-white'
                          : 'border-transparent text-[#71717a] hover:text-[#111113] dark:hover:text-[#e4e4e7]'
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
                      className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        dockTab === 'editor'
                          ? 'border-[#0fa981] text-[#111113] dark:text-white'
                          : errCount > 0
                            ? 'border-transparent text-[#e53945]'
                            : 'border-transparent text-[#71717a] hover:text-[#111113] dark:hover:text-[#e4e4e7]'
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
                      className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        dockTab === 'paper'
                          ? 'border-[#0fa981] text-[#0fa981]'
                          : 'border-transparent text-[#71717a] hover:text-[#111113] dark:hover:text-[#e4e4e7]'
                      }`}
                    >
                      Paper Account
                      {paperAccount.positions.length > 0
                        ? ` (${paperAccount.positions.length})`
                        : ''}
                    </button>
                  </div>

                <div className="flex items-center gap-2.5">
                  <span className="hidden sm:inline text-[11px] font-mono text-[#71717a]">
                    Pine v{backtestResult.config.pineVersion}
                  </span>
                  {(dockCollapsed || dockTab !== 'editor') && (
                    <button
                      type="button"
                      onClick={handleRunBacktest}
                      title="Apply Pine script strategy to chart"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0fa981] hover:bg-[#0d9470] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{strategyOnChart || appliedCode.trim().length === 0 ? 'Add to Chart' : 'Restore'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        dockTab === 'tester' &&
                        (replayActive || focusedTradeId !== null || usingCustomSince || isCustomEndActive)
                      ) {
                        handleExitBacktest(true);
                      } else {
                        setDockCollapsed(true);
                      }
                    }}
                    title="Collapse bottom dock"
                    aria-label="Collapse bottom dock"
                    className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              )}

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
                          onPartialClosePosition={handlePartialCloseLivePaperPosition}
                          onSetPositionBreakeven={handleSetPaperPositionBreakeven}
                          onCloseAllPositions={handleCloseAllLivePaperPositions}
                          onCancelOrder={handleCancelPendingOrder}
                          onUpdatePositionNote={(positionId, note) =>
                            applyPaperAccountUpdate((prev) => ({
                              ...prev,
                              positions: prev.positions.map((p) =>
                                p.id === positionId ? { ...p, note } : p
                              ),
                            }))
                          }
                          onUpdateTradeNote={(tradeId, note) =>
                            applyPaperAccountUpdate((prev) => ({
                              ...prev,
                              closedTrades: prev.closedTrades.map((t) =>
                                t.id === tradeId ? { ...t, note } : t
                              ),
                            }))
                          }
                          onDeleteTrade={(tradeId) =>
                            applyPaperAccountUpdate((prev) => ({
                              ...prev,
                              closedTrades: prev.closedTrades.filter((t) => t.id !== tradeId),
                            }))
                          }
                          onReplayTrade={(trade) => void handleReplayJournalTrade(trade)}
                          onOpenJournal={() => {
                            setShowWorkspace(false);
                            setShowScanner(false);
                            setShowJournal(true);
                          }}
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

        {/* CScalp Order Book & Tape (DOM) — stays open alongside Paper Ticket when staging Limit orders */}
        {rightDrawer === 'dom' && !showWorkspace && !showJournal && (
          <OrderBookPanel
            symbol={dataset.symbol}
            exchange={exchange}
            timezone={timezone}
            isSplitHalf={domSplitHalf}
            onToggleSplitHalf={() => setDomSplitHalf((v) => !v)}
            activePosition={activePaperPosition}
            pendingOrders={paperAccount.pendingOrders}
            onPlaceQuickOrder={handlePlaceLivePaperOrder}
            onClosePosition={handleCloseLivePaperPosition}
            onCancelOrder={handleCancelPendingOrder}
            onSelectPrice={(price, suggestedSide) => {
              setPaperTicketPreset({
                side: suggestedSide,
                orderType: 'limit',
                limitPrice: price,
                seq: Date.now(),
              });
              setShowPaperTicket(true);
              showToast(
                'info',
                `Staged Limit ${suggestedSide === 'long' ? 'Long' : 'Short'} at ${price}`
              );
            }}
            onSwitchToCrypto={(sym) => {
              setSymbolInput(sym);
              void loadSymbol(sym, interval, range, exchange);
            }}
            onOpenWatchlist={() => setRightDrawer('watchlist')}
            onClose={() => setRightDrawer(null)}
          />
        )}

        {/* Right Rail: Live Paper Trading Order Ticket */}
        {showPaperTicket && !showWorkspace && !showJournal && (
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
            onPartialClosePosition={handlePartialCloseLivePaperPosition}
            onSetPositionBreakeven={handleSetPaperPositionBreakeven}
            onSetPositionTrailing={handleSetPaperPositionTrailing}
            onUpdatePositionSlTp={(positionId, stopLoss, takeProfit) => {
              const triggered = handleUpdatePaperPositionSlTp(positionId, stopLoss, takeProfit);
              if (!triggered) {
                showToast('info', 'Updated SL / TP levels');
              }
            }}
            onResetAccount={(startingBalance, feePct) => {
              const fresh = createDefaultPaperAccount(startingBalance, feePct);
              paperAccountRef.current = fresh;
              setPaperAccount(fresh);
              showToast('info', `Paper account reset to $${fresh.startingBalance.toLocaleString()}`);
            }}
            preset={paperTicketPreset}
            soundEnabled={paperSoundEnabled}
            onToggleSound={() => {
              const next = !paperSoundEnabledRef.current;
              paperSoundEnabledRef.current = next;
              setPaperSoundEnabled(next);
              savePaperSoundEnabled(next);
              if (next) {
                unlockPaperAudio();
                playPaperTriggerSound('TP');
              }
            }}
            onClosePanel={() => setShowPaperTicket(false)}
          />
        )}

        {/* Single Active Right Drawer Slot: Watchlist | Object Tree | Alerts | DOM */}
        {rightDrawer === 'watchlist' && !showPaperTicket && !showWorkspace && !showJournal && (
          <WatchlistRail
            activeSymbol={dataset.symbol}
            activeExchange={exchange}
            activeDataset={dataset}
            liveTickers={liveTickers}
            onSelectSymbol={(sym) => {
              setSymbolInput(sym);
              setChartTabs((prev) =>
                prev.map((t) => (t.id === activeTabId ? { ...t, symbol: sym } : t))
              );
              if (gridSync.symbol) {
                setGridPanes((prev) => prev.map((p) => ({ ...p, symbol: sym, exchange })));
              }
              loadSymbol(sym, interval, range, exchange);
            }}
            onQuickAlert={(sym, price) => {
              setAlertPrefill({
                kind: 'price',
                symbol: sym,
                targetValue: price,
              });
              setShowPaperTicket(false);
              setRightDrawer('alerts');
            }}
          />
        )}

        {rightDrawer === 'layers' && !showPaperTicket && !showWorkspace && !showJournal && (
          <ObjectTreePanel
            symbol={dataset.symbol}
            drawings={symbolDrawings}
            indicatorChips={quickIndicatorChips}
            strategyTitle={backtestResult.config.title || activeStrategy?.name || ''}
            strategyOnChart={strategyOnChart && appliedCode.trim().length > 0}
            strategyVisible={strategyVisible}
            activePosition={activePaperPosition}
            onFocusDrawing={(id) => {
              setFocusedPaneId('pane-0');
              setFocusedDrawingId(id);
            }}
            onUpdateDrawing={handleUpdateDrawing}
            onDeleteDrawing={handleDeleteDrawing}
            onDuplicateDrawing={handleDuplicateDrawing}
            onReorderDrawing={handleReorderDrawing}
            onEditDrawingSettings={(d) => setEditingTreeDrawing(d)}
            onBulkUpdateDrawings={handleBulkUpdateDrawings}
            onToggleIndicatorVisible={handleToggleQuickIndicatorVisible}
            onOpenIndicatorSettings={(id) => setEditingIndicatorId(id)}
            onRemoveIndicator={handleRemoveQuickIndicator}
            onToggleStrategyVisible={() => setStrategyVisible((v) => !v)}
            onRemoveStrategy={() => {
              setStrategyOnChart(false);
              setFocusedTradeId(null);
            }}
            onClosePosition={handleCloseLivePaperPosition}
            onClose={() => setRightDrawer(null)}
          />
        )}

        {rightDrawer === 'alerts' && !showPaperTicket && !showWorkspace && !showJournal && (
          <AlertsPanel
            symbol={dataset.symbol}
            interval={dataset.interval}
            currentPrice={visibleBars.length > 0 ? visibleBars[visibleBars.length - 1].close : 0}
            drawings={symbolDrawings}
            plots={mergedPlots}
            alerts={alerts}
            logs={alertLogs}
            prefill={alertPrefill}
            onClearPrefill={() => setAlertPrefill(null)}
            onCreateAlert={(rule) => {
              setAlerts((prev) => [rule, ...prev]);
              showToast('success', `Alert created for ${rule.symbol}`);
            }}
            onToggleAlertEnabled={(id) =>
              setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)))
            }
            onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
            onAcknowledgeLogs={() =>
              setAlertLogs((prev) => prev.map((l) => (l.acknowledged ? l : { ...l, acknowledged: true })))
            }
            onClearLogs={() => setAlertLogs([])}
            onJumpToSymbol={(sym) => {
              setSymbolInput(sym);
              void loadSymbol(sym, interval, range, exchange);
            }}
            onClose={() => setRightDrawer(null)}
          />
        )}

        {/* Far-Right Vertical Tool Rail */}
        <aside className="w-11 shrink-0 border-l border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-col items-center py-2.5 gap-1.5 select-none z-20">
          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              setShowPaperTicket(false);
              setRightDrawer((d) => (d === 'watchlist' ? null : 'watchlist'));
            }}
            title="Watchlist"
            aria-label="Toggle watchlist"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              rightDrawer === 'watchlist' && !showPaperTicket && !showWorkspace && !showJournal
                ? 'bg-[#27272a]/10 dark:bg-white/12 text-[#111113] dark:text-white'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <List className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              setRightDrawer((d) => (d === 'dom' ? null : 'dom'));
            }}
            title="Order Book & Tape (DOM)"
            aria-label="Toggle order book and tape"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              rightDrawer === 'dom' && !showWorkspace && !showJournal
                ? 'bg-[#2962ff]/15 text-[#2962ff]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              setShowPaperTicket(false);
              setRightDrawer((d) => (d === 'alerts' ? null : 'alerts'));
            }}
            title="Alerts"
            aria-label="Toggle alerts panel"
            className={`relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              rightDrawer === 'alerts' && !showPaperTicket && !showWorkspace && !showJournal
                ? 'bg-amber-500/15 text-amber-500'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Bell className="w-[17px] h-[17px]" />
            {unreadAlertCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-500 text-[9px] font-bold text-white flex items-center justify-center font-mono">
                {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              setShowPaperTicket(false);
              setRightDrawer((d) => (d === 'layers' ? null : 'layers'));
            }}
            title="Object Tree & Drawing Layers"
            aria-label="Toggle object tree"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              rightDrawer === 'layers' && !showPaperTicket && !showWorkspace && !showJournal
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Layers3 className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              if (layout === 'dock') {
                setDockTab('tester');
                setDockCollapsed((c) => (dockTab === 'tester' ? !c : false));
              } else {
                setLayout('dock');
                setDockTab('tester');
                setDockCollapsed(false);
              }
            }}
            title="Strategy Tester"
            aria-label="Open strategy tester"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              !showWorkspace && !showJournal && layout === 'dock' && !dockCollapsed && dockTab === 'tester'
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Activity className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              setShowPaperTicket((prev) => {
                const next = !prev;
                if (next && layout === 'dock') {
                  setDockCollapsed(false);
                  setDockTab('paper');
                }
                return next;
              });
            }}
            title="Paper Trading Ticket"
            aria-label="Toggle paper trading"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showPaperTicket && !showWorkspace && !showJournal
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Wallet className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowScanner(false);
              setShowJournal((v) => !v);
            }}
            title="Trade Journal & P&L Calendar"
            aria-label="Toggle trade journal"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showJournal && !showWorkspace
                ? 'bg-[#2962ff]/15 text-[#2962ff]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Calendar className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setShowJournal(false);
              if (layout === 'dock') {
                setDockTab('editor');
                setDockCollapsed((c) => (dockTab === 'editor' ? !c : false));
              } else {
                setLayout('dock');
                setDockTab('editor');
                setDockCollapsed(false);
              }
            }}
            title="Pine Script Editor"
            aria-label="Open Pine Script editor"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              !showWorkspace && !showJournal && layout === 'dock' && !dockCollapsed && dockTab === 'editor'
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Code2 className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowJournal(false);
              setShowWorkspace((v) => !v);
            }}
            title="Multi-Pair Workspace"
            aria-label="Toggle workspace"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showWorkspace
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Layers className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (showIndicatorsMenu && indicatorsMenuTab === 'indicators') {
                setShowIndicatorsMenu(false);
              } else {
                setIndicatorsMenuTab('indicators');
                setShowIndicatorsMenu(true);
              }
            }}
            title="Indicators Library"
            aria-label="Open indicators library"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showIndicatorsMenu && indicatorsMenuTab === 'indicators'
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-[17px] h-[17px]" />
          </button>

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => {
              if (layout !== 'dock') setLayout('dock');
              setDockCollapsed((c) => !c);
            }}
            title={dockCollapsed ? 'Show bottom dock' : 'Hide bottom dock'}
            aria-label="Toggle bottom dock"
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              !dockCollapsed && layout === 'dock'
                ? 'bg-[#27272a]/10 dark:bg-white/12 text-[#111113] dark:text-white'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <PanelBottom className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title="Chart & Studio Settings"
            aria-label="Open settings"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
          >
            <Settings className="w-[17px] h-[17px]" />
          </button>
        </aside>
      </main>

      {/* Bottom Slim Date-Range & Live UTC Clock Footer Bar */}
      <footer className="h-8 px-3 border-t border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex items-center justify-between gap-3 shrink-0 select-none">
        <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setShowWorkspace(false);
              setLayout('dock');
              setDockCollapsed((c) => !c);
            }}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 mr-2 text-[11px] font-medium text-[#71717a] dark:text-[#9a9aa0] hover:text-[#111113] dark:hover:text-white rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <BarChart2 className="w-3 h-3" />
            <span>{dockCollapsed ? 'Tester' : 'Hide Dock'}</span>
          </button>
          <div className="w-px h-3 bg-[#e4e4e7] dark:bg-[#262629] mr-2 shrink-0" />
          {(['1D', '7D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'ALL'] as const).map((key) => {
            const active = activeQuickRange === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleApplyQuickRange(key)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[#111113] dark:text-white bg-[#f4f4f6] dark:bg-[#26262a]'
                    : 'text-[#71717a] dark:text-[#8e8e94] hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                {key}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums text-[#71717a] dark:text-[#a1a1aa]">
          {loadingData && <span className="hidden sm:inline text-[#0fa981]">Loading...</span>}
          <button
            type="button"
            onClick={() => setShowTimezoneModal(true)}
            title={`Time zone: ${timezone} (${getTimezoneOffsetLabel(timezone)}) · Click to change`}
            aria-label="Change chart time zone"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums text-[#71717a] dark:text-[#a1a1aa] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#2a2a2e] transition-all cursor-pointer group"
          >
            <FooterClock timezone={timezone} />
            <span className="px-1.5 py-0.2 text-[10px] rounded bg-[#f4f4f6] dark:bg-[#26262a] text-[#71717a] dark:text-[#9a9aa0] border border-[#e4e4e7] dark:border-[#323236] group-hover:border-[#0fa981]/50 group-hover:text-[#0fa981]">
              {getTimezoneOffsetLabel(timezone)}
            </span>
          </button>
        </div>
      </footer>

      {/* Symbol & Exchange Search Modal */}
      {symbolSearchMode && (
        <SymbolSearchModal
          activeSymbol={dataset.symbol}
          activeExchange={exchange}
          mode={symbolSearchMode}
          onSelect={handleSymbolSearchSelect}
          onClose={() => setSymbolSearchMode(null)}
        />
      )}

      {/* Save-As Modal for new scripts & built-in presets */}
      {showSaveDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#18181a] p-5 shadow-2xl">
            <h2 className="text-sm font-semibold text-[#111113] dark:text-white">
              {backtestResult.config.isIndicator ? 'Save Indicator' : 'Save Strategy'}
            </h2>
            <p className="text-xs text-[#71717a] mt-1">
              {activeStrategy?.builtIn
                ? 'Built-in templates remain unchanged. Name your custom copy to save it to your library.'
                : 'Name your Pine Script to save it to your library.'}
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
              className="mt-3 w-full px-3 py-2 text-sm bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded-md text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
            />
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveDialog(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveAs}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded-md cursor-pointer"
              >
                {activeStrategy?.builtIn ? 'Save Copy' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Indicator / Strategy Name Modal */}
      {newScriptType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#18181a] p-5 shadow-2xl">
            <h2 className="text-sm font-semibold text-[#111113] dark:text-white">
              {newScriptType === 'indicator' ? 'New Indicator' : 'New Strategy'}
            </h2>
            <label className="block text-xs font-medium text-[#71717a] mt-2 mb-1">
              {newScriptType === 'indicator' ? 'Indicator name' : 'Strategy name'}
            </label>
            <input
              type="text"
              autoFocus
              value={newScriptNameDraft}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setNewScriptNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmNewScript();
                if (e.key === 'Escape') setNewScriptType(null);
              }}
              placeholder={newScriptType === 'indicator' ? 'Indicator name' : 'Strategy name'}
              className="w-full px-3 py-2 text-sm bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded-md text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
            />
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewScriptType(null)}
                className="px-3 py-1.5 text-xs font-medium text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmNewScript}
                disabled={!newScriptNameDraft.trim()}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-50 disabled:cursor-not-allowed rounded-md cursor-pointer"
              >
                Create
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
          timezone={timezone}
          onChangeTimezone={handleSelectTimezone}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* OHLCV & Indicator Table View Modal */}
      {showTableView && (
        <TableViewModal
          symbol={dataset.symbol}
          timeframe={dataset.interval}
          timezone={timezone}
          bars={primaryTransformed.bars}
          plots={pane0HideIndicators ? EMPTY_PLOTS : mergedPlots}
          onClose={() => setShowTableView(false)}
        />
      )}

      {/* Chart Timezone Selector Modal */}
      {showTimezoneModal && (
        <TimezoneModal
          activeTimezone={timezone}
          onSelectTimezone={handleSelectTimezone}
          onClose={() => setShowTimezoneModal(false)}
        />
      )}

      {/* Drawing Settings Modal opened from Object Tree */}
      {editingTreeDrawing && (
        <DrawingSettingsModal
          drawing={editingTreeDrawing}
          onUpdate={(updated) => {
            handleUpdateDrawing(updated);
            setEditingTreeDrawing(updated);
          }}
          onDelete={(id) => {
            handleDeleteDrawing(id);
            setEditingTreeDrawing(null);
          }}
          onClose={() => setEditingTreeDrawing(null)}
        />
      )}

      {/* Keyboard Shortcuts Cheat Sheet Modal */}
      {showHotkeys && (
        <HotkeysModal
          hotkeysEnabled={hotkeysEnabled}
          onToggleHotkeys={() => setHotkeysEnabled((v) => !v)}
          onClose={() => setShowHotkeys(false)}
        />
      )}

      {/* Historical Data Download Modal (From → Present) */}
      {showHistoryModal && (
        <HistoricalDataModal
          initialSymbol={dataset.symbol}
          initialInterval={dataset.interval}
          initialExchange={exchange}
          initialFromDate={backtestStartDate || undefined}
          onLoadDataset={handleLoadHistoricalDataset}
          onClose={() => setShowHistoryModal(false)}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-md border text-xs font-medium shadow-lg bg-white dark:bg-[#18181a] border-[#e4e4e7] dark:border-[#262629] text-[#121212] dark:text-[#e4e4e7]">
          {toast.kind === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-[#e53945] shrink-0" />
          ) : (
            <Check className="w-3.5 h-3.5 text-[#0fa981] shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
