import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BarChart2,
  Copy,
  Download,
  FolderOpen,
  Hand,
  Loader2,
  Play,
  Plus,
  Rewind,
  Save,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  CCXT_EXCHANGES,
  fetchMarketDataset,
  isCryptoPair,
  TICKER_PRESETS,
  TIMEFRAME_OPTIONS,
} from '../data/marketData';
import { runPineBacktest } from '../engine/pineEngine';
import type {
  BacktestResult,
  CcxtExchangeId,
  DateRange,
  ManualBacktestState,
  MarketDataset,
  PineInputOverrides,
  SavedStrategy,
  SavedWorkspace,
  Timeframe,
} from '../types/trading';
import {
  downloadTextFile,
  formatCurrency,
  formatPct,
  formatSignedCurrency,
} from '../utils/storage';
import { ManualBacktestPane } from './ManualBacktestPane';

const SAVED_WORKSPACES_KEY = 'pinebench.saved_workspaces.v1';
const ACTIVE_WORKSPACE_KEY = 'pinebench.active_workspace_id.v1';
const DEFAULT_PAIRS = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT', 'DOGE/USDT'];

function createDefaultManualState(
  symbol: string,
  initialCapital = 10000,
  sizePct = 25,
  stopLossPct = 2,
  takeProfitPct = 4,
  feePct = 0.05
): ManualBacktestState {
  return {
    symbol: symbol || 'BTC/USDT',
    initialCapital,
    sizePct,
    stopLossPct,
    takeProfitPct,
    feePct,
    barIndex: 25,
    showStrategySignals: true,
    trades: [],
  };
}

const PAIR_PACKS: Array<{ label: string; pairs: string[] }> = [
  { label: 'Top Crypto', pairs: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT', 'DOGE/USDT'] },
  { label: 'DeFi & L1s', pairs: ['AVAX/USDT', 'LINK/USDT', 'ADA/USDT', 'SUI/USDT', 'ARB/USDT', 'OP/USDT'] },
  { label: 'Equities', pairs: ['SPY', 'QQQ', 'AAPL', 'NVDA'] },
];

type SortKey =
  | 'symbol'
  | 'netProfitPct'
  | 'buyHoldReturnPct'
  | 'alphaPct'
  | 'maxDrawdownPct'
  | 'sharpeRatio'
  | 'profitFactor'
  | 'winRatePct'
  | 'totalTrades';

interface PairBacktestRow {
  symbol: string;
  exchange: CcxtExchangeId;
  timeframe: Timeframe;
  source: MarketDataset['source'];
  barsCount: number;
  dateSpan: string;
  dataset: MarketDataset;
  result: BacktestResult;
  error?: string;
}

interface PairWorkspaceProps {
  strategies: SavedStrategy[];
  activeStrategyId: string;
  activeCode: string;
  defaultExchange: CcxtExchangeId;
  defaultTimeframe: Timeframe;
  defaultRange: DateRange;
  defaultStartDate: string;
  defaultEndDate: string;
  inputOverrides: PineInputOverrides;
  isDark: boolean;
  onOpenOnChart: (opts: {
    symbol: string;
    exchange: CcxtExchangeId;
    timeframe: Timeframe;
    strategyId: string;
    dataset: MarketDataset;
    startDate: string;
    endDate: string;
    startReplay?: boolean;
  }) => void;
  onClose: () => void;
}

function loadSavedWorkspaces(): SavedWorkspace[] {
  try {
    const raw = window.localStorage.getItem(SAVED_WORKSPACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (ws): ws is SavedWorkspace =>
          Boolean(ws) &&
          typeof ws.id === 'string' &&
          typeof ws.name === 'string' &&
          Array.isArray(ws.pairs)
      )
      .map((ws) => ({
        ...ws,
        mode: ws.mode === 'manual' ? 'manual' : 'auto',
      }));
  } catch {
    return [];
  }
}

function persistSavedWorkspaces(list: SavedWorkspace[]): void {
  try {
    window.localStorage.setItem(SAVED_WORKSPACES_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function persistActiveWorkspaceId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, id);
    else window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    // ignore
  }
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(ts).toLocaleDateString();
}

function EquitySparkline({ values, positive }: { values: number[]; positive: boolean }) {
  if (values.length < 2) return <span className="text-[#7a7a82]">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 96;
  const h = 26;
  const step = Math.max(1, Math.floor(values.length / 48));
  const sampled: number[] = [];
  for (let i = 0; i < values.length; i += step) sampled.push(values[i]);
  if (sampled[sampled.length - 1] !== values[values.length - 1]) {
    sampled.push(values[values.length - 1]);
  }
  const pts = sampled
    .map((v, idx) => {
      const x = (idx / Math.max(1, sampled.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = positive ? '#0fa981' : '#e53945';
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0">
      <polyline fill="none" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" points={pts} />
    </svg>
  );
}

export const PairWorkspace: React.FC<PairWorkspaceProps> = ({
  strategies,
  activeStrategyId,
  activeCode,
  defaultExchange,
  defaultTimeframe,
  defaultRange,
  defaultStartDate,
  defaultEndDate,
  inputOverrides,
  isDark,
  onOpenOnChart,
  onClose,
}) => {
  const [savedWorkspaces, setSavedWorkspaces] = useState<SavedWorkspace[]>(() =>
    loadSavedWorkspaces()
  );
  // Start in the Workspace Hub so clicking "Workspace" immediately lets you choose:
  // Backtest a Strategy OR Manual Paper Trading, or open any saved workspace.
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [hubFilter, setHubFilter] = useState<'all' | 'auto' | 'manual'>('all');
  const [creatingMode, setCreatingMode] = useState<'auto' | 'manual' | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Create-form fields
  const [draftName, setDraftName] = useState('');
  const [draftExchange, setDraftExchange] = useState<CcxtExchangeId>(defaultExchange);
  const [draftTimeframe, setDraftTimeframe] = useState<Timeframe>(defaultTimeframe);
  const [draftStrategyId, setDraftStrategyId] = useState<string>(activeStrategyId);
  const [draftPairs, setDraftPairs] = useState<string[]>(DEFAULT_PAIRS);
  const [draftSinglePair, setDraftSinglePair] = useState<string>('BTC/USDT');
  const [draftPairInput, setDraftPairInput] = useState('');
  const [draftStartDate, setDraftStartDate] = useState(defaultStartDate);
  const [draftEndDate, setDraftEndDate] = useState(defaultEndDate);
  const [draftCapital, setDraftCapital] = useState(10000);
  const [draftSizePct, setDraftSizePct] = useState(25);
  const [draftSlPct, setDraftSlPct] = useState(2);
  const [draftTpPct, setDraftTpPct] = useState(4);

  // Active workspace batch backtest state
  const [pairDraft, setPairDraft] = useState('');
  const [rows, setRows] = useState<PairBacktestRow[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; current: string }>({
    done: 0,
    total: 0,
    current: '',
  });
  const [sortKey, setSortKey] = useState<SortKey>('netProfitPct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const cancelRef = useRef(false);

  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const flashFeedback = (msg: string) => {
    setSaveFeedback(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setSaveFeedback(null), 2000);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    persistSavedWorkspaces(savedWorkspaces);
  }, [savedWorkspaces]);

  useEffect(() => {
    persistActiveWorkspaceId(activeWorkspaceId);
  }, [activeWorkspaceId]);

  const activeWorkspace = useMemo(
    () =>
      activeWorkspaceId
        ? savedWorkspaces.find((w) => w.id === activeWorkspaceId) ?? null
        : null,
    [savedWorkspaces, activeWorkspaceId]
  );

  const activeWorkspaceIdRef = useRef(activeWorkspaceId);
  activeWorkspaceIdRef.current = activeWorkspaceId;

  const updateActiveWorkspace = useCallback(
    (updater: (ws: SavedWorkspace) => SavedWorkspace) => {
      const targetId = activeWorkspaceIdRef.current;
      if (!targetId) return;
      setSavedWorkspaces((prev) =>
        prev.map((ws) => (ws.id === targetId ? { ...updater(ws), updatedAt: Date.now() } : ws))
      );
    },
    []
  );

  const handleChangeManualState = useCallback(
    (nextManual: ManualBacktestState) => {
      updateActiveWorkspace((ws) => ({ ...ws, manual: nextManual }));
    },
    [updateActiveWorkspace]
  );

  const openCreateForm = (mode: 'auto' | 'manual') => {
    const stratName =
      strategies.find((s) => s.id === activeStrategyId)?.name ?? 'Strategy';
    setCreatingMode(mode);
    setDraftName(
      mode === 'manual' ? `${draftSinglePair} Paper Test` : `${stratName} Backtest`
    );
    setDraftExchange(defaultExchange);
    setDraftTimeframe(defaultTimeframe);
    setDraftStrategyId(activeStrategyId);
    setDraftStartDate(defaultStartDate);
    setDraftEndDate(defaultEndDate);
    setDraftPairInput('');
    if (mode === 'auto' && draftPairs.length === 0) setDraftPairs(DEFAULT_PAIRS);
  };

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingMode) return;
    const id = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const pairsList =
      creatingMode === 'manual'
        ? [draftSinglePair.trim().toUpperCase() || 'BTC/USDT']
        : draftPairs.length > 0
          ? draftPairs
          : DEFAULT_PAIRS;
    const cleanName =
      draftName.trim() ||
      (creatingMode === 'manual' ? `${pairsList[0]} Paper Test` : 'Strategy Backtest');

    const newWs: SavedWorkspace = {
      id,
      name: cleanName,
      mode: creatingMode,
      pairs: pairsList,
      exchange: draftExchange,
      timeframe: draftTimeframe,
      strategyId: draftStrategyId,
      startDate: draftStartDate,
      endDate: draftEndDate,
      manual: createDefaultManualState(
        pairsList[0],
        Math.max(100, draftCapital || 10000),
        Math.max(1, Math.min(100, draftSizePct || 25)),
        Math.max(0, draftSlPct || 0),
        Math.max(0, draftTpPct || 0)
      ),
      updatedAt: Date.now(),
    };

    setSavedWorkspaces((prev) => [newWs, ...prev]);
    setActiveWorkspaceId(id);
    setCreatingMode(null);
    setRows([]);
    flashFeedback(`Created "${cleanName}"`);
  };

  const handleDuplicateWorkspace = (ws: SavedWorkspace) => {
    const id = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const copy: SavedWorkspace = {
      ...ws,
      id,
      name: `${ws.name} Copy`,
      manual: {
        ...ws.manual,
        trades: [...ws.manual.trades],
      },
      updatedAt: Date.now(),
    };
    setSavedWorkspaces((prev) => [copy, ...prev]);
    flashFeedback(`Duplicated "${ws.name}"`);
  };

  const handleDeleteWorkspace = (id: string) => {
    setSavedWorkspaces((prev) => prev.filter((w) => w.id !== id));
    if (activeWorkspaceId === id) setActiveWorkspaceId(null);
    setDeleteTargetId(null);
  };

  // Spawn or jump straight into a Paper Trading workspace for a specific pair from an Auto Backtest row
  const launchPaperTradingForPair = (sym: string, sourceWs: SavedWorkspace) => {
    const id = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const paperWs: SavedWorkspace = {
      id,
      name: `${sym} Paper Test`,
      mode: 'manual',
      pairs: [sym],
      exchange: sourceWs.exchange,
      timeframe: sourceWs.timeframe,
      strategyId: sourceWs.strategyId,
      startDate: sourceWs.startDate,
      endDate: sourceWs.endDate,
      manual: createDefaultManualState(sym, 10000, 25, 2, 4),
      updatedAt: Date.now(),
    };
    setSavedWorkspaces((prev) => [paperWs, ...prev]);
    setActiveWorkspaceId(id);
    flashFeedback(`Started paper trading ${sym}`);
  };

  const filteredWorkspaces = useMemo(() => {
    const sorted = [...savedWorkspaces].sort((a, b) => b.updatedAt - a.updatedAt);
    if (hubFilter === 'all') return sorted;
    return sorted.filter((ws) => ws.mode === hubFilter);
  }, [savedWorkspaces, hubFilter]);

  const selectedStrategy = useMemo(() => {
    const sId = activeWorkspace?.strategyId ?? activeStrategyId;
    return strategies.find((s) => s.id === sId) ?? strategies[0];
  }, [strategies, activeWorkspace?.strategyId, activeStrategyId]);

  const codeToRun =
    activeWorkspace && activeWorkspace.strategyId === activeStrategyId
      ? activeCode
      : selectedStrategy?.code ?? activeCode;

  const addDraftPair = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    if (!draftPairs.includes(clean)) setDraftPairs((prev) => [...prev, clean]);
    setDraftPairInput('');
  };

  const addActivePair = (raw: string) => {
    if (!activeWorkspace) return;
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    if (!activeWorkspace.pairs.includes(clean)) {
      updateActiveWorkspace((ws) => ({ ...ws, pairs: [...ws.pairs, clean] }));
    }
    setPairDraft('');
  };

  const removeActivePair = (sym: string) => {
    if (!activeWorkspace) return;
    updateActiveWorkspace((ws) => ({
      ...ws,
      pairs: ws.pairs.filter((p) => p !== sym),
    }));
    setRows((prev) => prev.filter((r) => r.symbol !== sym));
  };

  const runBatch = async () => {
    if (!activeWorkspace || activeWorkspace.pairs.length === 0 || running) return;
    const ws = activeWorkspace;
    cancelRef.current = false;
    setRunning(true);
    setRows([]);
    setProgress({ done: 0, total: ws.pairs.length, current: ws.pairs[0] });

    const sinceMs = ws.startDate ? Date.parse(`${ws.startDate}T00:00:00Z`) : undefined;
    const validSince =
      typeof sinceMs === 'number' && Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs : undefined;
    const overridesToUse = ws.strategyId === activeStrategyId ? inputOverrides : {};
    const nextRows: PairBacktestRow[] = [];

    for (let i = 0; i < ws.pairs.length; i++) {
      if (cancelRef.current) break;
      const sym = ws.pairs[i];
      setProgress({ done: i, total: ws.pairs.length, current: sym });

      try {
        const fetched = await fetchMarketDataset(
          sym,
          ws.timeframe,
          defaultRange,
          ws.exchange,
          isCryptoPair(sym) ? validSince : undefined
        );
        if (cancelRef.current) break;

        let workingBars = fetched.bars;
        if (ws.startDate || ws.endDate) {
          const sliced = fetched.bars.filter((b) => {
            const d = b.date.slice(0, 10);
            if (ws.startDate && d < ws.startDate) return false;
            if (ws.endDate && d > ws.endDate) return false;
            return true;
          });
          if (sliced.length >= 5) workingBars = sliced;
        }

        const result = runPineBacktest(codeToRun, workingBars, fetched.interval, overridesToUse);
        const dateSpan =
          workingBars.length > 0
            ? `${workingBars[0].date.slice(0, 10)} → ${workingBars[workingBars.length - 1].date.slice(0, 10)}`
            : '';

        const row: PairBacktestRow = {
          symbol: fetched.symbol,
          exchange: ws.exchange,
          timeframe: ws.timeframe,
          source: fetched.source,
          barsCount: workingBars.length,
          dateSpan,
          dataset: fetched,
          result,
        };
        nextRows.push(row);
        setRows([...nextRows]);
      } catch (err) {
        const fallbackMsg = err instanceof Error ? err.message : 'Backtest failed';
        setRows((prev) => [
          ...prev,
          {
            symbol: sym,
            exchange: ws.exchange,
            timeframe: ws.timeframe,
            source: 'reference',
            barsCount: 0,
            dateSpan: '—',
            dataset: {
              symbol: sym,
              name: sym,
              currency: 'USDT',
              exchange: ws.exchange,
              interval: ws.timeframe,
              range: 'custom',
              source: 'reference',
              bars: [],
            },
            result: runPineBacktest(codeToRun, [], ws.timeframe, overridesToUse),
            error: fallbackMsg,
          },
        ]);
      }

      setProgress({ done: i + 1, total: ws.pairs.length, current: sym });
    }

    setRunning(false);
  };

  const sortedRows = useMemo(() => {
    const mul = sortDir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (a.error && !b.error) return 1;
      if (!a.error && b.error) return -1;
      if (sortKey === 'symbol') return a.symbol.localeCompare(b.symbol) * mul;
      const ma = a.result.metrics;
      const mb = b.result.metrics;
      const getVal = (m: typeof ma) => {
        switch (sortKey) {
          case 'netProfitPct':
            return m.netProfitPct;
          case 'buyHoldReturnPct':
            return m.buyHoldReturnPct;
          case 'alphaPct':
            return m.alphaPct;
          case 'maxDrawdownPct':
            return m.maxDrawdownPct;
          case 'sharpeRatio':
            return m.sharpeRatio;
          case 'profitFactor':
            return Number.isFinite(m.all.profitFactor) ? m.all.profitFactor : 0;
          case 'winRatePct':
            return m.all.winRatePct;
          case 'totalTrades':
            return m.all.totalTrades;
        }
      };
      return (getVal(ma) - getVal(mb)) * mul;
    });
  }, [rows, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'symbol' ? 'asc' : 'desc');
    }
  };

  const validRows = useMemo(() => rows.filter((r) => !r.error && r.barsCount > 0), [rows]);

  const summary = useMemo(() => {
    if (validRows.length === 0) return null;
    const best = [...validRows].sort(
      (a, b) => b.result.metrics.netProfitPct - a.result.metrics.netProfitPct
    )[0];
    const avgReturn =
      validRows.reduce((s, r) => s + r.result.metrics.netProfitPct, 0) / validRows.length;
    const avgSharpe =
      validRows.reduce((s, r) => s + r.result.metrics.sharpeRatio, 0) / validRows.length;
    const profitableCount = validRows.filter((r) => r.result.metrics.netProfit > 0).length;
    return { best, avgReturn, avgSharpe, profitableCount };
  }, [validRows]);

  const handleExportCsv = () => {
    if (!activeWorkspace || sortedRows.length === 0) return;
    const header = [
      'Pair',
      'Exchange',
      'Timeframe',
      'Source',
      'Bars',
      'Date Span',
      'Net Profit (%)',
      'Net Profit ($)',
      'Buy & Hold (%)',
      'Alpha (%)',
      'Max Drawdown (%)',
      'Sharpe',
      'Profit Factor',
      'Win Rate (%)',
      'Total Trades',
    ].join(',');
    const lines = sortedRows.map((r) => {
      const m = r.result.metrics;
      const pf = Number.isFinite(m.all.profitFactor) ? m.all.profitFactor.toFixed(2) : '';
      return [
        r.symbol,
        r.exchange,
        r.timeframe,
        r.source,
        r.barsCount,
        `"${r.dateSpan}"`,
        m.netProfitPct.toFixed(2),
        m.netProfit.toFixed(2),
        m.buyHoldReturnPct.toFixed(2),
        m.alphaPct.toFixed(2),
        m.maxDrawdownPct.toFixed(2),
        m.sharpeRatio.toFixed(2),
        pf,
        m.all.winRatePct.toFixed(1),
        m.all.totalTrades,
      ].join(',');
    });
    const safeName = activeWorkspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    downloadTextFile(
      `${safeName}_${activeWorkspace.timeframe}.csv`,
      [header, ...lines].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  // =========================================================================
  // VIEW 1: WORKSPACE HUB (Create Backtest / Paper Trading + Saved List)
  // =========================================================================
  if (!activeWorkspace) {
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] overflow-hidden">
        {/* Hub Header */}
        <div className="px-5 py-3 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-4 h-4 text-[#2962ff]" />
            <h1 className="text-sm font-bold text-[#121212] dark:text-white">Workspaces</h1>
            <span className="hidden sm:inline text-xs text-[#7a7a82]">
              Create a strategy backtest or a manual paper trading session
            </span>
          </div>
          <div className="flex items-center gap-2">
            {saveFeedback && (
              <span className="text-[11px] font-medium text-[#0fa981]">{saveFeedback}</span>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Back to Superchart"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/70 dark:hover:bg-[#262629] rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Chart</span>
            </button>
          </div>
        </div>

        {/* Hub Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Two Clear Creation Cards */}
            {!creatingMode && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => openCreateForm('auto')}
                  className="group text-left p-5 rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] hover:border-[#2962ff] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-9 h-9 rounded-md bg-[#2962ff]/12 text-[#2962ff] dark:text-[#5b8cff] flex items-center justify-center">
                      <BarChart2 className="w-5 h-5" />
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#2962ff] group-hover:bg-[#1e53e5] rounded">
                      <Plus className="w-3.5 h-3.5" />
                      Create
                    </span>
                  </div>
                  <h2 className="mt-3 text-sm font-bold text-[#121212] dark:text-white">
                    Backtest a Strategy
                  </h2>
                  <p className="mt-1 text-xs text-[#7a7a82] leading-relaxed">
                    Run your Pine Script v6 strategy automatically across one or multiple pairs to
                    compare net profit, drawdown, win rate, Sharpe ratio, and equity curves.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => openCreateForm('manual')}
                  className="group text-left p-5 rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] hover:border-[#0fa981] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-9 h-9 rounded-md bg-[#0fa981]/15 text-[#0fa981] flex items-center justify-center">
                      <Hand className="w-5 h-5" />
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#0fa981] group-hover:bg-[#077d69] rounded">
                      <Plus className="w-3.5 h-3.5" />
                      Create
                    </span>
                  </div>
                  <h2 className="mt-3 text-sm font-bold text-[#121212] dark:text-white">
                    Manual Paper Trading
                  </h2>
                  <p className="mt-1 text-xs text-[#7a7a82] leading-relaxed">
                    Test your strategy manually like real paper trading. Replay candles bar by bar,
                    place Long/Short orders with SL/TP, track live P&amp;L, and save your journal.
                  </p>
                </button>
              </div>
            )}

            {/* Inline Create Workspace Setup Form */}
            {creatingMode && (
              <form
                onSubmit={handleCreateWorkspace}
                className="p-5 rounded-lg border border-[#2962ff]/40 bg-[#f4f4f6] dark:bg-[#18181a] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {creatingMode === 'manual' ? (
                      <Hand className="w-4 h-4 text-[#0fa981]" />
                    ) : (
                      <BarChart2 className="w-4 h-4 text-[#2962ff]" />
                    )}
                    <h2 className="text-sm font-bold text-[#121212] dark:text-white">
                      {creatingMode === 'manual'
                        ? 'New Manual Paper Trading Workspace'
                        : 'New Strategy Backtest Workspace'}
                    </h2>
                  </div>
                  <div className="inline-flex items-center p-0.5 rounded bg-[#e4e4e7]/70 dark:bg-[#121212]">
                    <button
                      type="button"
                      onClick={() => setCreatingMode('auto')}
                      className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                        creatingMode === 'auto'
                          ? 'bg-white dark:bg-[#262629] text-[#121212] dark:text-white'
                          : 'text-[#7a7a82]'
                      }`}
                    >
                      Strategy Backtest
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatingMode('manual')}
                      className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                        creatingMode === 'manual'
                          ? 'bg-white dark:bg-[#262629] text-[#0fa981]'
                          : 'text-[#7a7a82]'
                      }`}
                    >
                      Paper Trading
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#7a7a82]">Workspace Name</span>
                    <input
                      type="text"
                      autoFocus
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder={
                        creatingMode === 'manual'
                          ? 'e.g. BTC Breakout Paper Test'
                          : 'e.g. Trend Strategy Multi-Pair'
                      }
                      className="px-2.5 py-1.5 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#7a7a82]">Exchange</span>
                    <select
                      value={draftExchange}
                      onChange={(e) => setDraftExchange(e.target.value as CcxtExchangeId)}
                      className="px-2 py-1.5 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    >
                      {CCXT_EXCHANGES.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#7a7a82]">Timeframe</span>
                    <select
                      value={draftTimeframe}
                      onChange={(e) => setDraftTimeframe(e.target.value as Timeframe)}
                      className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    >
                      {TIMEFRAME_OPTIONS.map((tf) => (
                        <option key={tf.id} value={tf.id}>
                          {tf.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#7a7a82]">
                      Pine Script Strategy
                    </span>
                    <select
                      value={draftStrategyId}
                      onChange={(e) => setDraftStrategyId(e.target.value)}
                      className="px-2 py-1.5 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    >
                      {strategies.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#7a7a82]">Start Date (opt)</span>
                    <input
                      type="date"
                      value={draftStartDate}
                      onChange={(e) => setDraftStartDate(e.target.value)}
                      className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#7a7a82]">End Date (opt)</span>
                    <input
                      type="date"
                      value={draftEndDate}
                      min={draftStartDate || undefined}
                      onChange={(e) => setDraftEndDate(e.target.value)}
                      className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    />
                  </label>
                </div>

                {creatingMode === 'manual' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-1 border-t border-[#e4e4e7] dark:border-[#262629]">
                    <label className="col-span-2 sm:col-span-1 flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-[#7a7a82]">Pair</span>
                      <input
                        type="text"
                        list="create-pair-presets"
                        value={draftSinglePair}
                        onChange={(e) => setDraftSinglePair(e.target.value.toUpperCase())}
                        placeholder="BTC/USDT"
                        className="px-2 py-1.5 font-mono uppercase bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-[#7a7a82]">Start Balance ($)</span>
                      <input
                        type="number"
                        min={100}
                        step={500}
                        value={draftCapital}
                        onChange={(e) => setDraftCapital(Number(e.target.value) || 10000)}
                        className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-[#7a7a82]">Order Size (%)</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={draftSizePct}
                        onChange={(e) => setDraftSizePct(Number(e.target.value) || 25)}
                        className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-[#7a7a82]">Default SL (%)</span>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={draftSlPct}
                        onChange={(e) => setDraftSlPct(Math.max(0, Number(e.target.value) || 0))}
                        className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-[#7a7a82]">Default TP (%)</span>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={draftTpPct}
                        onChange={(e) => setDraftTpPct(Math.max(0, Number(e.target.value) || 0))}
                        className="px-2 py-1.5 font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="space-y-2 pt-2 border-t border-[#e4e4e7] dark:border-[#262629]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium text-[#7a7a82]">Pairs:</span>
                      <input
                        type="text"
                        list="create-pair-presets"
                        value={draftPairInput}
                        onChange={(e) => setDraftPairInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addDraftPair(draftPairInput);
                          }
                        }}
                        placeholder="Add pair (e.g. SOL/USDT)"
                        className="w-44 px-2 py-1 text-xs font-mono uppercase bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                      />
                      <button
                        type="button"
                        onClick={() => addDraftPair(draftPairInput)}
                        className="px-2 py-1 text-xs font-medium rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] hover:border-[#2962ff] cursor-pointer"
                      >
                        Add
                      </button>
                      <div className="flex items-center gap-1 border-l border-[#e4e4e7] dark:border-[#262629] pl-2">
                        {PAIR_PACKS.map((pack) => (
                          <button
                            key={pack.label}
                            type="button"
                            onClick={() => setDraftPairs(pack.pairs)}
                            className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer"
                          >
                            {pack.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {draftPairs.map((sym) => (
                        <span
                          key={sym}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[11px] font-mono font-semibold"
                        >
                          {sym}
                          <button
                            type="button"
                            onClick={() => setDraftPairs((prev) => prev.filter((p) => p !== sym))}
                            className="text-[#7a7a82] hover:text-[#e53945] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <datalist id="create-pair-presets">
                  {TICKER_PRESETS.map((t) => (
                    <option key={t.symbol} value={t.symbol}>
                      {t.name}
                    </option>
                  ))}
                </datalist>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreatingMode(null)}
                    className="px-3 py-1.5 text-xs font-medium text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={`px-4 py-1.5 text-xs font-semibold text-white rounded cursor-pointer ${
                      creatingMode === 'manual'
                        ? 'bg-[#0fa981] hover:bg-[#077d69]'
                        : 'bg-[#2962ff] hover:bg-[#1e53e5]'
                    }`}
                  >
                    {creatingMode === 'manual'
                      ? 'Create & Start Paper Trading'
                      : 'Create & Open Backtest'}
                  </button>
                </div>
              </form>
            )}

            {/* Saved Workspaces List */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#7a7a82]">
                  Saved Workspaces ({savedWorkspaces.length})
                </h3>
                {savedWorkspaces.length > 0 && (
                  <div className="inline-flex items-center gap-3 text-xs border-b border-[#e4e4e7] dark:border-[#262629]">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'auto', label: 'Strategy Backtest' },
                        { id: 'manual', label: 'Paper Trading' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setHubFilter(tab.id)}
                        className={`pb-1.5 font-medium transition-colors cursor-pointer border-b-2 -mb-px ${
                          hubFilter === tab.id
                            ? 'border-[#2962ff] text-[#121212] dark:text-white'
                            : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {filteredWorkspaces.length === 0 ? (
                <div className="p-8 rounded-lg border border-dashed border-[#e4e4e7] dark:border-[#262629] text-center text-xs text-[#7a7a82]">
                  {savedWorkspaces.length === 0
                    ? 'No saved workspaces yet. Pick Backtest a Strategy or Manual Paper Trading above to create your first workspace.'
                    : 'No saved workspaces match this filter.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredWorkspaces.map((ws) => {
                    const stratName =
                      strategies.find((s) => s.id === ws.strategyId)?.name ?? 'Custom Strategy';
                    const isPaper = ws.mode === 'manual';
                    const closedTrades = ws.manual.trades.filter((t) => !t.isOpen);
                    const totalNet = closedTrades.reduce((s, t) => s + t.netPnl, 0);
                    const wins = closedTrades.filter((t) => t.netPnl > 0).length;
                    const winRate =
                      closedTrades.length > 0 ? (wins / closedTrades.length) * 100 : 0;

                    return (
                      <div
                        key={ws.id}
                        onClick={() => {
                          setActiveWorkspaceId(ws.id);
                          setRows([]);
                        }}
                        className="p-4 rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a]/70 hover:border-[#2962ff] transition-colors cursor-pointer flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#121212] dark:text-white truncate">
                                {ws.name}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                  isPaper
                                    ? 'bg-[#0fa981]/15 text-[#0fa981]'
                                    : 'bg-[#2962ff]/12 text-[#2962ff] dark:text-[#5b8cff]'
                                }`}
                              >
                                {isPaper ? 'Paper Trading' : 'Backtest'}
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] text-[#7a7a82] font-mono">
                              {ws.exchange.toUpperCase()} · {ws.timeframe} · {stratName}
                            </div>
                          </div>
                          <span className="text-[10px] text-[#7a7a82] whitespace-nowrap shrink-0">
                            {formatRelativeTime(ws.updatedAt)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1 border-t border-[#e4e4e7]/60 dark:border-[#262629]/60">
                          {isPaper ? (
                            <div className="flex items-center gap-3 text-[#7a7a82]">
                              <span className="font-semibold text-[#121212] dark:text-[#e4e4e7]">
                                {ws.manual.symbol || ws.pairs[0]}
                              </span>
                              <span>Bal {formatCurrency(ws.manual.initialCapital + totalNet)}</span>
                              <span>
                                {ws.manual.trades.length} trade
                                {ws.manual.trades.length === 1 ? '' : 's'}
                              </span>
                              {closedTrades.length > 0 && (
                                <span
                                  className={
                                    totalNet >= 0
                                      ? 'text-[#0fa981] font-semibold'
                                      : 'text-[#e53945] font-semibold'
                                  }
                                >
                                  {formatSignedCurrency(totalNet)} ({winRate.toFixed(0)}%)
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[#7a7a82] truncate">
                              {ws.pairs.length} pair{ws.pairs.length === 1 ? '' : 's'}:{' '}
                              <span className="text-[#121212] dark:text-[#e4e4e7]">
                                {ws.pairs.slice(0, 4).join(', ')}
                                {ws.pairs.length > 4 ? ` +${ws.pairs.length - 4}` : ''}
                              </span>
                            </div>
                          )}

                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleDuplicateWorkspace(ws)}
                              title="Duplicate workspace"
                              className="p-1 text-[#7a7a82] hover:text-[#121212] dark:hover:text-white rounded hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {deleteTargetId === ws.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteWorkspace(ws.id)}
                                  className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-[#e53945] rounded cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTargetId(null)}
                                  className="px-1 py-0.5 text-[10px] text-[#7a7a82] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteTargetId(ws.id)}
                                title="Delete workspace"
                                className="p-1 text-[#7a7a82] hover:text-[#e53945] rounded hover:bg-[#e53945]/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveWorkspaceId(ws.id);
                                setRows([]);
                              }}
                              className={`ml-1 px-2.5 py-1 text-[11px] font-sans font-semibold text-white rounded cursor-pointer ${
                                isPaper
                                  ? 'bg-[#0fa981] hover:bg-[#077d69]'
                                  : 'bg-[#2962ff] hover:bg-[#1e53e5]'
                              }`}
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: OPENED WORKSPACE (Strategy Backtest OR Manual Paper Trading)
  // =========================================================================
  const isPaperMode = activeWorkspace.mode === 'manual';

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] overflow-hidden">
      {/* Opened Workspace Top Bar */}
      <div className="px-3.5 py-2 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              setRunning(false);
              setActiveWorkspaceId(null);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Workspaces</span>
          </button>

          <input
            type="text"
            value={activeWorkspace.name}
            onChange={(e) =>
              updateActiveWorkspace((ws) => ({ ...ws, name: e.target.value }))
            }
            aria-label="Workspace name"
            className="w-44 sm:w-56 px-2 py-1 text-xs font-bold bg-transparent border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#262629] focus:bg-white dark:focus:bg-[#121212] focus:border-[#2962ff] rounded focus:outline-none text-[#121212] dark:text-white"
          />

          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${
              isPaperMode
                ? 'bg-[#0fa981]/15 text-[#0fa981]'
                : 'bg-[#2962ff]/12 text-[#2962ff] dark:text-[#5b8cff]'
            }`}
          >
            {isPaperMode ? 'Paper Trading' : 'Strategy Backtest'}
          </span>

          <button
            type="button"
            onClick={() => {
              persistSavedWorkspaces(savedWorkspaces);
              flashFeedback('Saved');
            }}
            title="Save workspace"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] hover:border-[#2962ff] hover:text-[#2962ff] cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>

          {saveFeedback && (
            <span className="text-[11px] font-medium text-[#0fa981]">{saveFeedback}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeWorkspace.exchange}
            onChange={(e) =>
              updateActiveWorkspace((ws) => ({
                ...ws,
                exchange: e.target.value as CcxtExchangeId,
              }))
            }
            aria-label="Workspace exchange"
            className="px-2 py-1 text-xs font-medium bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff] cursor-pointer"
          >
            {CCXT_EXCHANGES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>

          <select
            value={activeWorkspace.timeframe}
            onChange={(e) =>
              updateActiveWorkspace((ws) => ({
                ...ws,
                timeframe: e.target.value as Timeframe,
              }))
            }
            aria-label="Workspace timeframe"
            className="px-2 py-1 text-xs font-mono font-medium bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff] cursor-pointer"
          >
            {TIMEFRAME_OPTIONS.map((tf) => (
              <option key={tf.id} value={tf.id}>
                {tf.label}
              </option>
            ))}
          </select>

          <select
            value={activeWorkspace.strategyId}
            onChange={(e) =>
              updateActiveWorkspace((ws) => ({ ...ws, strategyId: e.target.value }))
            }
            aria-label="Workspace strategy"
            className="max-w-[180px] px-2 py-1 text-xs font-medium bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff] cursor-pointer"
          >
            {strategies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 text-[11px]">
            <input
              type="date"
              value={activeWorkspace.startDate}
              onChange={(e) =>
                updateActiveWorkspace((ws) => ({ ...ws, startDate: e.target.value }))
              }
              aria-label="Workspace start date"
              className="px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded cursor-pointer"
            />
            <span className="text-[#7a7a82]">→</span>
            <input
              type="date"
              value={activeWorkspace.endDate}
              min={activeWorkspace.startDate || undefined}
              onChange={(e) =>
                updateActiveWorkspace((ws) => ({ ...ws, endDate: e.target.value }))
              }
              aria-label="Workspace end date"
              className="px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded cursor-pointer"
            />
          </div>

          {!isPaperMode &&
            (!running ? (
              <button
                type="button"
                onClick={() => void runBatch()}
                disabled={activeWorkspace.pairs.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-40 rounded whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run {activeWorkspace.pairs.length} Pairs</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#e53945] hover:bg-[#d32f3f] rounded whitespace-nowrap cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>
                  Stop ({progress.done}/{progress.total})
                </span>
              </button>
            ))}

          {!isPaperMode && validRows.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Back to Superchart"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/70 dark:hover:bg-[#262629] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Chart</span>
          </button>
        </div>
      </div>

      {/* Body: Paper Trading Simulator OR Automated Multi-Pair Backtest */}
      {isPaperMode ? (
        <ManualBacktestPane
          pairs={activeWorkspace.pairs}
          exchange={activeWorkspace.exchange}
          timeframe={activeWorkspace.timeframe}
          defaultRange={defaultRange}
          startDate={activeWorkspace.startDate}
          endDate={activeWorkspace.endDate}
          strategyCode={codeToRun}
          strategyTitle={selectedStrategy?.name ?? 'Strategy'}
          inputOverrides={
            activeWorkspace.strategyId === activeStrategyId ? inputOverrides : {}
          }
          isDark={isDark}
          manualState={activeWorkspace.manual}
          onChangeManualState={handleChangeManualState}
        />
      ) : (
        <>
          {/* Pair Picker & Presets Row */}
          <div className="px-4 py-2.5 border-b border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] flex flex-wrap items-center gap-2 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addActivePair(pairDraft);
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                value={pairDraft}
                list="workspace-pair-presets"
                onChange={(e) => setPairDraft(e.target.value.toUpperCase())}
                placeholder="Add pair (e.g. PEPE/USDT)"
                aria-label="Add trading pair to workspace"
                className="w-44 px-2.5 py-1 text-xs font-mono uppercase bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
              />
              <datalist id="workspace-pair-presets">
                {TICKER_PRESETS.map((t) => (
                  <option key={t.symbol} value={t.symbol}>
                    {t.name}
                  </option>
                ))}
              </datalist>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] hover:bg-[#e4e4e7] dark:hover:bg-[#262629] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>

            <div className="flex items-center gap-1 border-l border-[#e4e4e7] dark:border-[#262629] pl-2">
              {PAIR_PACKS.map((pack) => (
                <button
                  key={pack.label}
                  type="button"
                  onClick={() =>
                    updateActiveWorkspace((ws) => ({ ...ws, pairs: pack.pairs }))
                  }
                  className="px-2 py-1 text-[11px] font-medium rounded bg-[#f4f4f6] dark:bg-[#18181a] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7] dark:hover:bg-[#262629] cursor-pointer whitespace-nowrap"
                >
                  {pack.label}
                </button>
              ))}
            </div>

            <div className="w-full flex flex-wrap items-center gap-1.5 mt-1">
              {activeWorkspace.pairs.map((sym) => (
                <span
                  key={sym}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] text-[11px] font-mono font-semibold"
                >
                  <span>{sym}</span>
                  <button
                    type="button"
                    onClick={() => removeActivePair(sym)}
                    title={`Remove ${sym}`}
                    className="text-[#7a7a82] hover:text-[#e53945] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Batch Progress Bar */}
          {running && (
            <div className="px-4 py-1.5 bg-[#2962ff]/10 border-b border-[#2962ff]/25 flex items-center gap-2 text-xs text-[#2962ff] dark:text-[#5b8cff] shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span className="font-medium">
                Backtesting {progress.current} ({progress.done}/{progress.total})...
              </span>
            </div>
          )}

          {/* KPI Summary Strip */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 divide-x divide-y sm:divide-y-0 divide-[#e4e4e7] dark:divide-[#262629] border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6]/60 dark:bg-[#18181a]/40 shrink-0">
              <div className="px-4 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#7a7a82]">Pairs Tested</div>
                <div className="text-sm font-mono font-bold mt-0.5">{validRows.length}</div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#7a7a82]">Best Pair</div>
                <div className="text-sm font-mono font-bold mt-0.5 flex items-center gap-1.5">
                  <span>{summary.best.symbol}</span>
                  <span
                    className={
                      summary.best.result.metrics.netProfitPct >= 0
                        ? 'text-[#0fa981]'
                        : 'text-[#e53945]'
                    }
                  >
                    {formatPct(summary.best.result.metrics.netProfitPct, 1, true)}
                  </span>
                </div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#7a7a82]">Avg Return</div>
                <div
                  className={`text-sm font-mono font-bold mt-0.5 ${
                    summary.avgReturn >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                  }`}
                >
                  {formatPct(summary.avgReturn, 2, true)}
                </div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#7a7a82]">Avg Sharpe</div>
                <div className="text-sm font-mono font-bold mt-0.5">{summary.avgSharpe.toFixed(2)}</div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#7a7a82]">Profitable</div>
                <div className="text-sm font-mono font-bold mt-0.5">
                  {summary.profitableCount}/{validRows.length} pairs
                </div>
              </div>
            </div>
          )}

          {/* Sortable Results Table */}
          <div className="flex-1 min-h-0 overflow-auto">
            {rows.length === 0 && !running ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center p-8 text-center">
                <BarChart2 className="w-8 h-8 text-[#7a7a82]/60 mb-3" />
                <h2 className="text-sm font-semibold text-[#121212] dark:text-white">
                  Ready to backtest {activeWorkspace.pairs.length} pairs
                </h2>
                <p className="text-xs text-[#7a7a82] max-w-md mt-1 mb-4">
                  Click Run to test your strategy across all selected pairs, compare equity curves,
                  or launch any pair directly into a Manual Paper Trading workspace.
                </p>
                <button
                  type="button"
                  onClick={() => void runBatch()}
                  disabled={activeWorkspace.pairs.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-40 rounded-md cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Run Backtest on {activeWorkspace.pairs.length} Pairs</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[#f4f4f6] dark:bg-[#18181a] border-b border-[#e4e4e7] dark:border-[#262629] text-[11px] text-[#7a7a82]">
                  <tr>
                    <SortTh label="Pair" k="symbol" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                    <th className="py-2 px-3 font-medium whitespace-nowrap">Equity Curve</th>
                    <SortTh label="Net Profit" k="netProfitPct" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="Buy & Hold" k="buyHoldReturnPct" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="Alpha" k="alphaPct" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="Max DD" k="maxDrawdownPct" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="Sharpe" k="sharpeRatio" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="PF" k="profitFactor" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="Win %" k="winRatePct" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <SortTh label="Trades" k="totalTrades" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} right />
                    <th className="py-2 px-3 font-medium text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e4e7]/70 dark:divide-[#262629]/70 font-mono tabular-nums">
                  {sortedRows.map((row) => {
                    const m = row.result.metrics;
                    const equityValues = row.result.equityCurve.map((pt) => pt.equity);
                    const pfLabel = Number.isFinite(m.all.profitFactor)
                      ? m.all.profitFactor.toFixed(2)
                      : '∞';
                    return (
                      <tr
                        key={`${row.exchange}-${row.symbol}-${row.timeframe}`}
                        onClick={() => {
                          if (row.error) return;
                          onOpenOnChart({
                            symbol: row.symbol,
                            exchange: row.exchange,
                            timeframe: row.timeframe,
                            strategyId: activeWorkspace.strategyId,
                            dataset: row.dataset,
                            startDate: activeWorkspace.startDate,
                            endDate: activeWorkspace.endDate,
                          });
                        }}
                        className={`transition-colors ${
                          row.error
                            ? 'opacity-60'
                            : 'hover:bg-[#f4f4f6] dark:hover:bg-[#18181a]/80 cursor-pointer'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-sans">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#121212] dark:text-white">
                              {row.symbol}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#f4f4f6] dark:bg-[#262629] text-[#7a7a82] uppercase">
                              {row.source}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-[#7a7a82] mt-0.5">
                            {row.error ? row.error : `${row.barsCount} bars · ${row.dateSpan}`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {!row.error ? (
                            <EquitySparkline values={equityValues} positive={m.netProfit >= 0} />
                          ) : (
                            '—'
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            m.netProfit >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                          }`}
                        >
                          {!row.error ? (
                            <>
                              <div>{formatPct(m.netProfitPct, 2, true)}</div>
                              <div className="text-[10px] opacity-80">
                                {formatSignedCurrency(m.netProfit, true)}
                              </div>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#7a7a82]">
                          {!row.error ? formatPct(m.buyHoldReturnPct, 1, true) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-medium ${
                            m.alphaPct >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                          }`}
                        >
                          {!row.error ? formatPct(m.alphaPct, 1, true) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#e53945]">
                          {!row.error ? formatPct(-m.maxDrawdownPct, 2) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            m.sharpeRatio >= 1
                              ? 'text-[#0fa981]'
                              : m.sharpeRatio < 0
                                ? 'text-[#e53945]'
                                : ''
                          }`}
                        >
                          {!row.error ? m.sharpeRatio.toFixed(2) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">{!row.error ? pfLabel : '—'}</td>
                        <td className="py-2.5 px-3 text-right">
                          {!row.error ? `${m.all.winRatePct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {!row.error ? m.all.totalTrades : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans">
                          {!row.error && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  launchPaperTradingForPair(row.symbol, activeWorkspace);
                                }}
                                title={`Start Paper Trading ${row.symbol}`}
                                className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium rounded text-[#0fa981] hover:bg-[#0fa981]/10 cursor-pointer whitespace-nowrap"
                              >
                                <Hand className="w-3 h-3" />
                                <span>Paper Trade</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenOnChart({
                                    symbol: row.symbol,
                                    exchange: row.exchange,
                                    timeframe: row.timeframe,
                                    strategyId: activeWorkspace.strategyId,
                                    dataset: row.dataset,
                                    startDate: activeWorkspace.startDate,
                                    endDate: activeWorkspace.endDate,
                                    startReplay: true,
                                  });
                                }}
                                title={`Open ${row.symbol} in Bar Replay`}
                                className="p-1 rounded text-[#7a7a82] hover:text-[#2962ff] hover:bg-[#2962ff]/10 cursor-pointer"
                              >
                                <Rewind className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenOnChart({
                                    symbol: row.symbol,
                                    exchange: row.exchange,
                                    timeframe: row.timeframe,
                                    strategyId: activeWorkspace.strategyId,
                                    dataset: row.dataset,
                                    startDate: activeWorkspace.startDate,
                                    endDate: activeWorkspace.endDate,
                                  });
                                }}
                                className="px-2 py-1 text-[11px] font-medium rounded border border-[#e4e4e7] dark:border-[#262629] hover:border-[#2962ff] hover:text-[#2962ff] cursor-pointer whitespace-nowrap"
                              >
                                Open
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
};

function SortTh({
  label,
  k,
  sortKey,
  sortDir,
  onSort,
  right = false,
}: {
  label: string;
  k: SortKey;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  onSort: (k: SortKey) => void;
  right?: boolean;
}) {
  const active = sortKey === k;
  return (
    <th className={`py-2 px-3 font-medium whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 cursor-pointer hover:text-[#121212] dark:hover:text-white ${
          active ? 'text-[#2962ff] dark:text-[#5b8cff]' : ''
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className={`w-3 h-3 ${active ? 'opacity-100' : 'opacity-40'}`} />
        {active && <span className="sr-only">{sortDir === 'asc' ? 'ascending' : 'descending'}</span>}
      </button>
    </th>
  );
}
