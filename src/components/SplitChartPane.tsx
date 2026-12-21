import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import {
  TICKER_PRESETS,
  TIMEFRAME_OPTIONS,
  fetchCcxtTicker,
  fetchHistoricalToPresent,
  fetchMarketDataset,
  isCryptoPair,
  timeframeToSeconds,
} from '../data/marketData';
import { getDisplaySymbol } from '../utils/marketSpecs';
import type {
  AlertRule,
  ChartDrawing,
  ChartPaneConfig,
  ChartSettings,
  DateRange,
  DrawingTool,
  MarketDataset,
  Timeframe,
} from '../types/trading';
import { CHART_TYPE_OPTIONS, getDisplayBars } from '../utils/chartTransforms';
import { PriceChart } from './PriceChart';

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
}

export const SplitChartPane: React.FC<SplitChartPaneProps> = ({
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
}) => {
  const [dataset, setDataset] = useState<MarketDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [liveTick, setLiveTick] = useState<{ price: number; direction: 'up' | 'down' | 'flat'; seq: number } | null>(null);
  const lastPriceRef = React.useRef<number | null>(null);
  const customFromLoadedRef = React.useRef<string>('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange);
      setDataset(next);
      customFromLoadedRef.current = '';
      if (next.bars.length > 0) lastPriceRef.current = next.bars[next.bars.length - 1].close;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chart data');
    } finally {
      setLoading(false);
    }
  }, [pane.symbol, pane.interval, pane.exchange, range]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    customFromLoadedRef.current = '';
    fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange)
      .then((next) => {
        if (!active) return;
        setDataset(next);
        if (next.bars.length > 0) lastPriceRef.current = next.bars[next.bars.length - 1].close;
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load chart data');
      })
      .finally(() => {
        if (active) setLoading(false);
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
        const bars = [...cur.bars];
        const last = bars[bars.length - 1];
        const nowSec = Math.floor(Date.now() / 1000);
        const bucketStart = Math.floor(nowSec / tfSec) * tfSec;
        if (bucketStart > last.time) {
          const d = new Date(bucketStart * 1000);
          const dateStr =
            tfSec < 86400
              ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
              : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
          bars.push({
            time: bucketStart,
            date: dateStr,
            open: last.close,
            high: Math.max(last.close, snap.last),
            low: Math.min(last.close, snap.last),
            close: snap.last,
            volume: 0,
          });
        } else {
          bars[bars.length - 1] = {
            ...last,
            high: Math.max(last.high, snap.last),
            low: Math.min(last.low, snap.last),
            close: snap.last,
          };
        }
        return { ...cur, bars };
      });
    };

    const id = window.setInterval(() => {
      void pollTick();
    }, 3000);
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
      fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange)
        .then((next) => setDataset(next))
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

  return (
    <div
      onMouseDown={onFocus}
      className={`relative flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-[#121212] border transition-colors ${
        isFocused
          ? 'border-[#0fa981]/80'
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
            plots={[]}
            hlines={[]}
            plotShapes={[]}
            bgColors={[]}
            trades={[]}
            isDark={isDark}
            timeframe={pane.interval}
            isReplayActive={isReplayActive}
            isLiveTicking={isLiveActive && !isReplayActive}
            liveTick={isReplayActive ? null : liveTick}
            chartType={pane.chartType}
            renkoBrickLabel={brickLabel}
            chartSettings={chartSettings}
            onOpenChartSettings={onOpenChartSettings}
            activeTool={isFocused ? activeTool : 'crosshair'}
            drawings={drawings}
            onAddDrawing={onAddDrawing ? (d) => onAddDrawing(pane.symbol, d) : undefined}
            onUpdateDrawing={onUpdateDrawing ? (d) => onUpdateDrawing(pane.symbol, d) : undefined}
            onDeleteDrawing={onDeleteDrawing ? (id) => onDeleteDrawing(pane.symbol, id) : undefined}
            onDuplicateDrawing={onDuplicateDrawing ? (d) => onDuplicateDrawing(pane.symbol, d) : undefined}
            onFinishTool={onFinishTool}
            alerts={alerts}
            onCreateAlertFromDrawing={
              onCreateAlertFromDrawing
                ? (d, p) => onCreateAlertFromDrawing(pane.symbol, d, p)
                : undefined
            }
            syncCrosshair={syncCrosshair}
            compact
            hideFavoriteBar
            timezone={timezone}
          />
        )}
      </div>
    </div>
  );
};
