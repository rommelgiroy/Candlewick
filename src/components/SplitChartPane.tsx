import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import {
  TIMEFRAME_OPTIONS,
  fetchMarketDataset,
  isCryptoPair,
} from '../data/marketData';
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
}) => {
  const [dataset, setDataset] = useState<MarketDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange);
      setDataset(next);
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
    fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange)
      .then((next) => {
        if (active) setDataset(next);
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

  // Gentle staggered refresh for secondary panes when live feed is active
  useEffect(() => {
    if (!isLiveActive) return;
    const intervalMs = isCryptoPair(pane.symbol) ? 15000 : 45000;
    const timer = window.setInterval(() => {
      fetchMarketDataset(pane.symbol, pane.interval, range, pane.exchange)
        .then((next) => setDataset(next))
        .catch(() => {
          // silently retain current candles
        });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isLiveActive, pane.symbol, pane.interval, pane.exchange, range]);

  const transformed = useMemo(
    () =>
      getDisplayBars(
        dataset?.bars ?? [],
        pane.chartType,
        pane.renkoBrickMode,
        pane.renkoBrickSize
      ),
    [dataset?.bars, pane.chartType, pane.renkoBrickMode, pane.renkoBrickSize]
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
          <span
            className={`font-semibold truncate ${
              isFocused ? 'text-[#0fa981]' : 'text-[#111113] dark:text-[#e4e4e7]'
            }`}
          >
            {pane.symbol}
          </span>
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
            isLiveTicking={isLiveActive}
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
