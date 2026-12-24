import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import {
  TICKER_PRESETS,
  TIMEFRAME_OPTIONS,
  fetchCcxtTicker,
  fetchHistoricalToPresent,
  fetchMarketDataset,
  isCryptoPair,
  timeframeToSeconds,
} from '../data/marketData';
import { runPineBacktest } from '../engine/pineEngine';
import { getDisplaySymbol } from '../utils/marketSpecs';
import { computeQuickIndicators } from '../utils/quickIndicators';
import type {
  AlertRule,
  BacktestResult,
  BgColorEvent,
  ChartDrawing,
  ChartPaneConfig,
  ChartSettings,
  ChartTemplate,
  DateRange,
  DrawingTool,
  HLineDef,
  MarketDataset,
  PineInputOverrides,
  PlotSeries,
  PlotShapeDef,
  QuickIndicatorInstance,
  Timeframe,
  TradeRecord,
} from '../types/trading';
import { CHART_TYPE_OPTIONS, getDisplayBars } from '../utils/chartTransforms';
import { PriceChart, type QuickIndicatorChip } from './PriceChart';

const EMPTY_PLOTS: PlotSeries[] = [];
const EMPTY_HLINES: HLineDef[] = [];
const EMPTY_PLOT_SHAPES: PlotShapeDef[] = [];
const EMPTY_BG_COLORS: BgColorEvent[] = [];
const EMPTY_TRADES: TradeRecord[] = [];
const EMPTY_QUICK_INDICATORS: QuickIndicatorInstance[] = [];
const EMPTY_INDICATOR_CHIPS: QuickIndicatorChip[] = [];
const EMPTY_INPUT_OVERRIDES: PineInputOverrides = {};
const PANE_BAR_LIMIT = 800;

export interface PaneEyeMenuProps {
  paneLabel: string;
  hideDrawings: boolean;
  hideIndicators: boolean;
  onToggleDrawings: () => void;
  onToggleIndicators: () => void;
  onSetBoth?: (hidden: boolean) => void;
}

export const PaneEyeMenu: React.FC<PaneEyeMenuProps> = ({
  paneLabel,
  hideDrawings,
  hideIndicators,
  onToggleDrawings,
  onToggleIndicators,
  onSetBoth,
}) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const anyHidden = hideDrawings || hideIndicators;
  const bothHidden = hideDrawings && hideIndicators;

  return (
    <div
      ref={menuRef}
      className="relative"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={
          bothHidden
            ? 'Drawings & indicators hidden — click to show'
            : hideDrawings
              ? 'Drawings hidden — click to manage visibility'
              : hideIndicators
                ? 'Indicators hidden — click to manage visibility'
                : 'Hide or show drawings & indicators'
        }
        aria-label={`Visibility options for ${paneLabel}`}
        aria-expanded={open}
        className={`p-1 rounded transition-colors cursor-pointer ${
          anyHidden
            ? 'text-amber-500 bg-amber-500/12 hover:bg-amber-500/20'
            : open
              ? 'text-[#0fa981] bg-[#0fa981]/12'
              : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
        }`}
      >
        {anyHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 z-50 w-44 rounded-lg border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1 text-[11px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDrawings();
            }}
            className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-[#18181b] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a] cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {hideDrawings ? (
                <EyeOff className="w-3 h-3 text-amber-500" />
              ) : (
                <Eye className="w-3 h-3 text-[#0fa981]" />
              )}
              <span>Drawings</span>
            </span>
            <span className={`text-[10px] font-medium ${hideDrawings ? 'text-amber-500' : 'text-[#71717a]'}`}>
              {hideDrawings ? 'Hidden' : 'Shown'}
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleIndicators();
            }}
            className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-[#18181b] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a] cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {hideIndicators ? (
                <EyeOff className="w-3 h-3 text-amber-500" />
              ) : (
                <Eye className="w-3 h-3 text-[#0fa981]" />
              )}
              <span>Indicators</span>
            </span>
            <span className={`text-[10px] font-medium ${hideIndicators ? 'text-amber-500' : 'text-[#71717a]'}`}>
              {hideIndicators ? 'Hidden' : 'Shown'}
            </span>
          </button>

          {onSetBoth && (
            <>
              <div className="my-1 h-px bg-[#e4e4e7] dark:bg-[#262629]" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetBoth(!bothHidden);
                }}
                className="w-full px-2.5 py-1 text-left text-[10px] font-medium text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#26262a] cursor-pointer"
              >
                {bothHidden ? 'Show all on pane' : 'Hide all on pane'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

interface SplitChartPaneProps {
  pane: ChartPaneConfig;
  isFocused: boolean;
  isMaximized: boolean;
  isDark: boolean;
  isLiveActive: boolean;
  range: DateRange;
  syncCrosshair: boolean;
  chartSettings: ChartSettings;
  activeTool: DrawingTool;
  drawings: ChartDrawing[];
  alerts: AlertRule[];
  onFocus: () => void;
  onToggleMaximize: () => void;
  onUpdatePane: (patch: Partial<ChartPaneConfig>) => void;
  onAddDrawing?: (symbol: string, drawing: ChartDrawing) => void;
  onUpdateDrawing?: (symbol: string, drawing: ChartDrawing) => void;
  onDeleteDrawing?: (symbol: string, id: string) => void;
  onDuplicateDrawing?: (symbol: string, drawing: ChartDrawing) => void;
  onFinishTool?: () => void;
  onCreateAlertFromDrawing?: (symbol: string, drawing: ChartDrawing, price: number) => void;
  onOpenChartSettings?: () => void;
  timezone?: string;
  isReplayActive?: boolean;
  replayCutoffTime?: number | null;
  backtestStartDate?: string;
  backtestEndDate?: string;
  replayRefTick?: { symbol: string; price: number; time: number } | null;
  magnetMode?: boolean;
  stayInDrawingMode?: boolean;
  hideDrawings?: boolean;
  hideIndicators?: boolean;
  onToggleHideDrawings?: () => void;
  onToggleHideIndicators?: () => void;
  onSetHideBoth?: (hidden: boolean) => void;
  quickIndicators?: QuickIndicatorInstance[];
  quickIndicatorChips?: QuickIndicatorChip[];
  onToggleQuickIndicatorVisible?: (id: string) => void;
  onOpenQuickIndicatorSettings?: (id: string) => void;
  onRemoveQuickIndicator?: (id: string) => void;
  onCopyPrice?: (price: number, formatted: string) => void;
  onAddAlertAtPrice?: (symbol: string, price: number) => void;
  onOpenObjectTree?: () => void;
  onRemoveAllIndicators?: () => void;
  onRemoveAllDrawings?: (symbol: string) => void;
  chartTemplates?: ChartTemplate[];
  onSaveChartTemplate?: (name: string) => void;
  onApplyChartTemplate?: (id: string) => void;
  onDeleteChartTemplate?: (id: string) => void;
  onResetChartTemplate?: () => void;
  pineCode?: string;
  pineInputOverrides?: PineInputOverrides;
  strategyOnChart?: boolean;
  strategyVisible?: boolean;
  strategyTitle?: string;
  onToggleStrategyVisible?: () => void;
  onRemoveStrategy?: () => void;
}

export const SplitChartPane: React.FC<SplitChartPaneProps> = React.memo(({
  pane,
  isFocused,
  isMaximized,
  isDark,
  isLiveActive,
  range,
  syncCrosshair,
  chartSettings,
  activeTool,
  drawings,
  alerts,
  onFocus,
  onToggleMaximize,
  onUpdatePane,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onFinishTool,
  onCreateAlertFromDrawing,
  onOpenChartSettings,
  timezone,
  isReplayActive = false,
  replayCutoffTime = null,
  backtestStartDate = '',
  backtestEndDate = '',
  replayRefTick = null,
  magnetMode = false,
  stayInDrawingMode = false,
  hideDrawings = false,
  hideIndicators = false,
  onToggleHideDrawings,
  onToggleHideIndicators,
  onSetHideBoth,
  quickIndicators = EMPTY_QUICK_INDICATORS,
  quickIndicatorChips = EMPTY_INDICATOR_CHIPS,
  onToggleQuickIndicatorVisible,
  onOpenQuickIndicatorSettings,
  onRemoveQuickIndicator,
  onCopyPrice,
  onAddAlertAtPrice,
  onOpenObjectTree,
  onRemoveAllIndicators,
  onRemoveAllDrawings,
  chartTemplates,
  onSaveChartTemplate,
  onApplyChartTemplate,
  onDeleteChartTemplate,
  onResetChartTemplate,
  pineCode = '',
  pineInputOverrides = EMPTY_INPUT_OVERRIDES,
  strategyOnChart = false,
  strategyVisible = true,
  strategyTitle = '',
  onToggleStrategyVisible,
  onRemoveStrategy,
}) => {
  const [dataset, setDataset] = useState<MarketDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [liveTick, setLiveTick] = useState<{ price: number; direction: 'up' | 'down' | 'flat'; seq: number } | null>(null);
  const lastPriceRef = React.useRef<number | null>(null);
  const customFromLoadedRef = React.useRef<string>('');
  const reqIdRef = React.useRef(0);

  const loadData = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchMarketDataset(
        pane.symbol,
        pane.interval,
        range,
        pane.exchange,
        undefined,
        PANE_BAR_LIMIT
      );
      if (reqId !== reqIdRef.current) return;
      setDataset(next);
      customFromLoadedRef.current = '';
      if (next.bars.length > 0) lastPriceRef.current = next.bars[next.bars.length - 1].close;
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Unable to load chart data');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [pane.symbol, pane.interval, pane.exchange, range]);

  useEffect(() => {
    const reqId = ++reqIdRef.current;
    let active = true;
    setLoading(true);
    setError(null);
    customFromLoadedRef.current = '';
    fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange, undefined, PANE_BAR_LIMIT)
      .then((next) => {
        if (!active || reqId !== reqIdRef.current) return;
        setDataset(next);
        if (next.bars.length > 0) lastPriceRef.current = next.bars[next.bars.length - 1].close;
      })
      .catch((err) => {
        if (active && reqId === reqIdRef.current) {
          setError(err instanceof Error ? err.message : 'Unable to load chart data');
        }
      })
      .finally(() => {
        if (active && reqId === reqIdRef.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pane.symbol, pane.interval, pane.exchange, range]);

  // Ensure secondary pane fetches enough history when replay/backtest reaches earlier than its loaded bars
  useEffect(() => {
    if (!dataset || dataset.bars.length === 0) return;
    if (!isReplayActive && !backtestStartDate) {
      if (customFromLoadedRef.current) {
        customFromLoadedRef.current = '';
        void loadData();
      }
      return;
    }
    const desiredFrom =
      backtestStartDate ||
      (replayCutoffTime !== null
        ? new Date(replayCutoffTime * 1000).toISOString().slice(0, 10)
        : '');
    if (!desiredFrom) return;
    const earliestLoaded = dataset.bars[0].date.slice(0, 10);
    if (desiredFrom >= earliestLoaded || customFromLoadedRef.current === desiredFrom) return;

    let active = true;
    customFromLoadedRef.current = desiredFrom;
    fetchHistoricalToPresent({
      symbol: pane.symbol,
      exchange: pane.exchange,
      interval: pane.interval,
      fromDate: desiredFrom,
    })
      .then((next) => {
        if (active && next.bars.length > 0) {
          setDataset(next);
        }
      })
      .catch(() => {
        // Keep currently loaded bars if extended history isn't available
      });
    return () => {
      active = false;
    };
  }, [dataset, isReplayActive, replayCutoffTime, backtestStartDate, pane.symbol, pane.exchange, pane.interval, loadData]);

  // Fast live forming-candle tick for crypto panes when not in replay
  useEffect(() => {
    if (!isLiveActive || isReplayActive || !isCryptoPair(pane.symbol)) return;
    let active = true;
    const tfSec = timeframeToSeconds(pane.interval);

    const pollTick = async () => {
      const snap = await fetchCcxtTicker(pane.exchange, pane.symbol);
      if (!active || !snap) return;
      const prev = lastPriceRef.current;
      const dir: 'up' | 'down' | 'flat' =
        prev === null || snap.last === prev ? 'flat' : snap.last > prev ? 'up' : 'down';
      lastPriceRef.current = snap.last;
      setLiveTick({ price: snap.last, direction: dir, seq: Date.now() });
      setDataset((cur) => {
        if (!cur || cur.bars.length === 0) return cur;
        const prevBars = cur.bars;
        const last = prevBars[prevBars.length - 1];
        const nowSec = Math.floor(Date.now() / 1000);
        const bucketStart = Math.floor(nowSec / tfSec) * tfSec;
        if (bucketStart > last.time) {
          const d = new Date(bucketStart * 1000);
          const dateStr =
            tfSec < 86400
              ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
              : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
          const nextBar = {
            time: bucketStart,
            date: dateStr,
            open: last.close,
            high: Math.max(last.close, snap.last),
            low: Math.min(last.close, snap.last),
            close: snap.last,
            volume: 0,
          };
          const nextBars =
            prevBars.length >= PANE_BAR_LIMIT
              ? [...prevBars.slice(-(PANE_BAR_LIMIT - 1)), nextBar]
              : [...prevBars, nextBar];
          return { ...cur, bars: nextBars };
        }
        const nextHigh = Math.max(last.high, snap.last);
        const nextLow = Math.min(last.low, snap.last);
        if (snap.last === last.close && nextHigh === last.high && nextLow === last.low) {
          return cur;
        }
        const bars = prevBars.slice();
        bars[bars.length - 1] = {
          ...last,
          high: nextHigh,
          low: nextLow,
          close: snap.last,
        };
        return { ...cur, bars };
      });
    };

    const id = window.setInterval(() => {
      void pollTick();
    }, 3500);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [isLiveActive, isReplayActive, pane.symbol, pane.exchange, pane.interval]);

  // Gentle staggered full OHLCV refresh when live feed is active (paused during replay)
  useEffect(() => {
    if (!isLiveActive || isReplayActive) return;
    const intervalMs = isCryptoPair(pane.symbol) ? 20000 : 45000;
    const timer = window.setInterval(() => {
      fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange, undefined, 200)
        .then((fresh) => {
          setDataset((prev) => {
            if (!prev || prev.symbol !== fresh.symbol || prev.interval !== fresh.interval || prev.bars.length <= fresh.bars.length) {
              return fresh;
            }
            const firstFreshTime = fresh.bars[0]?.time ?? Infinity;
            const keptHead = prev.bars.filter((b) => b.time < firstFreshTime);
            const merged = [...keptHead, ...fresh.bars];
            return { ...prev, bars: merged.length > 10000 ? merged.slice(-10000) : merged };
          });
        })
        .catch(() => {
          // silently retain current candles
        });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isLiveActive, isReplayActive, pane.symbol, pane.interval, pane.exchange, range]);

  const syncedBars = useMemo(() => {
    const raw = dataset?.bars ?? [];
    if (raw.length === 0) return raw;

    if (isReplayActive && replayCutoffTime !== null) {
      let filtered = raw;
      if (backtestStartDate) {
        const startFiltered = raw.filter((b) => b.date.slice(0, 10) >= backtestStartDate);
        if (startFiltered.length >= 2) filtered = startFiltered;
      }
      const sliced = filtered.filter((b) => b.time <= replayCutoffTime);
      const out = sliced.length >= 1 ? sliced.slice() : filtered.slice(0, Math.min(20, filtered.length));

      // Keep higher-timeframe forming candle ticking smoothly when symbol matches primary replay pane
      if (out.length > 0 && replayRefTick && replayRefTick.symbol === pane.symbol) {
        const last = out[out.length - 1];
        if (replayCutoffTime >= last.time) {
          out[out.length - 1] = {
            ...last,
            high: Math.max(last.high, replayRefTick.price),
            low: Math.min(last.low, replayRefTick.price),
            close: replayRefTick.price,
          };
        }
      }
      return out;
    }

    if (backtestStartDate || backtestEndDate) {
      const sliced = raw.filter((b) => {
        const d = b.date.slice(0, 10);
        if (backtestStartDate && d < backtestStartDate) return false;
        if (backtestEndDate && d > backtestEndDate) return false;
        return true;
      });
      return sliced.length >= 5 ? sliced : raw;
    }

    return raw;
  }, [dataset?.bars, isReplayActive, replayCutoffTime, backtestStartDate, backtestEndDate, replayRefTick, pane.symbol]);

  const transformed = useMemo(
    () =>
      getDisplayBars(
        syncedBars,
        pane.chartType,
        pane.renkoBrickMode,
        pane.renkoBrickSize
      ),
    [syncedBars, pane.chartType, pane.renkoBrickMode, pane.renkoBrickSize]
  );

  const brickLabel =
    pane.chartType === 'renko'
      ? pane.renkoBrickMode === 'atr'
        ? `ATR ${transformed.effectiveBrickSize ?? ''}`
        : `${transformed.effectiveBrickSize ?? ''}`
      : undefined;

  const shortTypeLabel =
    CHART_TYPE_OPTIONS.find((o) => o.id === pane.chartType)?.shortLabel ?? 'Candles';

  const quickData = useMemo(() => {
    if (hideIndicators || quickIndicators.length === 0) return null;
    return computeQuickIndicators(transformed.bars, quickIndicators);
  }, [transformed.bars, quickIndicators, hideIndicators]);

  const hasPineScript = Boolean(pineCode && pineCode.trim().length > 0);
  const showPineOverlays = !hideIndicators && strategyOnChart && strategyVisible && hasPineScript;

  // Guard Pine execution so intra-bar live ticks do not re-run the interpreter every few seconds
  const pineBarSig = `${pane.symbol}:${pane.interval}:${syncedBars.length}:${syncedBars[0]?.time ?? 0}:${syncedBars[syncedBars.length - 1]?.time ?? 0}`;
  const pineBarsRef = useRef<{ sig: string; bars: typeof syncedBars }>({ sig: '', bars: [] });
  if (pineBarsRef.current.sig !== pineBarSig) {
    pineBarsRef.current = { sig: pineBarSig, bars: syncedBars };
  }
  const pineBars = pineBarsRef.current.bars;

  const pineResult: BacktestResult | null = useMemo(() => {
    if (!showPineOverlays || pineBars.length === 0) return null;
    return runPineBacktest(pineCode, pineBars, pane.interval, pineInputOverrides);
  }, [showPineOverlays, pineCode, pineBars, pane.interval, pineInputOverrides]);

  const mergedPlots = useMemo(() => {
    const q = quickData?.plots ?? EMPTY_PLOTS;
    if (!showPineOverlays || !pineResult || pineResult.plots.length === 0) return q;
    return q.length === 0 ? pineResult.plots : [...pineResult.plots, ...q];
  }, [showPineOverlays, pineResult, quickData?.plots]);

  const mergedHlines = useMemo(() => {
    const q = quickData?.hlines ?? EMPTY_HLINES;
    if (!showPineOverlays || !pineResult || pineResult.hlines.length === 0) return q;
    return q.length === 0 ? pineResult.hlines : [...pineResult.hlines, ...q];
  }, [showPineOverlays, pineResult, quickData?.hlines]);

  const mergedPlotShapes = useMemo(() => {
    const q = quickData?.plotShapes ?? EMPTY_PLOT_SHAPES;
    if (!showPineOverlays || !pineResult || pineResult.plotShapes.length === 0) return q;
    return q.length === 0 ? pineResult.plotShapes : [...pineResult.plotShapes, ...q];
  }, [showPineOverlays, pineResult, quickData?.plotShapes]);

  const mergedBgColors = useMemo(() => {
    const q = quickData?.bgColors ?? EMPTY_BG_COLORS;
    if (!showPineOverlays || !pineResult || pineResult.bgColors.length === 0) return q;
    return q.length === 0 ? pineResult.bgColors : [...pineResult.bgColors, ...q];
  }, [showPineOverlays, pineResult, quickData?.bgColors]);

  const handlePaneAddDrawing = useMemo(
    () => (onAddDrawing ? (d: ChartDrawing) => onAddDrawing(pane.symbol, d) : undefined),
    [onAddDrawing, pane.symbol]
  );
  const handlePaneUpdateDrawing = useMemo(
    () => (onUpdateDrawing ? (d: ChartDrawing) => onUpdateDrawing(pane.symbol, d) : undefined),
    [onUpdateDrawing, pane.symbol]
  );
  const handlePaneDeleteDrawing = useMemo(
    () => (onDeleteDrawing ? (id: string) => onDeleteDrawing(pane.symbol, id) : undefined),
    [onDeleteDrawing, pane.symbol]
  );
  const handlePaneDuplicateDrawing = useMemo(
    () => (onDuplicateDrawing ? (d: ChartDrawing) => onDuplicateDrawing(pane.symbol, d) : undefined),
    [onDuplicateDrawing, pane.symbol]
  );
  const handlePaneCreateAlertFromDrawing = useMemo(
    () =>
      onCreateAlertFromDrawing
        ? (d: ChartDrawing, p: number) => onCreateAlertFromDrawing(pane.symbol, d, p)
        : undefined,
    [onCreateAlertFromDrawing, pane.symbol]
  );
  const handlePaneAddAlertAtPrice = useMemo(
    () =>
      onAddAlertAtPrice ? (p: number) => onAddAlertAtPrice(pane.symbol, p) : undefined,
    [onAddAlertAtPrice, pane.symbol]
  );
  const handlePaneRemoveAllDrawings = useMemo(
    () => (onRemoveAllDrawings ? () => onRemoveAllDrawings(pane.symbol) : undefined),
    [onRemoveAllDrawings, pane.symbol]
  );

  return (
    <div
      onMouseDown={onFocus}
      onPointerDown={onFocus}
      className={`relative flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-[#121212] border transition-colors ${
        isFocused
          ? 'border-[#0fa981] ring-1 ring-[#0fa981]/50'
          : 'border-[#e4e4e7] dark:border-[#242427]'
      }`}
    >
      {/* Slim Pane Header */}
      <div className="h-7 px-2 border-b border-[#e4e4e7] dark:border-[#242427] bg-[#f8f8fa] dark:bg-[#141416] flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
          <select
            value={pane.symbol}
            onChange={(e) => onUpdatePane({ symbol: e.target.value })}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label={`Symbol for pane ${pane.id}`}
            className={`bg-transparent font-semibold truncate max-w-[110px] focus:outline-none cursor-pointer ${
              isFocused ? 'text-[#0fa981]' : 'text-[#111113] dark:text-[#e4e4e7]'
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
            value={pane.interval}
            onChange={(e) => onUpdatePane({ interval: e.target.value as Timeframe })}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label={`Timeframe for ${pane.symbol}`}
            className="bg-transparent font-mono text-[11px] text-[#52525b] dark:text-[#b4b4ba] focus:outline-none cursor-pointer"
          >
            {TIMEFRAME_OPTIONS.map((tf) => (
              <option key={tf.id} value={tf.id} className="bg-white dark:bg-[#1a1a1d] text-[#111113] dark:text-white">
                {tf.label}
              </option>
            ))}
          </select>
          <span className="text-[#a1a1aa] dark:text-[#52525b]">·</span>
          <span className="text-[10px] font-mono text-[#71717a]">{shortTypeLabel}</span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onToggleHideDrawings && onToggleHideIndicators && (
            <PaneEyeMenu
              paneLabel={`${getDisplaySymbol(pane.symbol)} ${pane.interval}`}
              hideDrawings={hideDrawings}
              hideIndicators={hideIndicators}
              onToggleDrawings={onToggleHideDrawings}
              onToggleIndicators={onToggleHideIndicators}
              onSetBoth={onSetHideBoth}
            />
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void loadData();
            }}
            title="Refresh pane data"
            className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMaximize();
            }}
            title={isMaximized ? 'Restore grid' : 'Maximize pane'}
            className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Chart Canvas Area */}
      <div className="flex-1 min-h-0 min-w-0 relative flex flex-col">
        {error && !dataset ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs text-[#71717a] px-4 text-center">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="px-3 py-1 rounded bg-[#0fa981] text-white text-xs cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : loading && !dataset ? (
          <div className="w-full h-full flex items-center justify-center text-xs text-[#71717a]">
            Loading {pane.symbol} · {pane.interval}...
          </div>
        ) : (
          <PriceChart
            paneId={pane.id}
            symbol={pane.symbol}
            bars={transformed.bars}
            plots={mergedPlots}
            hlines={mergedHlines}
            plotShapes={mergedPlotShapes}
            bgColors={mergedBgColors}
            fills={showPineOverlays && pineResult ? pineResult.fills : undefined}
            polylines={showPineOverlays && pineResult ? pineResult.polylines : undefined}
            lines={showPineOverlays && pineResult ? pineResult.lines : undefined}
            boxes={showPineOverlays && pineResult ? pineResult.boxes : undefined}
            labels={showPineOverlays && pineResult ? pineResult.labels : undefined}
            lineFills={showPineOverlays && pineResult ? pineResult.lineFills : undefined}
            barColors={showPineOverlays && pineResult ? pineResult.barColors : undefined}
            trades={showPineOverlays && pineResult ? pineResult.trades : EMPTY_TRADES}
            isDark={isDark}
            timeframe={pane.interval}
            isReplayActive={isReplayActive}
            isLiveTicking={isLiveActive && !isReplayActive}
            liveTick={isReplayActive ? null : liveTick}
            chartType={pane.chartType}
            renkoBrickLabel={brickLabel}
            chartSettings={chartSettings}
            onOpenChartSettings={onOpenChartSettings}
            activeTool={activeTool}
            magnetMode={magnetMode}
            stayInDrawingMode={stayInDrawingMode}
            hideDrawings={hideDrawings}
            strategyTitle={pineResult?.config.title || strategyTitle}
            strategyOnChart={!hideIndicators && strategyOnChart && hasPineScript}
            strategyVisible={strategyVisible}
            onToggleStrategyVisible={onToggleStrategyVisible}
            onRemoveStrategy={onRemoveStrategy}
            quickIndicatorChips={hideIndicators ? EMPTY_INDICATOR_CHIPS : quickIndicatorChips}
            onToggleQuickIndicatorVisible={onToggleQuickIndicatorVisible}
            onOpenQuickIndicatorSettings={onOpenQuickIndicatorSettings}
            onRemoveQuickIndicator={onRemoveQuickIndicator}
            onFocus={onFocus}
            drawings={drawings}
            onAddDrawing={handlePaneAddDrawing}
            onUpdateDrawing={handlePaneUpdateDrawing}
            onDeleteDrawing={handlePaneDeleteDrawing}
            onDuplicateDrawing={handlePaneDuplicateDrawing}
            onFinishTool={onFinishTool}
            alerts={alerts}
            onCreateAlertFromDrawing={handlePaneCreateAlertFromDrawing}
            syncCrosshair={syncCrosshair}
            compact
            hideFavoriteBar
            timezone={timezone}
            onCopyPrice={onCopyPrice}
            onAddAlertAtPrice={handlePaneAddAlertAtPrice}
            onOpenObjectTree={onOpenObjectTree}
            onRemoveAllIndicators={onRemoveAllIndicators}
            onRemoveAllDrawings={handlePaneRemoveAllDrawings}
            chartTemplates={chartTemplates}
            onSaveChartTemplate={onSaveChartTemplate}
            onApplyChartTemplate={onApplyChartTemplate}
            onDeleteChartTemplate={onDeleteChartTemplate}
            onResetChartTemplate={onResetChartTemplate}
          />
        )}
      </div>
    </div>
  );
});
