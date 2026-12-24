import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Lock,
  Unlock,
  Trash2,
  Copy,
  MoveLeft,
  MoveRight,
  Type,
  Eye,
  EyeOff,
  Settings,
  X,
  ChevronDown,
  ChevronUp,
  Bell,
  AlarmClockPlus,
  Check,
  ChevronRight,
  Clipboard,
  ListPlus,
  Table2,
  Layers,
} from 'lucide-react';
import { isIntradayTimeframe, timeframeToSeconds } from '../data/marketData';
import type {
  AlertRule,
  BgColorEvent,
  ChartDrawing,
  ChartSettings,
  ChartTemplate,
  ChartType,
  DrawingTool,
  HLineDef,
  OHLCVBar,
  PineBoxDef,
  PineFillDef,
  PineLabelDef,
  PineLineDef,
  PineLineFillDef,
  PinePolylineDef,
  PlotSeries,
  PlotShapeDef,
  ReplayTradeContext,
  Timeframe,
  TradeRecord,
} from '../types/trading';
import { formatAssetPrice, getDisplaySymbol } from '../utils/marketSpecs';
import { DEFAULT_CHART_SETTINGS } from './ChartSettingsModal';
import {
  DRAWING_COLORS,
  capturePatternSnapshot,
  hitTestDrawings,
  renderDrawingItem,
  type DrawingHitPart,
} from './chartDrawings';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import { DEFAULT_FAVORITE_TOOLS } from './DrawingRail';
import { FavoriteToolsBar } from './FavoriteToolsBar';
import { getSymbolBadgeStyle } from './SymbolSearchModal';
import { getDrawingAlertPrice } from '../utils/alertEngine';
import { crosshairBus } from '../utils/crosshairBus';
import { formatBarDateInTz } from '../utils/timezone';
import { applyDrawingDefault } from '../utils/drawingTemplates';

export interface QuickIndicatorChip {
  id: string;
  label: string;
  color: string;
  visible: boolean;
}

export interface ChartPositionOverlay {
  id: number;
  side: 'long' | 'short';
  entryPrice: number;
  qty: number;
  sizeUsd: number;
  leverage?: number;
  liquidationPrice?: number;
  isTrailingStop?: boolean;
  stopLoss?: number;
  takeProfit?: number;
}

export interface ChartPendingOrderOverlay {
  id: number;
  side: 'long' | 'short';
  triggerKind?: 'limit' | 'stop';
  limitPrice: number;
  sizeUsd: number;
  leverage?: number;
  ocoGroupId?: string;
}

let sharedCopiedDrawing: ChartDrawing | null = null;

interface PositionHitTarget {
  kind:
    | 'sl'
    | 'tp'
    | 'sl-remove'
    | 'tp-remove'
    | 'entry-close'
    | 'spawn-sl'
    | 'spawn-tp'
    | 'limit-order'
    | 'limit-cancel';
  orderId?: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface PriceChartProps {
  symbol: string;
  bars: OHLCVBar[];
  plots: PlotSeries[];
  hlines: HLineDef[];
  plotShapes: PlotShapeDef[];
  bgColors: BgColorEvent[];
  fills?: PineFillDef[];
  polylines?: PinePolylineDef[];
  lines?: PineLineDef[];
  boxes?: PineBoxDef[];
  labels?: PineLabelDef[];
  lineFills?: PineLineFillDef[];
  barColors?: BgColorEvent[];
  trades: TradeRecord[];
  isDark: boolean;
  focusedTradeId?: number | null;
  onClearFocus?: () => void;
  activeTool?: DrawingTool;
  drawings?: ChartDrawing[];
  onAddDrawing?: (drawing: ChartDrawing) => void;
  onUpdateDrawing?: (drawing: ChartDrawing) => void;
  onDeleteDrawing?: (id: string) => void;
  onDuplicateDrawing?: (drawing: ChartDrawing) => void;
  onFinishTool?: () => void;
  isReplayActive?: boolean;
  timeframe?: Timeframe;
  isLiveTicking?: boolean;
  liveTick?: { price: number; direction: 'up' | 'down' | 'flat'; seq: number } | null;
  magnetMode?: boolean;
  stayInDrawingMode?: boolean;
  hideDrawings?: boolean;
  strategyTitle?: string;
  strategyOnChart?: boolean;
  strategyVisible?: boolean;
  onToggleStrategyVisible?: () => void;
  onRemoveStrategy?: () => void;
  quickIndicatorChips?: QuickIndicatorChip[];
  onToggleQuickIndicatorVisible?: (id: string) => void;
  onOpenQuickIndicatorSettings?: (id: string) => void;
  onRemoveQuickIndicator?: (id: string) => void;
  positionOverlay?: ChartPositionOverlay | null;
  pendingOrders?: ChartPendingOrderOverlay[];
  onUpdatePositionSlTp?: (positionId: number, stopLoss?: number, takeProfit?: number) => void;
  onUpdatePendingOrderPrice?: (orderId: number, limitPrice: number) => void;
  onCancelPendingOrder?: (orderId: number) => void;
  onClosePosition?: (positionId: number) => void;
  chartSettings?: ChartSettings;
  onOpenChartSettings?: () => void;
  exchangeLabel?: string;
  chartType?: ChartType;
  renkoBrickLabel?: string;
  onSelectTool?: (tool: DrawingTool) => void;
  favoriteTools?: DrawingTool[];
  onToggleFavoriteTool?: (tool: DrawingTool) => void;
  onResetFavoriteTools?: () => void;
  alerts?: AlertRule[];
  onCreateAlertFromDrawing?: (drawing: ChartDrawing, price: number) => void;
  focusedDrawingId?: string | null;
  onClearFocusedDrawing?: () => void;
  paneId?: string;
  syncCrosshair?: boolean;
  compact?: boolean;
  hideFavoriteBar?: boolean;
  timezone?: string;
  replayTrade?: ReplayTradeContext | null;
  onFocus?: () => void;
  onCopyPrice?: (price: number, formatted: string) => void;
  onAddAlertAtPrice?: (price: number) => void;
  onPlaceOrderAtPrice?: (side: 'long' | 'short', price: number, triggerKind: 'limit' | 'stop') => void;
  onOpenOrderTicketAtPrice?: (price: number, side: 'long' | 'short') => void;
  defaultOrderQtyLabel?: string;
  onOpenTableView?: () => void;
  onOpenObjectTree?: () => void;
  onRemoveAllIndicators?: () => void;
  onRemoveAllDrawings?: () => void;
  chartTemplates?: ChartTemplate[];
  onSaveChartTemplate?: (name: string) => void;
  onApplyChartTemplate?: (id: string) => void;
  onDeleteChartTemplate?: (id: string) => void;
  onResetChartTemplate?: () => void;
}

interface CameraState {
  start: number; // floating-point bar index (can go slightly negative)
  end: number; // floating-point bar index (can extend past bars.length - 1 into future whitespace)
  manualMin: number | null;
  manualMax: number | null;
  vx: number; // kinetic velocity in bars/frame
  lastMinP: number;
  lastMaxP: number;
}

type DragMode =
  | { kind: 'none' }
  | { kind: 'pan'; startX: number; startY: number; origStart: number; origEnd: number; origMin: number; origMax: number; lastX: number; lastT: number; vx: number }
  | { kind: 'yaxis'; startY: number; origMin: number; origMax: number }
  | { kind: 'xaxis'; startX: number; origStart: number; origEnd: number; anchorBar: number }
  | { kind: 'drawing-move'; id: string; startBar: number; startPrice: number; orig: ChartDrawing }
  | { kind: 'drawing-handle'; id: string; part: DrawingHitPart; orig: ChartDrawing }
  | { kind: 'brush'; points: Array<{ bar: number; price: number }> }
  | { kind: 'drawing-drag'; type: Exclude<DrawingTool, 'crosshair' | 'measure'>; startX: number; startY: number; moved: boolean; bar1: number; price1: number; bar2: number; price2: number }
  | { kind: 'position-sl' | 'position-tp'; posId: number; currentPrice: number }
  | { kind: 'pending-limit'; orderId: number; currentPrice: number }
  | {
      kind: 'osc-resize';
      paneIdx: number;
      paneId: string;
      prevPaneId: string | null;
      startY: number;
      origHeight: number;
      origPrevHeight: number | null;
    };

const TWO_POINT_DRAG_TOOLS = new Set<DrawingTool>([
  'trendline',
  'ray',
  'extline',
  'arrow',
  'rect',
  'ellipse',
  'fib',
  'pricerange',
  'daterange',
  'datepricerange',
  'longpos',
  'shortpos',
  'posforecast',
  'barspattern',
  'ghostfeed',
  'frvp',
]);

function buildTwoPointDrawing(
  id: string,
  type: Exclude<DrawingTool, 'crosshair' | 'measure'>,
  bar1: number,
  price1: number,
  bar2: number,
  price2: number,
  bars: OHLCVBar[],
  capturePattern = true
): ChartDrawing {
  const isLongShort = type === 'longpos' || type === 'shortpos';
  const dDist = Math.abs(price2 - price1) || Math.abs(price1) * 0.015;
  const isBarsPattern = type === 'barspattern';
  const patternBars =
    isBarsPattern && capturePattern ? capturePatternSnapshot(bars, bar1, bar2) : undefined;
  const endBarMax = Math.max(bar1, bar2);
  const barEndIdx = Math.max(0, Math.min(bars.length - 1, Math.round(endBarMax)));
  const destPrice =
    isBarsPattern && bars[barEndIdx] ? bars[barEndIdx].close : price2;
  return {
    id,
    type,
    bar1,
    price1,
    bar2,
    price2,
    bar3: isBarsPattern ? Math.round(endBarMax) + 2 : undefined,
    price3: isLongShort
      ? type === 'longpos'
        ? price1 - dDist * 0.5
        : price1 + dDist * 0.5
      : isBarsPattern
        ? destPrice
        : undefined,
    patternBars,
    profileRows: type === 'frvp' ? 24 : undefined,
    showValueArea: type === 'frvp' ? true : undefined,
    valueAreaPct: type === 'frvp' ? 70 : undefined,
    color:
      type === 'rect' || type === 'longpos' || type === 'pricerange'
        ? '#0fa981'
        : type === 'shortpos'
          ? '#e53945'
          : type === 'posforecast'
            ? price2 >= price1
              ? '#0fa981'
              : '#e53945'
            : type === 'ellipse'
              ? '#ab47bc'
              : '#2962ff',
    lineWidth: 2,
    lineStyle: 'solid',
    fillOpacity: 0.15,
  };
}

interface OscPaneGroup {
  id: string;
  title: string;
  plots: PlotSeries[];
  hlines: HLineDef[];
}

interface OscPaneLayout extends OscPaneGroup {
  top: number;
  height: number;
  dividerY: number;
}

const PAD_LEFT = 8;
const PAD_RIGHT = 78;
const PAD_TOP = 34;
const PAD_BOTTOM = 26;
const OSC_GAP = 14;
const OSC_DIVIDER_HIT_HALF = 6;
const MIN_PRICE_H = 104;
const MIN_OSC_PANE_H = 54;
const OSC_HEIGHTS_STORAGE_KEY = 'pinebench.oscPaneHeights.v1';
const DEFAULT_RIGHT_OFFSET = 14;
const FUTURE_WHITESPACE_MAX = 220;

function loadSavedOscPaneHeights(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(OSC_HEIGHTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 40 && v <= 900) {
        out[k] = Math.round(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveOscPaneHeights(heights: Record<string, number>) {
  try {
    window.localStorage.setItem(OSC_HEIGHTS_STORAGE_KEY, JSON.stringify(heights));
  } catch {
    // ignore storage quota errors
  }
}

function buildOscPaneGroups(plots: PlotSeries[], hlines: HLineDef[], strategyTitle?: string): OscPaneGroup[] {
  const map = new Map<string, OscPaneGroup>();
  for (const pl of plots) {
    if (pl.overlay) continue;
    const id = pl.paneId ?? 'pine-strategy';
    let group = map.get(id);
    if (!group) {
      group = {
        id,
        title: pl.paneTitle ?? (id === 'pine-strategy' ? (strategyTitle || 'Indicator') : pl.title),
        plots: [],
        hlines: [],
      };
      map.set(id, group);
    }
    group.plots.push(pl);
  }
  for (const hl of hlines) {
    if (hl.overlay) continue;
    const id = hl.paneId ?? 'pine-strategy';
    const group = map.get(id);
    if (group) {
      group.hlines.push(hl);
    }
  }
  return Array.from(map.values());
}

function computeOscPaneLayouts(
  groups: OscPaneGroup[],
  totalHeight: number,
  savedHeights: Record<string, number>
): { oscPanes: OscPaneLayout[]; priceH: number; hasOsc: boolean } {
  const availH = Math.max(120, totalHeight - PAD_TOP - PAD_BOTTOM);
  if (groups.length === 0) {
    return { oscPanes: [], priceH: Math.max(80, availH), hasOsc: false };
  }

  const k = groups.length;
  const totalGaps = k * OSC_GAP;
  const usableForPanes = Math.max(40 * k, availH - totalGaps - MIN_PRICE_H);
  const defaultPaneH =
    k === 1
      ? Math.max(MIN_OSC_PANE_H, Math.min(125, Math.floor((availH - totalGaps) * 0.27)))
      : Math.max(MIN_OSC_PANE_H, Math.min(108, Math.floor(Math.min(usableForPanes, availH * 0.52) / k)));

  const minEach = Math.min(MIN_OSC_PANE_H, Math.max(36, Math.floor(usableForPanes / k)));
  const maxTotalOsc = Math.max(minEach * k, availH - totalGaps - Math.min(MIN_PRICE_H, Math.floor(availH * 0.34)));

  const heights = groups.map((g) => {
    const saved = savedHeights[g.id];
    const raw = typeof saved === 'number' && Number.isFinite(saved) ? saved : defaultPaneH;
    return Math.max(minEach, Math.round(raw));
  });

  const sumH = heights.reduce((acc, v) => acc + v, 0);
  if (sumH > maxTotalOsc) {
    const scale = maxTotalOsc / Math.max(1, sumH);
    for (let i = 0; i < heights.length; i++) {
      heights[i] = Math.max(minEach, Math.floor(heights[i] * scale));
    }
    // Trim any rounding overflow from the tallest panes first
    let excess = heights.reduce((acc, v) => acc + v, 0) - maxTotalOsc;
    while (excess > 0) {
      let tallest = -1;
      for (let i = 0; i < heights.length; i++) {
        if (heights[i] > minEach && (tallest === -1 || heights[i] > heights[tallest])) {
          tallest = i;
        }
      }
      if (tallest === -1) break;
      heights[tallest] -= 1;
      excess -= 1;
    }
  }

  const finalOscSum = heights.reduce((acc, v) => acc + v, 0);
  const priceH = Math.max(80, availH - finalOscSum - totalGaps);
  let cursorTop = PAD_TOP + priceH + OSC_GAP;
  const oscPanes: OscPaneLayout[] = groups.map((g, i) => {
    const height = heights[i];
    const pane: OscPaneLayout = {
      ...g,
      top: cursorTop,
      height,
      dividerY: cursorTop - OSC_GAP / 2,
    };
    cursorTop += height + OSC_GAP;
    return pane;
  });

  return { oscPanes, priceH, hasOsc: true };
}

function findHoveredOscDivider(oscPanes: OscPaneLayout[], y: number): number | null {
  for (let i = 0; i < oscPanes.length; i++) {
    if (Math.abs(y - oscPanes[i].dividerY) <= OSC_DIVIDER_HIT_HALF) return i;
  }
  return null;
}

function formatOscValue(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
  if (abs >= 100) return v.toFixed(1);
  return v.toFixed(2);
}

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${String(h).padStart(2, '0')}h`;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function niceTicks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min];
  const span = max - min;
  const rawStep = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = norm < 1.5 ? mag : norm < 3 ? 2 * mag : norm < 7 ? 5 * mag : 10 * mag;
  const start = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(v);
  return ticks;
}

function formatPrice(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const a = Math.abs(val);
  if (a >= 1000) return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 1) return val.toFixed(2);
  if (a >= 0.01) return val.toFixed(4);
  return val.toFixed(6);
}

function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(8, 153, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(8, 153, 129, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function timeForBar(bars: OHLCVBar[], barFloat: number, tf: Timeframe): number | undefined {
  if (bars.length === 0 || !Number.isFinite(barFloat)) return undefined;
  const tfSec = timeframeToSeconds(tf);
  if (barFloat <= 0) return bars[0].time + barFloat * tfSec;
  const lastIdx = bars.length - 1;
  if (barFloat >= lastIdx) return bars[lastIdx].time + (barFloat - lastIdx) * tfSec;
  const i0 = Math.floor(barFloat);
  const frac = barFloat - i0;
  return bars[i0].time + (bars[i0 + 1].time - bars[i0].time) * frac;
}

function barForTime(bars: OHLCVBar[], ts: number, tf: Timeframe): number {
  if (bars.length === 0 || !Number.isFinite(ts)) return 0;
  const tfSec = Math.max(1, timeframeToSeconds(tf));
  if (ts <= bars[0].time) return (ts - bars[0].time) / tfSec;
  const lastIdx = bars.length - 1;
  if (ts >= bars[lastIdx].time) return lastIdx + (ts - bars[lastIdx].time) / tfSec;
  let lo = 0;
  let hi = lastIdx;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= ts) lo = mid;
    else hi = mid;
  }
  const span = bars[hi].time - bars[lo].time;
  return span > 0 ? lo + (ts - bars[lo].time) / span : lo;
}

function stampDrawing(
  d: ChartDrawing,
  bars: OHLCVBar[],
  tf: Timeframe,
  paneId: string
): ChartDrawing {
  return {
    ...d,
    paneId,
    time1: timeForBar(bars, d.bar1, tf) ?? d.time1,
    time2: timeForBar(bars, d.bar2, tf) ?? d.time2,
    time3: typeof d.bar3 === 'number' ? (timeForBar(bars, d.bar3, tf) ?? d.time3) : d.time3,
    pointsTime: d.points
      ? d.points.map((p) => timeForBar(bars, p.bar, tf) ?? 0)
      : d.pointsTime,
  };
}

function projectDrawing(
  d: ChartDrawing,
  bars: OHLCVBar[],
  tf: Timeframe,
  _paneId: string
): ChartDrawing {
  if (bars.length === 0 || typeof d.time1 !== 'number') return d;
  const bar1 = barForTime(bars, d.time1, tf);
  const bar2 = typeof d.time2 === 'number' ? barForTime(bars, d.time2, tf) : d.bar2;
  const bar3 = typeof d.time3 === 'number' ? barForTime(bars, d.time3, tf) : d.bar3;
  const points =
    d.points && d.pointsTime && d.pointsTime.length === d.points.length
      ? d.points.map((p, idx) => ({ bar: barForTime(bars, d.pointsTime![idx], tf), price: p.price }))
      : d.points;
  return { ...d, bar1, bar2, bar3, points };
}


export const PriceChart: React.FC<PriceChartProps> = React.memo(({
  symbol,
  bars,
  plots,
  hlines,
  plotShapes,
  bgColors,
  fills,
  polylines,
  lines,
  boxes,
  labels,
  lineFills,
  barColors,
  trades,
  isDark,
  focusedTradeId,
  onClearFocus,
  activeTool = 'crosshair',
  drawings = [],
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onFinishTool,
  isReplayActive = false,
  timeframe = '1d',
  isLiveTicking = false,
  liveTick = null,
  magnetMode = false,
  stayInDrawingMode = false,
  hideDrawings = false,
  strategyTitle,
  strategyOnChart = true,
  strategyVisible = true,
  onToggleStrategyVisible,
  onRemoveStrategy,
  quickIndicatorChips = [],
  onToggleQuickIndicatorVisible,
  onOpenQuickIndicatorSettings,
  onRemoveQuickIndicator,
  positionOverlay = null,
  pendingOrders = [],
  onUpdatePositionSlTp,
  onUpdatePendingOrderPrice,
  onCancelPendingOrder,
  onClosePosition,
  chartSettings,
  onOpenChartSettings,
  exchangeLabel,
  chartType: controlledChartType,
  renkoBrickLabel,
  onSelectTool,
  favoriteTools = DEFAULT_FAVORITE_TOOLS,
  onToggleFavoriteTool,
  onResetFavoriteTools,
  alerts = [],
  onCreateAlertFromDrawing,
  focusedDrawingId = null,
  onClearFocusedDrawing,
  paneId = 'primary',
  syncCrosshair = true,
  compact = false,
  hideFavoriteBar = false,
  timezone = 'UTC',
  replayTrade = null,
  onFocus,
  onCopyPrice,
  onAddAlertAtPrice,
  onPlaceOrderAtPrice,
  onOpenOrderTicketAtPrice,
  defaultOrderQtyLabel = '1',
  onOpenTableView,
  onOpenObjectTree,
  onRemoveAllIndicators,
  onRemoveAllDrawings,
  chartTemplates = [],
  onSaveChartTemplate,
  onApplyChartTemplate,
  onDeleteChartTemplate,
  onResetChartTemplate,
}) => {
  const activeSettings = chartSettings ?? DEFAULT_CHART_SETTINGS;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [internalChartType] = useState<ChartType>('candles');
  const chartType = controlledChartType ?? internalChartType;
  const syncedCrosshairTsRef = useRef<number | null>(null);
  const [chipsExpanded, setChipsExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoScale, setAutoScale] = useState(true);
  const [cursorCss, setCursorCss] = useState<string>('crosshair');
  const [editingDrawing, setEditingDrawing] = useState<ChartDrawing | null>(null);
  const [textModal, setTextModal] = useState<{
    x: number;
    y: number;
    bar: number;
    price: number;
    value: string;
    editingId?: string;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    price: number;
    barFloat: number;
    barIdx: number;
    barTime?: number;
  } | null>(null);
  const [showTemplateSubmenu, setShowTemplateSubmenu] = useState(false);
  const [showSaveTemplateInput, setShowSaveTemplateInput] = useState(false);
  const [templateNameDraft, setTemplateNameDraft] = useState('');
  const [lockVerticalCursor, setLockVerticalCursor] = useState(false);
  const [canPasteDrawing, setCanPasteDrawing] = useState<boolean>(() => Boolean(sharedCopiedDrawing));
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const lockedCursorRef = useRef<{ barFloat: number; time?: number } | null>(null);
  const lockVerticalCursorRef = useRef(lockVerticalCursor);
  lockVerticalCursorRef.current = lockVerticalCursor;

  // Throttled legend bar index for zero-jank hover updates
  const [legendIdx, setLegendIdx] = useState<number>(Math.max(0, bars.length - 1));

  // Mutable high-frequency refs (ZERO React re-render during pan/zoom/drag!)
  const sizeRef = useRef({ width: 900, height: 420 });
  const cameraRef = useRef<CameraState>({
    start: Math.max(0, bars.length - 140),
    end: bars.length - 1 + DEFAULT_RIGHT_OFFSET,
    manualMin: null,
    manualMax: null,
    vx: 0,
    lastMinP: 0,
    lastMaxP: 100,
  });
  const hoverRef = useRef<{ x: number; y: number; barFloat: number; barIdx: number; price: number; snapped: boolean } | null>(null);
  const hoveredDrawingIdRef = useRef<string | null>(null);
  const oscPaneHeightsRef = useRef<Record<string, number>>(loadSavedOscPaneHeights());
  const oscHoverIdxRef = useRef<number | null>(null);
  const dragRef = useRef<DragMode>({ kind: 'none' });
  const draftRef = useRef<{
    stage: 0 | 1 | 2;
    bar1: number;
    price1: number;
    bar2: number;
    price2: number;
  } | null>(null);
  const pathPointsRef = useRef<Array<{ bar: number; price: number }>>([]);
  const measureRef = useRef<{ bar1: number; price1: number; bar2: number; price2: number; locked: boolean } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const inertiaRafRef = useRef<number | null>(null);
  const countdownRef = useRef('');
  const flashRef = useRef<{ dir: 'up' | 'down' | null; until: number }>({ dir: null, until: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const legendRafRef = useRef<number | null>(null);
  const posHitTargetsRef = useRef<PositionHitTarget[]>([]);
  const posHoverKindRef = useRef<PositionHitTarget['kind'] | null>(null);
  const posHoverOrderIdRef = useRef<number | null>(null);
  const posDragPreviewRef = useRef<{ kind: 'sl' | 'tp' | 'limit'; orderId?: number; price: number } | null>(null);

  // Keep latest props in a ref so rAF loop & native wheel listener never capture stale closures
  const dataRef = useRef({
    symbol,
    bars,
    plots,
    hlines,
    plotShapes,
    bgColors,
    fills,
    polylines,
    lines,
    boxes,
    labels,
    lineFills,
    barColors,
    trades,
    isDark,
    focusedTradeId,
    activeTool,
    drawings,
    timeframe,
    isLiveTicking,
    isReplayActive,
    chartType,
    selectedId,
    magnetMode,
    stayInDrawingMode,
    hideDrawings,
    onAddDrawing,
    onUpdateDrawing,
    onDeleteDrawing,
    onFinishTool,
    positionOverlay,
    pendingOrders,
    onUpdatePositionSlTp,
    onUpdatePendingOrderPrice,
    onCancelPendingOrder,
    onClosePosition,
    chartSettings: activeSettings,
    alerts,
    paneId,
    syncCrosshair,
    strategyTitle,
    timezone,
    replayTrade,
    onFocus,
  });

  const overlayPlots = useMemo(() => plots.filter((p) => p.overlay), [plots]);
  const bgMapRef = useRef<Map<number, string>>(new Map());
  bgMapRef.current = useMemo(() => {
    const map = new Map<number, string>();
    for (const ev of bgColors) map.set(ev.barIndex, ev.color);
    return map;
  }, [bgColors]);

  const barColorMapRef = useRef<Map<number, string>>(new Map());
  barColorMapRef.current = useMemo(() => {
    const map = new Map<number, string>();
    if (barColors) {
      for (const ev of barColors) map.set(ev.barIndex, ev.color);
    }
    return map;
  }, [barColors]);

  const projectedDrawings = useMemo(
    () => drawings.map((d) => projectDrawing(d, bars, timeframe, paneId)),
    [drawings, bars, timeframe, paneId]
  );

  dataRef.current = {
    symbol,
    bars,
    plots,
    hlines,
    plotShapes,
    bgColors,
    fills,
    polylines,
    lines,
    boxes,
    labels,
    lineFills,
    barColors,
    trades,
    isDark,
    focusedTradeId,
    activeTool,
    drawings: projectedDrawings,
    timeframe,
    isLiveTicking,
    isReplayActive,
    chartType,
    selectedId,
    magnetMode,
    stayInDrawingMode,
    hideDrawings,
    onAddDrawing,
    onUpdateDrawing,
    onDeleteDrawing,
    onFinishTool,
    positionOverlay,
    pendingOrders,
    onUpdatePositionSlTp,
    onUpdatePendingOrderPrice,
    onCancelPendingOrder,
    onClosePosition,
    chartSettings: activeSettings,
    alerts,
    paneId,
    syncCrosshair,
    strategyTitle,
    timezone,
    replayTrade,
    onFocus,
  };

  // Compute plot coordinates from current camera (pure, zero React state)
  const getCoords = useCallback(() => {
    const { width: w, height: h } = sizeRef.current;
    const { bars: bArr, plots: pArr, hlines: hArr, strategyTitle: sTitle } = dataRef.current;
    const oscGroups = buildOscPaneGroups(pArr, hArr, sTitle);
    const { oscPanes, priceH, hasOsc } = computeOscPaneLayouts(oscGroups, h, oscPaneHeightsRef.current);
    const plotW = Math.max(40, w - PAD_LEFT - PAD_RIGHT);
    const oscTop = hasOsc ? oscPanes[0].top : PAD_TOP + priceH;
    const oscHeight = hasOsc ? oscPanes[0].height : 0;

    const cam = cameraRef.current;
    const start = cam.start;
    const end = cam.end;
    const count = Math.max(4, end - start);
    const stepX = plotW / count;

    let minP: number;
    let maxP: number;
    let maxVol = 0;
    const iStart = Math.max(0, Math.floor(start));
    const iEnd = Math.min(bArr.length - 1, Math.ceil(end));

    for (let i = iStart; i <= iEnd; i++) {
      if (bArr[i].volume > maxVol) maxVol = bArr[i].volume;
    }

    if (cam.manualMin !== null && cam.manualMax !== null && cam.manualMax > cam.manualMin) {
      minP = cam.manualMin;
      maxP = cam.manualMax;
    } else {
      minP = Infinity;
      maxP = -Infinity;
      for (let i = iStart; i <= iEnd; i++) {
        if (bArr[i].low < minP) minP = bArr[i].low;
        if (bArr[i].high > maxP) maxP = bArr[i].high;
      }
      for (const pl of pArr) {
        if (!pl.overlay) continue;
        for (let i = iStart; i <= iEnd; i++) {
          const v = pl.values[i];
          if (v !== null && v !== undefined && Number.isFinite(v)) {
            if (v < minP) minP = v;
            if (v > maxP) maxP = v;
          }
        }
      }
      if (!Number.isFinite(minP) || !Number.isFinite(maxP) || minP === maxP) {
        const fallback = bArr[bArr.length - 1]?.close ?? 100;
        minP = fallback * 0.95;
        maxP = fallback * 1.05;
      }
      // Keep open position entry / SL / TP visible in auto-scale when not actively dragging
      const pos = dataRef.current.positionOverlay;
      const pendOrds = dataRef.current.pendingOrders;
      const isDraggingBracket =
        dragRef.current.kind === 'position-sl' ||
        dragRef.current.kind === 'position-tp' ||
        dragRef.current.kind === 'pending-limit';
      if (!isDraggingBracket && Number.isFinite(minP) && Number.isFinite(maxP) && maxP > minP) {
        const span = maxP - minP;
        const preview = posDragPreviewRef.current;
        if (pos) {
          const slVal = preview?.kind === 'sl' ? preview.price : pos.stopLoss;
          const tpVal = preview?.kind === 'tp' ? preview.price : pos.takeProfit;
          for (const pVal of [pos.entryPrice, slVal, tpVal, pos.liquidationPrice]) {
            if (typeof pVal === 'number' && Number.isFinite(pVal) && pVal > 0) {
              if (pVal >= minP - span * 2.5 && pVal <= maxP + span * 2.5) {
                if (pVal < minP) minP = pVal;
                if (pVal > maxP) maxP = pVal;
              }
            }
          }
        }
        if (pendOrds && pendOrds.length > 0) {
          for (const ord of pendOrds) {
            const oVal = ord.limitPrice;
            if (typeof oVal === 'number' && Number.isFinite(oVal) && oVal > 0) {
              if (oVal >= minP - span * 2.5 && oVal <= maxP + span * 2.5) {
                if (oVal < minP) minP = oVal;
                if (oVal > maxP) maxP = oVal;
              }
            }
          }
        }
      }
      const pad = (maxP - minP) * 0.1;
      minP -= pad;
      maxP += pad;
    }

    cam.lastMinP = minP;
    cam.lastMaxP = maxP;

    const xAt = (barFloat: number) => PAD_LEFT + (barFloat - start) * stepX;
    const yAt = (price: number) => PAD_TOP + ((maxP - price) / (maxP - minP)) * priceH;
    const barFromX = (px: number) => start + (px - PAD_LEFT) / stepX;
    const priceFromY = (py: number) => maxP - ((py - PAD_TOP) / priceH) * (maxP - minP);

    return {
      w,
      h,
      plotW,
      priceH,
      oscTop,
      oscHeight,
      oscPanes,
      hasOsc,
      start,
      end,
      iStart,
      iEnd,
      count,
      stepX,
      minP,
      maxP,
      maxVol,
      xAt,
      yAt,
      barFromX,
      priceFromY,
    };
  }, []);

  const formatBarDateAt = useCallback((barFloat: number): string => {
    const { bars: bArr, timeframe: tf, timezone: tz = 'UTC' } = dataRef.current;
    if (bArr.length === 0) return '';
    const idx = Math.round(barFloat);
    if (idx >= 0 && idx < bArr.length) {
      return formatBarDateInTz(bArr[idx].time, tf, tz);
    }
    const last = bArr[bArr.length - 1];
    const tfSec = timeframeToSeconds(tf);
    const estTs = last.time + (idx - (bArr.length - 1)) * tfSec;
    return formatBarDateInTz(estTs, tf, tz);
  }, []);

  const clampCamera = useCallback((start: number, end: number) => {
    const len = dataRef.current.bars.length;
    if (len < 2) return { start: 0, end: 10 };
    const span = Math.max(10, Math.min(len + FUTURE_WHITESPACE_MAX, end - start));
    const minStart = -Math.min(len * 0.4, 80);
    const maxEnd = len - 1 + FUTURE_WHITESPACE_MAX;
    let s = start;
    let e = start + span;
    if (s < minStart) {
      s = minStart;
      e = s + span;
    }
    if (e > maxEnd) {
      e = maxEnd;
      s = Math.max(minStart, e - span);
    }
    return { start: s, end: e };
  }, []);

  // Main 120fps Canvas Draw Function
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const {
      bars: bArr,
      plots: pArr,
      hlines: hArr,
      plotShapes: psArr,
      fills: fillArr,
      polylines: polyArr,
      lines: lineArr,
      boxes: boxArr,
      labels: labelArr,
      lineFills: lineFillArr,
      trades: trArr,
      isDark: dark,
      focusedTradeId: focusId,
      drawings: dArr,
      selectedId: selId,
      activeTool: tool,
      timeframe: tf,
      isLiveTicking: live,
      isReplayActive: replay,
      chartType: cType,
      hideDrawings: hideAll,
      positionOverlay: posOverlay,
      chartSettings: cs,
    } = dataRef.current;

    const g = getCoords();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(g.w * dpr);
    const targetH = Math.floor(g.h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Obsidian Dark / Crisp Light Palette (live Chart Settings aware)
    const bg = dark ? '#121212' : '#ffffff';
    const grid = dark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(228, 228, 231, 0.85)';
    const divider = dark ? '#242427' : '#e4e4e7';
    const textMuted = dark ? '#828287' : '#52525b';
    const bull = cs.bullColor;
    const bear = cs.bearColor;
    const crosshairColor = dark ? 'rgba(161, 161, 170, 0.5)' : 'rgba(82, 82, 91, 0.55)';
    const badgeBg = dark ? '#262629' : '#18181b';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, g.w, g.h);

    const rightEdge = g.w - PAD_RIGHT;
    const priceBottom = PAD_TOP + g.priceH;

    // 1. Price Grid + Y-axis labels
    const yTicks = niceTicks(g.minP, g.maxP, Math.max(4, Math.floor(g.priceH / 54)));
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.lineWidth = 1;
    ctx.strokeStyle = grid;
    for (const tick of yTicks) {
      const y = Math.round(g.yAt(tick)) + 0.5;
      if (y < PAD_TOP || y > priceBottom) continue;
      if (cs.showGrid) {
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
      }

      ctx.fillStyle = textMuted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(tick), rightEdge + 8, y);
    }

    // Vertical grid lines
    const xStep = Math.max(1, Math.round(g.count / Math.max(4, Math.floor(g.plotW / 120))));
    const firstGridBar = Math.floor(g.start / xStep) * xStep;
    if (cs.showGrid) {
      ctx.strokeStyle = grid;
      for (let i = firstGridBar; i <= Math.ceil(g.end); i += xStep) {
        const x = Math.round(g.xAt(i)) + 0.5;
        if (x < PAD_LEFT || x > rightEdge) continue;
        ctx.beginPath();
        ctx.moveTo(x, PAD_TOP);
        ctx.lineTo(x, g.h - PAD_BOTTOM);
        ctx.stroke();
      }
    }

    // Right price scale & bottom time scale divider lines
    ctx.strokeStyle = divider;
    ctx.beginPath();
    ctx.moveTo(rightEdge + 0.5, 0);
    ctx.lineTo(rightEdge + 0.5, g.h);
    ctx.moveTo(0, g.h - PAD_BOTTOM + 0.5);
    ctx.lineTo(g.w, g.h - PAD_BOTTOM + 0.5);
    ctx.stroke();

    // Clip plot area for candles, indicators, drawings
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD_LEFT, PAD_TOP, g.plotW, g.priceH);
    ctx.clip();

    // 2. Market session vertical bands (Asia / London / New York UTC on intraday charts)
    const activeTf = dataRef.current.timeframe ?? '1d';
    if (cs.showSessions && isIntradayTimeframe(activeTf) && bArr.length > 0) {
      const showAsia = cs.sessionAsia !== false;
      const showLondon = cs.sessionLondon !== false;
      const showNy = cs.sessionNewYork !== false;
      const drawSessionBand = (
        label: string,
        fill: string,
        labelCol: string,
        isMember: (utcHour: number) => boolean
      ) => {
        let runStart: number | null = null;
        for (let i = g.iStart; i <= g.iEnd + 1; i++) {
          const inSess =
            i <= g.iEnd &&
            bArr[i] &&
            isMember(new Date(bArr[i].time * 1000).getUTCHours());
          if (inSess && runStart === null) {
            runStart = i;
          } else if (!inSess && runStart !== null) {
            const x1 = g.xAt(runStart) - g.stepX / 2;
            const x2 = g.xAt(i - 1) + g.stepX / 2;
            ctx.fillStyle = fill;
            ctx.fillRect(x1, PAD_TOP, Math.max(1, x2 - x1), g.priceH);
            if (x2 - x1 >= 34) {
              ctx.save();
              ctx.fillStyle = labelCol;
              ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillText(label, x1 + 4, PAD_TOP + 6);
              ctx.restore();
            }
            runStart = null;
          }
        }
      };
      if (showAsia) {
        drawSessionBand(
          'ASIA',
          dark ? 'rgba(99, 102, 241, 0.055)' : 'rgba(99, 102, 241, 0.045)',
          dark ? 'rgba(165, 180, 252, 0.55)' : 'rgba(79, 70, 229, 0.55)',
          (h) => h >= 0 && h < 9
        );
      }
      if (showLondon) {
        drawSessionBand(
          'LDN',
          dark ? 'rgba(15, 169, 129, 0.055)' : 'rgba(15, 169, 129, 0.045)',
          dark ? 'rgba(110, 231, 183, 0.55)' : 'rgba(5, 150, 105, 0.55)',
          (h) => h >= 7 && h < 16
        );
      }
      if (showNy) {
        drawSessionBand(
          'NY',
          dark ? 'rgba(217, 119, 6, 0.055)' : 'rgba(217, 119, 6, 0.045)',
          dark ? 'rgba(252, 211, 77, 0.55)' : 'rgba(180, 83, 9, 0.55)',
          (h) => h >= 12 && h < 21
        );
      }
    }

    // 2b. Background regime shading
    const activeBgMap = bgMapRef.current;
    if (activeBgMap.size > 0) {
      for (let i = g.iStart; i <= g.iEnd; i++) {
        const c = activeBgMap.get(i);
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(g.xAt(i) - g.stepX / 2, PAD_TOP, Math.ceil(g.stepX) + 1, g.priceH);
      }
    }

    // 3. Candles, Hollow Candles, OHLC Bars, Heikin Ashi, Renko, Line, or Area
    if (cType === 'candles' || cType === 'heikin_ashi' || cType === 'renko') {
      const bodyW =
        cType === 'renko'
          ? Math.max(2, Math.min(22, g.stepX * 0.96))
          : Math.max(1, Math.min(18, g.stepX * 0.72));
      const activeBarColors = barColorMapRef.current;
      if (g.stepX < 0.75 && cType !== 'renko') {
        let curPx = -Infinity;
        let bOpen = 0;
        let bHigh = -Infinity;
        let bLow = Infinity;
        let bClose = 0;
        let bCol = '';
        const flushBucket = () => {
          if (curPx === -Infinity) return;
          ctx.strokeStyle = bCol;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(curPx + 0.5, g.yAt(bHigh));
          ctx.lineTo(curPx + 0.5, g.yAt(bLow));
          ctx.stroke();
          const yO = g.yAt(bOpen);
          const yC = g.yAt(bClose);
          ctx.fillStyle = bCol;
          ctx.fillRect(curPx, Math.min(yO, yC), 1, Math.max(1, Math.abs(yC - yO)));
        };
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const b = bArr[i];
          const px = Math.floor(g.xAt(i));
          const col = activeBarColors.get(i) ?? (b.close >= b.open ? bull : bear);
          if (px !== curPx) {
            flushBucket();
            curPx = px;
            bOpen = b.open;
            bHigh = b.high;
            bLow = b.low;
            bClose = b.close;
            bCol = col;
          } else {
            if (b.high > bHigh) bHigh = b.high;
            if (b.low < bLow) bLow = b.low;
            bClose = b.close;
            bCol = activeBarColors.get(i) ?? (bClose >= bOpen ? bull : bear);
          }
        }
        flushBucket();
      } else {
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const b = bArr[i];
          const x = g.xAt(i);
          const col = activeBarColors.get(i) ?? (b.close >= b.open ? bull : bear);
          if (cType !== 'renko') {
            ctx.strokeStyle = col;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(Math.round(x) + 0.5, g.yAt(b.high));
            ctx.lineTo(Math.round(x) + 0.5, g.yAt(b.low));
            ctx.stroke();
          }

          const yO = g.yAt(b.open);
          const yC = g.yAt(b.close);
          const top = Math.min(yO, yC);
          const bh = Math.max(1.2, Math.abs(yC - yO));
          ctx.fillStyle = col;
          ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
          if (cType === 'renko') {
            ctx.strokeStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(x - bodyW / 2, top, bodyW, bh);
          }
        }
      }
    } else if (cType === 'hollow') {
      const bodyW = Math.max(1.5, Math.min(18, g.stepX * 0.72));
      const activeBarColors = barColorMapRef.current;
      if (g.stepX < 0.75) {
        let curPx = -Infinity;
        let bOpen = 0;
        let bHigh = -Infinity;
        let bLow = Infinity;
        let bClose = 0;
        let bCol = '';
        const flushBucket = () => {
          if (curPx === -Infinity) return;
          ctx.strokeStyle = bCol;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(curPx + 0.5, g.yAt(bHigh));
          ctx.lineTo(curPx + 0.5, g.yAt(bLow));
          ctx.stroke();
        };
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const b = bArr[i];
          const px = Math.floor(g.xAt(i));
          const prevClose = i > 0 ? bArr[i - 1].close : b.open;
          const col = activeBarColors.get(i) ?? (b.close >= prevClose ? bull : bear);
          if (px !== curPx) {
            flushBucket();
            curPx = px;
            bOpen = b.open;
            bHigh = b.high;
            bLow = b.low;
            bClose = b.close;
            bCol = col;
          } else {
            if (b.high > bHigh) bHigh = b.high;
            if (b.low < bLow) bLow = b.low;
            bClose = b.close;
            bCol = activeBarColors.get(i) ?? (bClose >= bOpen ? bull : bear);
          }
        }
        flushBucket();
      } else {
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const b = bArr[i];
          const prevClose = i > 0 ? bArr[i - 1].close : b.open;
          const isUpCandle = b.close >= b.open;
          const col = activeBarColors.get(i) ?? (b.close >= prevClose ? bull : bear);
          const x = g.xAt(i);
          ctx.strokeStyle = col;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(x) + 0.5, g.yAt(b.high));
          ctx.lineTo(Math.round(x) + 0.5, g.yAt(b.low));
          ctx.stroke();

          const yO = g.yAt(b.open);
          const yC = g.yAt(b.close);
          const top = Math.min(yO, yC);
          const bh = Math.max(1.4, Math.abs(yC - yO));
          if (isUpCandle) {
            ctx.fillStyle = bg;
            ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.25;
            ctx.strokeRect(x - bodyW / 2 + 0.5, top + 0.5, Math.max(1, bodyW - 1), Math.max(1, bh - 1));
          } else {
            ctx.fillStyle = col;
            ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
          }
        }
      }
    } else if (cType === 'bars') {
      const tickW = Math.max(2, Math.min(8, g.stepX * 0.36));
      ctx.lineWidth = g.stepX < 0.75 ? 1 : 1.3;
      const activeBarColors = barColorMapRef.current;
      if (g.stepX < 0.75) {
        let curPx = -Infinity;
        let bOpen = 0;
        let bHigh = -Infinity;
        let bLow = Infinity;
        let bClose = 0;
        let bCol = '';
        const flushBucket = () => {
          if (curPx === -Infinity) return;
          ctx.strokeStyle = bCol;
          ctx.beginPath();
          ctx.moveTo(curPx + 0.5, g.yAt(bHigh));
          ctx.lineTo(curPx + 0.5, g.yAt(bLow));
          ctx.stroke();
        };
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const b = bArr[i];
          const px = Math.floor(g.xAt(i));
          const col = activeBarColors.get(i) ?? (b.close >= b.open ? bull : bear);
          if (px !== curPx) {
            flushBucket();
            curPx = px;
            bOpen = b.open;
            bHigh = b.high;
            bLow = b.low;
            bClose = b.close;
            bCol = col;
          } else {
            if (b.high > bHigh) bHigh = b.high;
            if (b.low < bLow) bLow = b.low;
            bClose = b.close;
            bCol = activeBarColors.get(i) ?? (bClose >= bOpen ? bull : bear);
          }
        }
        flushBucket();
      } else {
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const b = bArr[i];
          const x = Math.round(g.xAt(i)) + 0.5;
          const yO = Math.round(g.yAt(b.open)) + 0.5;
          const yC = Math.round(g.yAt(b.close)) + 0.5;
          ctx.strokeStyle = activeBarColors.get(i) ?? (b.close >= b.open ? bull : bear);
          ctx.beginPath();
          ctx.moveTo(x, g.yAt(b.high));
          ctx.lineTo(x, g.yAt(b.low));
          ctx.moveTo(x - tickW, yO);
          ctx.lineTo(x, yO);
          ctx.moveTo(x, yC);
          ctx.lineTo(x + tickW, yC);
          ctx.stroke();
        }
      }
    } else if (bArr.length > 0) {
      const lineCol = '#0fa981';
      ctx.beginPath();
      let started = false;
      let firstX = PAD_LEFT;
      let lastX = PAD_LEFT;
      const stride = g.stepX < 0.5 ? Math.max(1, Math.floor(0.5 / Math.max(1e-6, g.stepX))) : 1;
      for (let i = g.iStart; i <= g.iEnd; i += stride) {
        const x = g.xAt(i);
        const y = g.yAt(bArr[i].close);
        if (!started) {
          ctx.moveTo(x, y);
          firstX = x;
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      }
      if (stride > 1 && g.iEnd > g.iStart) {
        const xEnd = g.xAt(g.iEnd);
        ctx.lineTo(xEnd, g.yAt(bArr[g.iEnd].close));
        lastX = xEnd;
      }
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (cType === 'area' && started) {
        ctx.lineTo(lastX, priceBottom);
        ctx.lineTo(firstX, priceBottom);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, PAD_TOP, 0, priceBottom);
        grad.addColorStop(0, 'rgba(15, 169, 129, 0.28)');
        grad.addColorStop(1, 'rgba(15, 169, 129, 0.01)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    // 4.5. Overlay Pine Script fills (solid, per-bar color, and glowing vertical gradients)
    if (fillArr && fillArr.length > 0) {
      const plotById = new Map<string, PlotSeries>();
      for (const pl of pArr) plotById.set(pl.id, pl);
      const hlineById = new Map<string, HLineDef>();
      for (const hl of hArr) hlineById.set(hl.id, hl);

      for (const f of fillArr) {
        if (!f.overlay) continue;
        const p1 = f.plot1Id ? plotById.get(f.plot1Id) : undefined;
        const p2 = f.plot2Id ? plotById.get(f.plot2Id) : undefined;
        const hl1 = f.hline1Id ? hlineById.get(f.hline1Id) : undefined;
        const hl2 = f.hline2Id ? hlineById.get(f.hline2Id) : undefined;

        if ((!p1 || !p2) && (!hl1 || !hl2)) continue;

        if (hl1 && hl2) {
          const y1 = g.yAt(hl1.price);
          const y2 = g.yAt(hl2.price);
          const fillCol = f.color ?? f.barColors?.find(Boolean);
          if (fillCol) {
            ctx.fillStyle = fillCol;
            ctx.fillRect(PAD_LEFT, Math.min(y1, y2), rightEdge - PAD_LEFT, Math.abs(y2 - y1));
          }
          continue;
        }

        if (!p1 || !p2) continue;
        const hasGradient = Boolean(f.topColors || f.bottomColors);

        if (hasGradient) {
          const colW = Math.max(1.5, Math.abs(g.xAt(g.iStart + 1) - g.xAt(g.iStart)) + 0.9);
          for (let i = g.iStart; i <= g.iEnd; i++) {
            const v1 = p1.values[i];
            const v2 = p2.values[i];
            if (v1 === null || v1 === undefined || !Number.isFinite(v1)) continue;
            if (v2 === null || v2 === undefined || !Number.isFinite(v2)) continue;
            const tc = f.topColors?.[i] ?? 'rgba(0,0,0,0)';
            const bc = f.bottomColors?.[i] ?? 'rgba(0,0,0,0)';
            if (tc === 'rgba(0,0,0,0)' && bc === 'rgba(0,0,0,0)') continue;
            const y1 = g.yAt(v1);
            const y2 = g.yAt(v2);
            const tv = f.topValues?.[i];
            const bv = f.bottomValues?.[i];
            const yTop = tv !== null && tv !== undefined && Number.isFinite(tv) ? g.yAt(tv) : Math.min(y1, y2);
            const yBot = bv !== null && bv !== undefined && Number.isFinite(bv) ? g.yAt(bv) : Math.max(y1, y2);
            const x = g.xAt(i) - colW * 0.5;
            const minY = Math.min(y1, y2);
            const maxY = Math.max(y1, y2);
            if (maxY - minY < 0.25) continue;
            if (Math.abs(yBot - yTop) > 0.5) {
              const grad = ctx.createLinearGradient(0, yTop, 0, yBot);
              grad.addColorStop(0, tc);
              grad.addColorStop(1, bc);
              ctx.fillStyle = grad;
            } else {
              ctx.fillStyle = tc;
            }
            ctx.fillRect(x, minY, colW, maxY - minY);
          }
        } else {
          // Smooth contiguous polygon fills for solid or per-bar colored fill()
          let segStart = -1;
          const flushSeg = (endIdx: number, col: string) => {
            if (segStart < 0 || endIdx < segStart) return;
            ctx.fillStyle = col;
            ctx.beginPath();
            for (let k = segStart; k <= endIdx; k++) {
              const x = g.xAt(k);
              const y = g.yAt(p1.values[k]!);
              if (k === segStart) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            for (let k = endIdx; k >= segStart; k--) {
              ctx.lineTo(g.xAt(k), g.yAt(p2.values[k]!));
            }
            ctx.closePath();
            ctx.fill();
          };
          let segColor = '';
          for (let i = g.iStart; i <= g.iEnd; i++) {
            const v1 = p1.values[i];
            const v2 = p2.values[i];
            const col = f.barColors?.[i] ?? f.color ?? '';
            const valid =
              v1 !== null && v1 !== undefined && Number.isFinite(v1) &&
              v2 !== null && v2 !== undefined && Number.isFinite(v2) &&
              col.length > 0;
            if (!valid) {
              flushSeg(i - 1, segColor);
              segStart = -1;
              continue;
            }
            if (segStart < 0) {
              segStart = i;
              segColor = col;
            } else if (col !== segColor) {
              flushSeg(i, segColor);
              segStart = i;
              segColor = col;
            }
          }
          flushSeg(g.iEnd, segColor);
        }
      }
    }

    // 5. Overlay Indicators (with per-bar color support!)
    for (const pl of pArr) {
      if (!pl.overlay) continue;
      if (pl.style === 'circles') {
        const radius = Math.max(1.5, Math.min(3.5, pl.linewidth));
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const v = pl.values[i];
          if (v === null || v === undefined || !Number.isFinite(v)) continue;
          ctx.fillStyle = pl.barColors?.[i] ?? pl.color;
          ctx.beginPath();
          ctx.arc(g.xAt(i), g.yAt(v), radius, 0, Math.PI * 2);
          ctx.fill();
        }
        continue;
      }
      ctx.lineWidth = pl.linewidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (pl.barColors && pl.barColors.length > 0) {
        let segColor = '';
        let started = false;
        const strokeSeg = () => {
          if (!started) return;
          ctx.strokeStyle = segColor;
          ctx.stroke();
          started = false;
        };
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const v = pl.values[i];
          if (v === null || v === undefined || !Number.isFinite(v)) {
            strokeSeg();
            continue;
          }
          const x = g.xAt(i);
          const y = g.yAt(v);
          const c = pl.barColors[i] ?? pl.color;
          if (!started) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            segColor = c;
            started = true;
          } else if (c !== segColor) {
            ctx.lineTo(x, y);
            ctx.strokeStyle = segColor;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x, y);
            segColor = c;
          } else {
            ctx.lineTo(x, y);
          }
        }
        strokeSeg();
      } else {
        ctx.strokeStyle = pl.color;
        ctx.beginPath();
        let started = false;
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const v = pl.values[i];
          if (v === null || v === undefined || !Number.isFinite(v)) {
            started = false;
            continue;
          }
          const x = g.xAt(i);
          const y = g.yAt(v);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }
    }

    // 5.5. Overlay Pine Script polylines (e.g. Polynomial Regression Curves & Channels!)
    if (polyArr && polyArr.length > 0) {
      for (const poly of polyArr) {
        if (!poly.overlay || poly.points.length < 2) continue;
        ctx.save();
        ctx.beginPath();
        for (let p = 0; p < poly.points.length; p++) {
          const pt = poly.points[p];
          const x = g.xAt(pt.index);
          const y = g.yAt(pt.price);
          if (p === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (poly.closed) ctx.closePath();
        if (poly.fillColor && poly.closed) {
          ctx.fillStyle = poly.fillColor;
          ctx.fill();
        }
        ctx.strokeStyle = poly.lineColor;
        ctx.lineWidth = poly.lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        if (poly.lineStyle === 'dashed') ctx.setLineDash([5, 4]);
        else if (poly.lineStyle === 'dotted') ctx.setLineDash([2, 3]);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5.55. Overlay Pine Script boxes (Order Blocks, FVGs, Premium/Discount zones)
    if (boxArr && boxArr.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD_LEFT, PAD_TOP, Math.max(0, rightEdge - PAD_LEFT), Math.max(0, priceBottom - PAD_TOP));
      ctx.clip();
      const boxFontSize = (sz?: PineBoxDef['textSize']) =>
        sz === 'tiny' ? 9 : sz === 'small' ? 10 : sz === 'large' ? 13 : sz === 'huge' ? 16 : 11;
      for (const bx of boxArr) {
        if (!bx.overlay) continue;
        let x1 = g.xAt(bx.left);
        let x2 = g.xAt(bx.right);
        const y1 = g.yAt(bx.top);
        const y2 = g.yAt(bx.bottom);
        if (bx.extend === 'left' || bx.extend === 'both') x1 = PAD_LEFT;
        if (bx.extend === 'right' || bx.extend === 'both') x2 = rightEdge;
        const rx = Math.min(x1, x2);
        const rw = Math.max(1, Math.abs(x2 - x1));
        const ry = Math.min(y1, y2);
        const rh = Math.max(1, Math.abs(y2 - y1));
        if (rx + rw < PAD_LEFT || rx > rightEdge || ry + rh < PAD_TOP || ry > priceBottom) continue;
        if (bx.bgColor && bx.bgColor !== 'transparent') {
          ctx.fillStyle = bx.bgColor;
          ctx.fillRect(rx, ry, rw, rh);
        }
        if (bx.borderWidth > 0 && bx.borderColor && bx.borderColor !== 'transparent') {
          ctx.save();
          ctx.strokeStyle = bx.borderColor;
          ctx.lineWidth = bx.borderWidth;
          if (bx.borderStyle === 'dashed') ctx.setLineDash([5, 4]);
          else if (bx.borderStyle === 'dotted') ctx.setLineDash([2, 3]);
          ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);
          ctx.restore();
        }
        if (bx.text) {
          const fs = boxFontSize(bx.textSize);
          ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
          ctx.fillStyle = bx.textColor && bx.textColor !== 'transparent' ? bx.textColor : (dark ? '#e2e8f0' : '#0f172a');
          ctx.textAlign = bx.textHAlign === 'left' ? 'left' : bx.textHAlign === 'right' ? 'right' : 'center';
          ctx.textBaseline = bx.textVAlign === 'top' ? 'top' : bx.textVAlign === 'bottom' ? 'bottom' : 'middle';
          const tx = bx.textHAlign === 'left' ? rx + 4 : bx.textHAlign === 'right' ? rx + rw - 4 : rx + rw / 2;
          const ty = bx.textVAlign === 'top' ? ry + 3 : bx.textVAlign === 'bottom' ? ry + rh - 3 : ry + rh / 2;
          const linesTxt = bx.text.split('\n');
          if (linesTxt.length === 1) {
            ctx.fillText(bx.text, tx, ty);
          } else {
            const lh = fs + 2;
            const startY =
              bx.textVAlign === 'top'
                ? ty
                : bx.textVAlign === 'bottom'
                  ? ty - (linesTxt.length - 1) * lh
                  : ty - ((linesTxt.length - 1) * lh) / 2;
            for (let li = 0; li < linesTxt.length; li++) {
              ctx.fillText(linesTxt[li], tx, startY + li * lh);
            }
          }
        }
      }
      ctx.restore();
    }

    // 5.58. Overlay Pine Script linefills (between two line.new segments)
    if (lineFillArr && lineFillArr.length > 0 && lineArr && lineArr.length > 0) {
      const byId = new Map<string, PineLineDef>();
      for (const ln of lineArr) byId.set(ln.id, ln);
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD_LEFT, PAD_TOP, Math.max(0, rightEdge - PAD_LEFT), Math.max(0, priceBottom - PAD_TOP));
      ctx.clip();
      for (const lf of lineFillArr) {
        if (!lf.overlay || !lf.color || lf.color === 'transparent') continue;
        const l1 = byId.get(lf.line1Id);
        const l2 = byId.get(lf.line2Id);
        if (!l1 || !l2) continue;
        ctx.fillStyle = lf.color;
        ctx.beginPath();
        ctx.moveTo(g.xAt(l1.x1), g.yAt(l1.y1));
        ctx.lineTo(g.xAt(l1.x2), g.yAt(l1.y2));
        ctx.lineTo(g.xAt(l2.x2), g.yAt(l2.y2));
        ctx.lineTo(g.xAt(l2.x1), g.yAt(l2.y1));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 5.6. Overlay Pine Script lines (line.new segments)
    if (lineArr && lineArr.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD_LEFT, PAD_TOP, Math.max(0, rightEdge - PAD_LEFT), Math.max(0, priceBottom - PAD_TOP));
      ctx.clip();
      for (const ln of lineArr) {
        if (!ln.overlay || ln.color === 'transparent') continue;
        let x1 = g.xAt(ln.x1);
        let y1 = g.yAt(ln.y1);
        let x2 = g.xAt(ln.x2);
        let y2 = g.yAt(ln.y2);
        if ((ln.extend === 'left' || ln.extend === 'right' || ln.extend === 'both') && Math.abs(x2 - x1) > 0.001) {
          const slope = (y2 - y1) / (x2 - x1);
          if (ln.extend === 'left' || ln.extend === 'both') {
            y1 = y1 + slope * (PAD_LEFT - x1);
            x1 = PAD_LEFT;
          }
          if (ln.extend === 'right' || ln.extend === 'both') {
            y2 = y2 + slope * (rightEdge - x2);
            x2 = rightEdge;
          }
        }
        ctx.save();
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = ln.width;
        if (ln.style === 'dashed') ctx.setLineDash([5, 4]);
        else if (ln.style === 'dotted') ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 5.7. Overlay Pine Script labels (BOS, CHoCH, EQH/EQL, HH/LH/HL/LL, Strong/Weak)
    if (labelArr && labelArr.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD_LEFT, PAD_TOP, Math.max(0, rightEdge - PAD_LEFT), Math.max(0, priceBottom - PAD_TOP));
      ctx.clip();
      const lblFontSize = (sz: PineLabelDef['size']) =>
        sz === 'tiny' ? 9 : sz === 'small' ? 10 : sz === 'large' ? 13 : sz === 'huge' ? 16 : 11;
      for (const lb of labelArr) {
        if (!lb.overlay) continue;
        const x = g.xAt(lb.x);
        if (x < PAD_LEFT - 120 || x > rightEdge + 120) continue;
        const bi = Math.max(0, Math.min(bArr.length - 1, Math.round(lb.x)));
        const barRef = bArr[bi];
        let y = g.yAt(lb.y);
        if (lb.yloc === 'abovebar' && barRef) y = g.yAt(barRef.high) - 10;
        else if (lb.yloc === 'belowbar' && barRef) y = g.yAt(barRef.low) + 10;
        if (y < PAD_TOP - 60 || y > priceBottom + 60) continue;

        const fs = lblFontSize(lb.size);
        ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
        const linesTxt = lb.text ? lb.text.split('\n') : [];
        let maxW = 0;
        for (const t of linesTxt) maxW = Math.max(maxW, ctx.measureText(t).width);
        const padX = 6;
        const padY = 3;
        const lineH = fs + 2;
        const bw = maxW + padX * 2;
        const bh = Math.max(fs + 4, linesTxt.length * lineH + padY * 2);
        const ptr = 5;
        const hasBg = Boolean(lb.color && lb.color !== 'transparent' && lb.style !== 'none');

        if (lb.style === 'circle' || lb.style === 'diamond' || lb.style === 'square' || lb.style === 'triangleup' || lb.style === 'triangledown' || lb.style === 'arrowup' || lb.style === 'arrowdown' || lb.style === 'cross' || lb.style === 'xcross') {
          const r = fs * 0.45;
          ctx.fillStyle = lb.color !== 'transparent' ? lb.color : '#2962ff';
          ctx.strokeStyle = lb.color !== 'transparent' ? lb.color : '#2962ff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (lb.style === 'circle') {
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          } else if (lb.style === 'square') {
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
          } else if (lb.style === 'diamond') {
            ctx.moveTo(x, y - r * 1.2);
            ctx.lineTo(x + r * 1.2, y);
            ctx.lineTo(x, y + r * 1.2);
            ctx.lineTo(x - r * 1.2, y);
            ctx.closePath();
            ctx.fill();
          } else if (lb.style === 'triangleup' || lb.style === 'arrowup') {
            ctx.moveTo(x, y - r * 1.2);
            ctx.lineTo(x + r, y + r);
            ctx.lineTo(x - r, y + r);
            ctx.closePath();
            ctx.fill();
          } else if (lb.style === 'triangledown' || lb.style === 'arrowdown') {
            ctx.moveTo(x, y + r * 1.2);
            ctx.lineTo(x + r, y - r);
            ctx.lineTo(x - r, y - r);
            ctx.closePath();
            ctx.fill();
          } else if (lb.style === 'cross') {
            ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
            ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
            ctx.stroke();
          } else {
            ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
            ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
            ctx.stroke();
          }
          if (linesTxt.length > 0 && lb.textColor !== 'transparent') {
            ctx.fillStyle = lb.textColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(linesTxt[0], x, y - r - fs * 0.75);
          }
          continue;
        }

        if (linesTxt.length === 0) continue;

        let bx = x - bw / 2;
        let by = y - bh / 2;
        if (lb.style === 'labeldown') {
          by = y - bh - (hasBg ? ptr : 2);
        } else if (lb.style === 'labelup') {
          by = y + (hasBg ? ptr : 2);
        } else if (lb.style === 'labelleft') {
          bx = x + (hasBg ? ptr : 2);
        } else if (lb.style === 'labelright') {
          bx = x - bw - (hasBg ? ptr : 2);
        }

        if (hasBg) {
          ctx.fillStyle = lb.color;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 3);
          ctx.fill();
          if (lb.style === 'labeldown') {
            ctx.beginPath();
            ctx.moveTo(x - 4, by + bh);
            ctx.lineTo(x + 4, by + bh);
            ctx.lineTo(x, by + bh + ptr);
            ctx.closePath();
            ctx.fill();
          } else if (lb.style === 'labelup') {
            ctx.beginPath();
            ctx.moveTo(x - 4, by);
            ctx.lineTo(x + 4, by);
            ctx.lineTo(x, by - ptr);
            ctx.closePath();
            ctx.fill();
          } else if (lb.style === 'labelleft') {
            ctx.beginPath();
            ctx.moveTo(bx, y - 4);
            ctx.lineTo(bx, y + 4);
            ctx.lineTo(bx - ptr, y);
            ctx.closePath();
            ctx.fill();
          } else if (lb.style === 'labelright') {
            ctx.beginPath();
            ctx.moveTo(bx + bw, y - 4);
            ctx.lineTo(bx + bw, y + 4);
            ctx.lineTo(bx + bw + ptr, y);
            ctx.closePath();
            ctx.fill();
          }
        }

        if (lb.textColor !== 'transparent') {
          ctx.fillStyle = lb.textColor;
          ctx.textAlign = lb.textAlign === 'left' ? 'left' : lb.textAlign === 'right' ? 'right' : 'center';
          ctx.textBaseline = 'middle';
          const tx = lb.textAlign === 'left' ? bx + padX : lb.textAlign === 'right' ? bx + bw - padX : bx + bw / 2;
          const baseStartY = by + bh / 2 - ((linesTxt.length - 1) * lineH) / 2;
          for (let li = 0; li < linesTxt.length; li++) {
            ctx.fillText(linesTxt[li], tx, baseStartY + li * lineH);
          }
        }
      }
      ctx.restore();
    }

    // 6. Overlay hlines
    for (const hl of hArr) {
      if (!hl.overlay) continue;
      const y = Math.round(g.yAt(hl.price)) + 0.5;
      if (y < PAD_TOP || y > priceBottom) continue;
      ctx.save();
      ctx.strokeStyle = hl.color;
      ctx.lineWidth = 1;
      if (hl.linestyle === 'dashed') ctx.setLineDash([5, 4]);
      else if (hl.linestyle === 'dotted') ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(PAD_LEFT, y);
      ctx.lineTo(rightEdge, y);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Plot shapes
    for (const ps of psArr) {
      ctx.fillStyle = ps.color;
      for (const bi of ps.bars) {
        if (bi < g.iStart || bi > g.iEnd) continue;
        const b = bArr[bi];
        if (!b) continue;
        const x = g.xAt(bi);
        const below = ps.location === 'belowbar';
        const y = below ? g.yAt(b.low) + 14 : g.yAt(b.high) - 14;
        ctx.beginPath();
        if (below) {
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x - 4.5, y + 3.5);
          ctx.lineTo(x + 4.5, y + 3.5);
        } else {
          ctx.moveTo(x, y + 5);
          ctx.lineTo(x - 4.5, y - 3.5);
          ctx.lineTo(x + 4.5, y - 3.5);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    // 8. Trade execution markers
    if (cs.showTradeMarkers) {
      for (const tr of trArr) {
        const isFocused = focusId === tr.id;
        const win = tr.netPnl >= 0;
        if (tr.entryBar >= g.iStart && tr.entryBar <= g.iEnd) {
          const x = g.xAt(tr.entryBar);
          const isLong = tr.direction === 'long';
          const y = isLong ? g.yAt(bArr[tr.entryBar].low) + 15 : g.yAt(bArr[tr.entryBar].high) - 15;
          const sz = isFocused ? 7.5 : 5.5;
          ctx.fillStyle = isLong ? '#2962ff' : bear;
          ctx.beginPath();
          if (isLong) {
            ctx.moveTo(x, y - sz);
            ctx.lineTo(x - sz, y + sz);
            ctx.lineTo(x + sz, y + sz);
          } else {
            ctx.moveTo(x, y + sz);
            ctx.lineTo(x - sz, y - sz);
            ctx.lineTo(x + sz, y - sz);
          }
          ctx.closePath();
          ctx.fill();
        }
        if (!tr.isOpen && tr.exitBar >= g.iStart && tr.exitBar <= g.iEnd) {
          const x = g.xAt(tr.exitBar);
          const y = tr.direction === 'long' ? g.yAt(bArr[tr.exitBar].high) - 12 : g.yAt(bArr[tr.exitBar].low) + 12;
          ctx.fillStyle = win ? bull : bear;
          ctx.beginPath();
          ctx.arc(x, y, isFocused ? 5.5 : 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = bg;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }

    // 9. Persistent User Drawings (rendered crisp inside clip area; badges rendered unclipped below)
    const commonRc = {
      ctx,
      isDark: dark,
      w: g.w,
      h: g.h,
      padLeft: PAD_LEFT,
      padRight: PAD_RIGHT,
      padTop: PAD_TOP,
      priceH: g.priceH,
      xAt: g.xAt,
      yAt: g.yAt,
      formatPrice,
      formatBarDate: formatBarDateAt,
      bars: bArr,
    };
    if (!hideAll) {
      for (const d of dArr) {
        if (d.visible === false) continue;
        if (d.type === 'hline' || d.type === 'hray' || d.type === 'vline' || d.type === 'crossline') continue;
        renderDrawingItem(d, {
          ...commonRc,
          isSelected: d.id === selId,
          isHovered: d.id === hoveredDrawingIdRef.current && tool === 'crosshair',
          isDraft: false,
        });
      }
    }

    // Live Draft Drawing Preview (always visible while placing a drawing)
    {
      const hover = hoverRef.current;
      const draft = draftRef.current;
      if (dragRef.current.kind === 'drawing-drag') {
        if (dragRef.current.moved) {
          renderDrawingItem(
            applyDrawingDefault(
              buildTwoPointDrawing(
                '__drawing_drag_draft__',
                dragRef.current.type,
                dragRef.current.bar1,
                dragRef.current.price1,
                dragRef.current.bar2,
                dragRef.current.price2,
                dataRef.current.bars,
                false
              )
            ),
            { ...commonRc, isSelected: false, isHovered: false, isDraft: true }
          );
        }
      } else if (dragRef.current.kind === 'brush' && dragRef.current.points.length > 1) {
        const isHigh = tool === 'highlighter';
        renderDrawingItem(
          applyDrawingDefault({
            id: '__brush__',
            type: isHigh ? 'highlighter' : 'brush',
            bar1: 0,
            price1: 0,
            bar2: 0,
            price2: 0,
            points: dragRef.current.points,
            color: isHigh ? '#f5c451' : '#2962ff',
            lineWidth: isHigh ? 3 : 2,
            fillOpacity: isHigh ? 0.34 : 1,
          }),
          { ...commonRc, isSelected: false, isHovered: false, isDraft: true }
        );
      } else if (tool === 'path' && pathPointsRef.current.length > 0 && hover) {
        renderDrawingItem(
          applyDrawingDefault({
            id: '__path_draft__',
            type: 'path',
            bar1: pathPointsRef.current[0].bar,
            price1: pathPointsRef.current[0].price,
            bar2: hover.barFloat,
            price2: hover.price,
            points: [...pathPointsRef.current, { bar: hover.barFloat, price: hover.price }],
            color: '#2962ff',
            lineWidth: 2,
          }),
          { ...commonRc, isSelected: false, isHovered: false, isDraft: true }
        );
      } else if (
        draft &&
        hover &&
        tool !== 'crosshair' &&
        tool !== 'measure' &&
        tool !== 'text' &&
        tool !== 'pricelabel' &&
        tool !== 'hline' &&
        tool !== 'hray' &&
        tool !== 'vline' &&
        tool !== 'crossline' &&
        tool !== 'avwap' &&
        tool !== 'avp' &&
        tool !== 'brush' &&
        tool !== 'highlighter' &&
        tool !== 'path'
      ) {
        const isLongShort = tool === 'longpos' || tool === 'shortpos';
        const isChan = tool === 'channel';
        const isThreePoint =
          tool === 'triangle' || tool === 'pitchfork' || tool === 'fibext' || tool === 'sector';
        const rawPreview: ChartDrawing = {
          id: '__draft__',
          type: tool,
          bar1: draft.bar1,
          price1: draft.price1,
          bar2: draft.stage === 2 ? draft.bar2 : hover.barFloat,
          price2: draft.stage === 2 ? draft.price2 : hover.price,
          bar3:
            isThreePoint && draft.stage === 2
              ? hover.barFloat
              : tool === 'barspattern'
                ? Math.round(Math.max(draft.bar1, hover.barFloat)) + 2
                : undefined,
          price3:
            isChan && draft.stage === 2
              ? (() => {
                  const t = draft.bar2 === draft.bar1 ? 0 : (hover.barFloat - draft.bar1) / (draft.bar2 - draft.bar1);
                  const baseAtCursor = draft.price1 + (draft.price2 - draft.price1) * t;
                  return hover.price - baseAtCursor;
                })()
              : isThreePoint && draft.stage === 2
                ? hover.price
                : tool === 'barspattern'
                  ? hover.price
                  : isLongShort
                    ? (() => {
                        const dDist = Math.abs(hover.price - draft.price1) || Math.abs(draft.price1) * 0.01;
                        return tool === 'longpos' ? draft.price1 - dDist * 0.5 : draft.price1 + dDist * 0.5;
                      })()
                    : undefined,
          color:
            tool === 'rect' || tool === 'longpos' || tool === 'pricerange'
              ? '#0fa981'
              : tool === 'shortpos'
                ? '#e53945'
                : tool === 'posforecast'
                  ? hover.price >= draft.price1
                    ? '#0fa981'
                    : '#e53945'
                  : tool === 'ellipse' || tool === 'triangle' || tool === 'sector'
                    ? '#ab47bc'
                    : tool === 'fibext' || tool === 'pitchfork'
                      ? '#ff9800'
                      : '#2962ff',
          fillOpacity: 0.14,
        };
        const preview = applyDrawingDefault(rawPreview);
        renderDrawingItem(preview, {
          ...commonRc,
          isSelected: false,
          isHovered: false,
          isDraft: true,
        });
      }
    }

    // Measure ruler box (TradingView style: blue up / red down, internal arrows, 2-3 line stats pill)
    const mb = measureRef.current;
    if (mb) {
      const x1 = g.xAt(mb.bar1);
      const y1 = g.yAt(mb.price1);
      const x2 = g.xAt(mb.bar2);
      const y2 = g.yAt(mb.price2);
      const leftX = Math.min(x1, x2);
      const rightX = Math.max(x1, x2);
      const topY = Math.min(y1, y2);
      const botY = Math.max(y1, y2);
      const rw = rightX - leftX;
      const rh = botY - topY;
      const midX = (leftX + rightX) / 2;
      const midY = (topY + botY) / 2;

      const diff = mb.price2 - mb.price1;
      const pct = mb.price1 !== 0 ? (diff / mb.price1) * 100 : 0;
      const barsDiff = Math.round(mb.bar2 - mb.bar1);
      const absBars = Math.abs(barsDiff);
      const up = diff >= 0;
      const col = up ? '#2962ff' : '#f23645';
      const fillCol = up ? 'rgba(41,98,255,0.20)' : 'rgba(242,54,69,0.20)';

      // Translucent filled zone (no heavy outer border, matching TradingView)
      ctx.fillStyle = fillCol;
      ctx.fillRect(leftX, topY, Math.max(1, rw), Math.max(1, rh));

      // Subtle centerline arrows (vertical price direction & horizontal time direction)
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (rh >= 4) {
        const vDir = y2 <= y1 ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(midX, y1);
        ctx.lineTo(midX, y2);
        if (rh >= 10) {
          ctx.moveTo(midX - 4.5, y2 - vDir * 6);
          ctx.lineTo(midX, y2);
          ctx.lineTo(midX + 4.5, y2 - vDir * 6);
        }
        ctx.stroke();
      }

      if (rw >= 4) {
        const hDir = x2 >= x1 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x1, midY);
        ctx.lineTo(x2, midY);
        if (rw >= 10) {
          ctx.moveTo(x2 - hDir * 6, midY - 4.5);
          ctx.lineTo(x2, midY);
          ctx.lineTo(x2 - hDir * 6, midY + 4.5);
        }
        ctx.stroke();
      }

      // Compute exact elapsed duration & total volume from bar slice
      let durText = '';
      let volSum = 0;
      if (bArr.length > 0) {
        const iA = Math.max(0, Math.min(bArr.length - 1, Math.round(Math.min(mb.bar1, mb.bar2))));
        const iB = Math.max(0, Math.min(bArr.length - 1, Math.round(Math.max(mb.bar1, mb.bar2))));
        const dt = Math.abs(bArr[iB].time - bArr[iA].time);
        if (dt > 0) {
          const mins = Math.floor(dt / 60);
          const hrs = Math.floor(mins / 60);
          const days = Math.floor(hrs / 24);
          if (days > 0) {
            const remH = hrs % 24;
            durText = remH > 0 ? `, ${days}d ${remH}h` : `, ${days}d`;
          } else if (hrs > 0) {
            const remM = mins % 60;
            durText = remM > 0 ? `, ${hrs}h ${remM}m` : `, ${hrs}h`;
          } else if (mins > 0) {
            durText = `, ${mins}m`;
          } else {
            durText = `, ${Math.round(dt)}s`;
          }
        }
        for (let k = iA; k <= iB; k++) {
          const v = bArr[k]?.volume;
          if (Number.isFinite(v) && v > 0) volSum += v;
        }
      }

      const fmtVol = (v: number): string => {
        if (v >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
        if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
        if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
        if (v >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
        return v >= 10 ? v.toFixed(0) : v.toFixed(2);
      };

      const sign = diff > 0 ? '+' : '';
      const line1 = `${sign}${formatPrice(diff)} (${sign}${pct.toFixed(2)}%)`;
      const line2 = `${absBars} ${absBars === 1 ? 'bar' : 'bars'}${durText}`;
      const line3 = volSum > 0 ? `Vol ${fmtVol(volSum)}` : '';

      ctx.font = '600 11px "JetBrains Mono", monospace';
      const w1 = ctx.measureText(line1).width;
      ctx.font = '500 11px "JetBrains Mono", monospace';
      const w2 = ctx.measureText(line2).width;
      const w3 = line3 ? ctx.measureText(line3).width : 0;

      const boxW = Math.max(w1, w2, w3) + 20;
      const lineH = 15;
      const padV = 6;
      const linesCount = line3 ? 3 : 2;
      const boxH = linesCount * lineH + padV * 2;

      const bx = Math.max(PAD_LEFT + 4, Math.min(g.w - PAD_RIGHT - boxW - 4, midX - boxW / 2));
      const desiredY = up ? topY - boxH - 8 : botY + 8;
      const by = Math.max(PAD_TOP + 6, Math.min(PAD_TOP + g.priceH - boxH - 6, desiredY));

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 4);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(line1, bx + boxW / 2, by + padV + lineH * 0.5);
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(line2, bx + boxW / 2, by + padV + lineH * 1.5);
      if (line3) {
        ctx.fillText(line3, bx + boxW / 2, by + padV + lineH * 2.5);
      }
    }

    ctx.restore(); // end main plot clip

    // 9b. Unclipped Hline / Vline drawings (so their axis badges draw cleanly on the price/time scales!)
    if (!hideAll) {
      const commonRc = {
        ctx,
        isDark: dark,
        w: g.w,
        h: g.h,
        padLeft: PAD_LEFT,
        padRight: PAD_RIGHT,
        padTop: PAD_TOP,
        priceH: g.priceH,
        xAt: g.xAt,
        yAt: g.yAt,
        formatPrice,
        formatBarDate: formatBarDateAt,
        bars: bArr,
      };
      for (const d of dArr) {
        if (d.visible === false) continue;
        if (d.type !== 'hline' && d.type !== 'hray' && d.type !== 'vline' && d.type !== 'crossline') continue;
        renderDrawingItem(d, {
          ...commonRc,
          isSelected: d.id === selId,
          isHovered: d.id === hoveredDrawingIdRef.current && tool === 'crosshair',
          isDraft: false,
        });
      }
    }

    // 9b2. Unclipped Measure Ruler Axis Range Highlights (TradingView signature strip)
    if (mb) {
      const mx1 = g.xAt(mb.bar1);
      const mx2 = g.xAt(mb.bar2);
      const my1 = g.yAt(mb.price1);
      const my2 = g.yAt(mb.price2);
      const up = mb.price2 >= mb.price1;
      const stripCol = up ? 'rgba(41,98,255,0.22)' : 'rgba(242,54,69,0.22)';
      const lineCol = up ? '#2962ff' : '#f23645';

      // Right price axis range band
      const yTop = Math.max(PAD_TOP, Math.min(my1, my2));
      const yBot = Math.min(PAD_TOP + g.priceH, Math.max(my1, my2));
      if (yBot > yTop) {
        ctx.fillStyle = stripCol;
        ctx.fillRect(g.w - PAD_RIGHT, yTop, PAD_RIGHT, yBot - yTop);
        ctx.fillStyle = lineCol;
        ctx.fillRect(g.w - PAD_RIGHT, yTop, 2, yBot - yTop);
      }

      // Bottom time axis range band
      const xLeft = Math.max(PAD_LEFT, Math.min(mx1, mx2));
      const xRight = Math.min(g.w - PAD_RIGHT, Math.max(mx1, mx2));
      if (xRight > xLeft) {
        ctx.fillStyle = stripCol;
        ctx.fillRect(xLeft, g.h - PAD_BOTTOM, xRight - xLeft, PAD_BOTTOM);
        ctx.fillStyle = lineCol;
        ctx.fillRect(xLeft, g.h - PAD_BOTTOM, xRight - xLeft, 2);
      }
    }

    // 9c. Active Price / Drawing Alert Lines (amber dashed)
    const symAlerts = dataRef.current.alerts.filter(
      (a) => a.enabled && a.symbol === dataRef.current.symbol && (a.kind === 'price' || a.kind === 'drawing')
    );
    if (symAlerts.length > 0 && bArr.length > 0) {
      const lastBarIdx = bArr.length - 1;
      for (const alert of symAlerts) {
        let lvl: number | null = alert.targetValue;
        if (alert.kind === 'drawing' && alert.drawingId) {
          const found = dArr.find((dr) => dr.id === alert.drawingId);
          if (found) lvl = getDrawingAlertPrice(found, lastBarIdx);
        }
        if (lvl === null || !Number.isFinite(lvl)) continue;
        const y = Math.round(g.yAt(lvl)) + 0.5;
        if (y < PAD_TOP || y > priceBottom) continue;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.restore();

        // Compact alert tag on right edge
        const label = `⏰ ${formatPrice(lvl)}`;
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 10;
        const bx = rightEdge - tw - 4;
        const by = y - 8;
        ctx.fillStyle = dark ? 'rgba(24, 24, 27, 0.92)' : 'rgba(255, 255, 255, 0.94)';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d97706';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + 5, y + 0.5);
      }
    }

    // 9.5. Interactive Paper Position Bracket (Entry, draggable SL & TP lines)
    posHitTargetsRef.current = [];
    if (posOverlay) {
      const roundTagPx = (p: number) => {
        if (Math.abs(p) >= 1000) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (Math.abs(p) >= 1) return p.toFixed(3);
        if (Math.abs(p) >= 0.01) return p.toFixed(5);
        return p.toFixed(7);
      };
      const fmtUsd = (val: number) =>
        `${val >= 0 ? '+' : '-'}$${Math.abs(val) >= 1000 ? Math.abs(val).toLocaleString('en-US', { maximumFractionDigits: 0 }) : Math.abs(val).toFixed(2)}`;
      const lastPx = bArr[bArr.length - 1]?.close ?? posOverlay.entryPrice;
      const preview = posDragPreviewRef.current;
      const activeSl = preview?.kind === 'sl' ? preview.price : posOverlay.stopLoss;
      const activeTp = preview?.kind === 'tp' ? preview.price : posOverlay.takeProfit;
      const isLong = posOverlay.side === 'long';
      const entryCol = isLong ? '#2962ff' : '#ff9800';
      const entryY = Math.round(g.yAt(posOverlay.entryPrice)) + 0.5;
      const hoverKind = posHoverKindRef.current;
      const draggingKind =
        dragRef.current.kind === 'position-sl'
          ? 'sl'
          : dragRef.current.kind === 'position-tp'
            ? 'tp'
            : null;

      // Subtle shaded risk / reward bands when hovering or dragging SL/TP
      if (draggingKind || hoverKind === 'sl' || hoverKind === 'tp') {
        if (activeSl && activeSl > 0) {
          const sy = g.yAt(activeSl);
          const yTop = Math.max(PAD_TOP, Math.min(entryY, sy));
          const yBot = Math.min(priceBottom, Math.max(entryY, sy));
          if (yBot > yTop) {
            ctx.fillStyle = 'rgba(242, 54, 69, 0.08)';
            ctx.fillRect(PAD_LEFT, yTop, rightEdge - PAD_LEFT, yBot - yTop);
          }
        }
        if (activeTp && activeTp > 0) {
          const ty = g.yAt(activeTp);
          const yTop = Math.max(PAD_TOP, Math.min(entryY, ty));
          const yBot = Math.min(priceBottom, Math.max(entryY, ty));
          if (yBot > yTop) {
            ctx.fillStyle = 'rgba(8, 153, 129, 0.08)';
            ctx.fillRect(PAD_LEFT, yTop, rightEdge - PAD_LEFT, yBot - yTop);
          }
        }
      }

      const drawPillButton = (
        text: string,
        x: number,
        cy: number,
        bg: string,
        fg: string,
        borderCol: string,
        h = 18,
        padX = 6
      ) => {
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(text).width;
        const bw = tw + padX * 2;
        const by = cy - h / 2;
        ctx.fillStyle = bg;
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, by, bw, h, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = fg;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + padX, cy + 0.5);
        return { x1: x, y1: by, x2: x + bw, y2: by + h, width: bw };
      };

      const drawOrderBracketLine = (kind: 'sl' | 'tp', priceVal: number) => {
        const y = Math.round(g.yAt(priceVal)) + 0.5;
        if (y < PAD_TOP || y > priceBottom) return;
        const isSl = kind === 'sl';
        const isTrailing = isSl && Boolean(posOverlay.isTrailingStop);
        const col = isTrailing ? '#d97706' : isSl ? '#e53945' : '#0fa981';
        const isHot = hoverKind === kind || hoverKind === (isSl ? 'sl-remove' : 'tp-remove') || draggingKind === kind;
        const pnl = isLong
          ? (priceVal - posOverlay.entryPrice) * posOverlay.qty
          : (posOverlay.entryPrice - priceVal) * posOverlay.qty;
        const pct = posOverlay.sizeUsd > 0 ? (pnl / posOverlay.sizeUsd) * 100 : 0;

        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = isHot ? 1.8 : 1.2;
        ctx.setLineDash(isHot ? [] : isTrailing ? [3, 3] : [5, 4]);
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.restore();

        // Register full horizontal line hit zone for easy dragging (±7px)
        posHitTargetsRef.current.push({
          kind,
          x1: PAD_LEFT,
          y1: y - 7,
          x2: rightEdge,
          y2: y + 7,
        });

        // Tag pill on the chart left-center showing SL/TSL/TP + est. P&L + drag hint
        const tagLabel = `${isTrailing ? 'TSL' : isSl ? 'SL' : 'TP'} ${roundTagPx(priceVal)}  ${fmtUsd(pnl)} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
        const tagBg = isHot ? col : dark ? '#18181a' : '#ffffff';
        const tagFg = isHot ? '#ffffff' : col;
        const tagX = PAD_LEFT + 10;
        const pill = drawPillButton(tagLabel, tagX, y, tagBg, tagFg, col, 18, 7);

        // Close/remove button right next to pill
        const remRect = drawPillButton(
          '×',
          pill.x2 + 2,
          y,
          dark ? '#18181a' : '#ffffff',
          col,
          col,
          18,
          5
        );
        // Push remove target BEFORE line target so × clicks win over drag
        posHitTargetsRef.current.unshift({
          kind: isSl ? 'sl-remove' : 'tp-remove',
          x1: remRect.x1,
          y1: remRect.y1,
          x2: remRect.x2,
          y2: remRect.y2,
        });

        // Right Y-axis price tag
        const boxH = 17;
        const boxY = Math.max(PAD_TOP, Math.min(priceBottom - boxH, y - boxH / 2));
        ctx.fillStyle = col;
        ctx.fillRect(rightEdge, boxY, PAD_RIGHT, boxH);
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(roundTagPx(priceVal), rightEdge + PAD_RIGHT / 2, boxY + boxH / 2 + 0.5);
      };

      // Draw SL and TP lines first (so Entry tag renders cleanly on top if near)
      if (activeSl && activeSl > 0) drawOrderBracketLine('sl', activeSl);
      if (activeTp && activeTp > 0) drawOrderBracketLine('tp', activeTp);

      // Draw Entry line + unrealized P&L + drag-out SL/TP buttons + close ×
      if (entryY >= PAD_TOP && entryY <= priceBottom) {
        ctx.save();
        ctx.strokeStyle = entryCol;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, entryY);
        ctx.lineTo(rightEdge, entryY);
        ctx.stroke();
        ctx.restore();

        const uPnl = isLong
          ? (lastPx - posOverlay.entryPrice) * posOverlay.qty
          : (posOverlay.entryPrice - lastPx) * posOverlay.qty;
        const entryLabel = `${posOverlay.side.toUpperCase()} ${roundTagPx(posOverlay.entryPrice)}  ${fmtUsd(uPnl)}`;
        let curX = PAD_LEFT + 10;
        const ePill = drawPillButton(entryLabel, curX, entryY, entryCol, '#ffffff', entryCol, 19, 7);
        curX = ePill.x2 + 2;

        // If SL is not set yet, offer drag-out "+ SL" handle
        if ((!activeSl || activeSl <= 0) && dataRef.current.onUpdatePositionSlTp) {
          const slBtn = drawPillButton(
            '+ SL',
            curX,
            entryY,
            hoverKind === 'spawn-sl' ? '#e53945' : dark ? '#18181a' : '#ffffff',
            hoverKind === 'spawn-sl' ? '#ffffff' : '#e53945',
            '#e53945',
            19,
            6
          );
          posHitTargetsRef.current.unshift({
            kind: 'spawn-sl',
            x1: slBtn.x1,
            y1: slBtn.y1,
            x2: slBtn.x2,
            y2: slBtn.y2,
          });
          curX = slBtn.x2 + 2;
        }

        // If TP is not set yet, offer drag-out "+ TP" handle
        if ((!activeTp || activeTp <= 0) && dataRef.current.onUpdatePositionSlTp) {
          const tpBtn = drawPillButton(
            '+ TP',
            curX,
            entryY,
            hoverKind === 'spawn-tp' ? '#0fa981' : dark ? '#18181a' : '#ffffff',
            hoverKind === 'spawn-tp' ? '#ffffff' : '#0fa981',
            '#0fa981',
            19,
            6
          );
          posHitTargetsRef.current.unshift({
            kind: 'spawn-tp',
            x1: tpBtn.x1,
            y1: tpBtn.y1,
            x2: tpBtn.x2,
            y2: tpBtn.y2,
          });
          curX = tpBtn.x2 + 2;
        }

        // Quick Close button
        if (dataRef.current.onClosePosition) {
          const closeBtn = drawPillButton(
            '×',
            curX,
            entryY,
            hoverKind === 'entry-close' ? '#e53945' : dark ? '#18181a' : '#ffffff',
            hoverKind === 'entry-close' ? '#ffffff' : dark ? '#e4e4e7' : '#121212',
            entryCol,
            19,
            6
          );
          posHitTargetsRef.current.unshift({
            kind: 'entry-close',
            x1: closeBtn.x1,
            y1: closeBtn.y1,
            x2: closeBtn.x2,
            y2: closeBtn.y2,
          });
        }
      }

      // Draw Isolated Margin Liquidation Price guide line when leverage > 1
      if (posOverlay.liquidationPrice && posOverlay.liquidationPrice > 0) {
        const liqY = Math.round(g.yAt(posOverlay.liquidationPrice)) + 0.5;
        if (liqY >= PAD_TOP && liqY <= priceBottom) {
          ctx.save();
          ctx.strokeStyle = 'rgba(229, 57, 69, 0.65)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2, 4]);
          ctx.beginPath();
          ctx.moveTo(PAD_LEFT, liqY);
          ctx.lineTo(rightEdge, liqY);
          ctx.stroke();
          ctx.restore();

          drawPillButton(
            `LIQ ${roundTagPx(posOverlay.liquidationPrice)}`,
            PAD_LEFT + 10,
            liqY,
            dark ? '#18181a' : '#ffffff',
            '#e53945',
            'rgba(229, 57, 69, 0.6)',
            16,
            6
          );

          const boxH = 16;
          const boxY = Math.max(PAD_TOP, Math.min(priceBottom - boxH, liqY - boxH / 2));
          ctx.fillStyle = 'rgba(229, 57, 69, 0.85)';
          ctx.fillRect(rightEdge, boxY, PAD_RIGHT, boxH);
          ctx.fillStyle = '#ffffff';
          ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(roundTagPx(posOverlay.liquidationPrice), rightEdge + PAD_RIGHT / 2, boxY + boxH / 2 + 0.5);
        }
      }
    }

    // 9b. Draggable Pending Limit Order Lines
    const pendingList = dataRef.current.pendingOrders;
    if (pendingList && pendingList.length > 0) {
      const lastBarRef = bArr[bArr.length - 1]?.close ?? 0;
      const preview = posDragPreviewRef.current;
      const hoverKind = posHoverKindRef.current;
      const hoverOrdId = posHoverOrderIdRef.current;
      const roundTagPx = (v: number) =>
        Math.abs(v) >= 1000 ? v.toFixed(2) : Math.abs(v) >= 1 ? v.toFixed(3) : v.toFixed(5);
      const drawLimitPill = (
        text: string,
        x: number,
        cy: number,
        bg: string,
        fg: string,
        borderCol: string,
        h = 18,
        padX = 6
      ) => {
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(text).width;
        const bw = tw + padX * 2;
        const by = cy - h / 2;
        ctx.fillStyle = bg;
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, by, bw, h, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = fg;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + padX, cy + 0.5);
        return { x1: x, y1: by, x2: x + bw, y2: by + h };
      };

      for (const ord of pendingList) {
        const isDraggingThis = preview?.kind === 'limit' && preview.orderId === ord.id;
        const px = isDraggingThis ? preview.price : ord.limitPrice;
        const y = Math.round(g.yAt(px)) + 0.5;
        if (y < PAD_TOP || y > priceBottom) continue;
        const isHot =
          isDraggingThis ||
          (hoverOrdId === ord.id && (hoverKind === 'limit-order' || hoverKind === 'limit-cancel'));
        const col = ord.side === 'long' ? '#2962ff' : '#d97706';

        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = isHot ? 1.8 : 1.25;
        ctx.setLineDash(isHot ? [] : [6, 4]);
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.restore();

        posHitTargetsRef.current.push({
          kind: 'limit-order',
          orderId: ord.id,
          x1: PAD_LEFT,
          y1: y - 7,
          x2: rightEdge,
          y2: y + 7,
        });

        const distPct = lastBarRef > 0 ? ((px - lastBarRef) / lastBarRef) * 100 : 0;
        const levTag = ord.leverage && ord.leverage > 1 ? ` ${ord.leverage}x` : '';
        const ocoTag = ord.ocoGroupId ? ' OCO' : '';
        const kindTag = ord.triggerKind === 'stop' ? 'STOP' : 'LIMIT';
        const label = `${kindTag} ${ord.side.toUpperCase()}${levTag}${ocoTag} ${roundTagPx(px)}  (${distPct >= 0 ? '+' : ''}${distPct.toFixed(2)}%)`;
        const pill = drawLimitPill(
          label,
          PAD_LEFT + 10,
          y,
          isHot ? col : dark ? '#18181a' : '#ffffff',
          isHot ? '#ffffff' : col,
          col,
          18,
          7
        );

        if (dataRef.current.onCancelPendingOrder) {
          const xRect = drawLimitPill(
            '×',
            pill.x2 + 2,
            y,
            dark ? '#18181a' : '#ffffff',
            col,
            col,
            18,
            5
          );
          posHitTargetsRef.current.unshift({
            kind: 'limit-cancel',
            orderId: ord.id,
            x1: xRect.x1,
            y1: xRect.y1,
            x2: xRect.x2,
            y2: xRect.y2,
          });
        }

        const boxH = 17;
        const boxY = Math.max(PAD_TOP, Math.min(priceBottom - boxH, y - boxH / 2));
        ctx.fillStyle = col;
        ctx.fillRect(rightEdge, boxY, PAD_RIGHT, boxH);
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(roundTagPx(px), rightEdge + PAD_RIGHT / 2, boxY + boxH / 2 + 0.5);
      }
    }

    // 9c. Replay-from-Journal closed trade reference lines
    const rTrade = dataRef.current.replayTrade;
    if (rTrade) {
      const levels: Array<{ px: number; label: string; color: string; dash: number[] }> = [
        {
          px: rTrade.entryPrice,
          label: `ENTRY ${rTrade.side.toUpperCase()} ${formatAssetPrice(rTrade.entryPrice, rTrade.symbol)}`,
          color: '#2962ff',
          dash: [4, 3],
        },
        {
          px: rTrade.exitPrice,
          label: `EXIT (${rTrade.reason}) ${formatAssetPrice(rTrade.exitPrice, rTrade.symbol)}`,
          color: rTrade.netPnl >= 0 ? '#0fa981' : '#e53945',
          dash: [2, 2],
        },
      ];
      if (rTrade.stopLoss && rTrade.stopLoss > 0) {
        levels.push({
          px: rTrade.stopLoss,
          label: `ORIG SL ${formatAssetPrice(rTrade.stopLoss, rTrade.symbol)}`,
          color: '#e53945',
          dash: [5, 4],
        });
      }
      if (rTrade.takeProfit && rTrade.takeProfit > 0) {
        levels.push({
          px: rTrade.takeProfit,
          label: `ORIG TP ${formatAssetPrice(rTrade.takeProfit, rTrade.symbol)}`,
          color: '#0fa981',
          dash: [5, 4],
        });
      }
      for (const lv of levels) {
        const y = Math.round(g.yAt(lv.px)) + 0.5;
        if (y < PAD_TOP || y > priceBottom) continue;
        ctx.save();
        ctx.setLineDash(lv.dash);
        ctx.strokeStyle = hexAlpha(lv.color, 0.8);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(lv.label).width;
        const bx = rightEdge - tw - 16;
        ctx.fillStyle = dark ? '#18181a' : '#ffffff';
        ctx.strokeStyle = lv.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, y - 9, tw + 12, 18, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = lv.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(lv.label, bx + 6, y + 0.5);
        ctx.restore();
      }
    }

    // 10. Live Last Price dashed line & TradingView Countdown Badge
    const lastBar = bArr[bArr.length - 1];
    if (lastBar) {
      const ly = Math.round(g.yAt(lastBar.close)) + 0.5;
      const flashing = Date.now() < flashRef.current.until ? flashRef.current.dir : null;
      const lastCol =
        flashing === 'up'
          ? '#0fa981'
          : flashing === 'down'
            ? '#e53945'
            : lastBar.close >= lastBar.open
              ? bull
              : bear;
      if (ly >= PAD_TOP && ly <= priceBottom) {
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = lastCol;
        ctx.lineWidth = flashing ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, ly);
        ctx.lineTo(rightEdge, ly);
        ctx.stroke();
        ctx.restore();

        const showCountdown = Boolean(cs.showCountdown && countdownRef.current && live && !replay);
        const boxH = showCountdown ? 34 : 20;
        const boxY = Math.max(PAD_TOP, Math.min(priceBottom - boxH, ly - boxH / 2));

        ctx.save();
        ctx.fillStyle = lastCol;
        ctx.beginPath();
        ctx.roundRect(rightEdge + 1, boxY, PAD_RIGHT - 4, boxH, 3);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(
          formatPrice(lastBar.close),
          rightEdge + 7,
          showCountdown ? boxY + 11 : boxY + boxH / 2
        );
        if (showCountdown) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillText(countdownRef.current, rightEdge + 7, boxY + 24);
        }
      }
    }

    // 11. Independent Stacked Oscillator / Volume Sub-Panes
    const hoverBarIdx = hoverRef.current
      ? Math.max(0, Math.min(bArr.length - 1, hoverRef.current.barIdx))
      : Math.max(0, bArr.length - 1);

    const formatOscTick = (v: number) => {
      const abs = Math.abs(v);
      if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
      if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
      if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
      return abs >= 10 ? v.toFixed(0) : v.toFixed(2);
    };

    for (let pIdx = 0; pIdx < g.oscPanes.length; pIdx++) {
      const pane = g.oscPanes[pIdx];
      const dividerY = Math.round(pane.dividerY) + 0.5;
      const isResizingThis = dragRef.current.kind === 'osc-resize' && dragRef.current.paneIdx === pIdx;
      const isHoverThis = oscHoverIdxRef.current === pIdx || isResizingThis;

      // Pane top divider + emerald drag handle affordance
      ctx.save();
      ctx.strokeStyle = isHoverThis ? '#0fa981' : divider;
      ctx.lineWidth = isHoverThis ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(0, dividerY);
      ctx.lineTo(g.w, dividerY);
      ctx.stroke();
      if (isHoverThis) {
        const gripW = 40;
        const gripH = 4;
        const gripX = Math.round(PAD_LEFT + g.plotW / 2 - gripW / 2);
        const gripY = Math.round(dividerY - gripH / 2);
        ctx.fillStyle = '#0fa981';
        ctx.beginPath();
        ctx.roundRect(gripX, gripY, gripW, gripH, 2);
        ctx.fill();
      }
      ctx.restore();

      // Independent min/max scale strictly for this pane
      let oMin = Infinity;
      let oMax = -Infinity;
      let allNonNegative = true;
      for (const pl of pane.plots) {
        for (let i = g.iStart; i <= g.iEnd; i++) {
          const v = pl.values[i];
          if (v !== null && v !== undefined && Number.isFinite(v)) {
            if (v < oMin) oMin = v;
            if (v > oMax) oMax = v;
            if (v < 0) allNonNegative = false;
          }
        }
      }
      for (const hl of pane.hlines) {
        if (hl.price < oMin) oMin = hl.price;
        if (hl.price > oMax) oMax = hl.price;
        if (hl.price < 0) allNonNegative = false;
      }
      if (!Number.isFinite(oMin) || !Number.isFinite(oMax) || oMin === oMax) {
        const flatVal = Number.isFinite(oMax) ? oMax : 0;
        oMin = flatVal > 0 ? 0 : flatVal - 1;
        oMax = flatVal > 0 ? flatVal * 1.2 : flatVal + 1;
      }

      const anchorZero = pane.hlines.length === 0 && allNonNegative && pane.plots.some((pl) => pl.style === 'histogram');
      const rawMax = oMax;
      const oPad = (oMax - oMin) * (anchorZero ? 0.06 : 0.1);
      if (anchorZero) {
        oMin = 0;
        oMax = Math.max(1e-6, oMax + oPad);
      } else {
        oMin -= oPad;
        oMax += oPad;
      }
      const oyAt = (v: number) => pane.top + ((oMax - v) / Math.max(1e-9, oMax - oMin)) * pane.height;
      const clampTickY = (y: number) => Math.max(pane.top + 7, Math.min(pane.top + pane.height - 7, y));

      // Reference horizontal lines for this pane
      for (const hl of pane.hlines) {
        const y = Math.round(oyAt(hl.price)) + 0.5;
        if (y < pane.top - 1 || y > pane.top + pane.height + 1) continue;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = hl.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = textMuted;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(hl.price), rightEdge + 8, clampTickY(y));
      }

      // Compact scale tick labels when no hlines already label this pane
      if (pane.hlines.length === 0) {
        const topVal = rawMax;
        const midVal = (topVal + (anchorZero ? 0 : oMin)) / 2;
        ctx.fillStyle = textMuted;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatOscTick(topVal), rightEdge + 8, clampTickY(oyAt(topVal)));
        if (Math.abs(topVal - midVal) > 1e-6 && pane.height >= 48) {
          ctx.fillText(formatOscTick(midVal), rightEdge + 8, clampTickY(oyAt(midVal)));
        }
      }

      // Strictly clip plot bars & lines inside this pane so nothing can ever overflow
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD_LEFT, pane.top - 1, g.plotW, pane.height + 2);
      ctx.clip();

      for (const pl of pane.plots) {
        ctx.strokeStyle = pl.color;
        ctx.lineWidth = pl.linewidth;
        if (pl.style === 'histogram') {
          const zeroY = oyAt(Math.max(oMin, Math.min(oMax, 0)));
          const barW =
            pl.linewidth >= 3
              ? Math.max(1.5, Math.min(g.stepX - 0.5, g.stepX * 0.88))
              : Math.max(1.2, g.stepX * 0.72);
          if (g.stepX < 0.6) {
            let curPx = -Infinity;
            let bestV = 0;
            let bestCol = '';
            const flushHist = () => {
              if (curPx === -Infinity) return;
              const y = oyAt(bestV);
              ctx.fillStyle = bestCol;
              ctx.fillRect(curPx, Math.min(y, zeroY), 1, Math.max(1, Math.abs(y - zeroY)));
            };
            for (let i = g.iStart; i <= g.iEnd; i++) {
              const v = pl.values[i];
              if (v === null || v === undefined || !Number.isFinite(v)) continue;
              const px = Math.floor(g.xAt(i));
              const c = pl.barColors?.[i] ?? (v >= 0 ? 'rgba(15,169,129,0.72)' : 'rgba(229,57,69,0.72)');
              if (px !== curPx) {
                flushHist();
                curPx = px;
                bestV = v;
                bestCol = c;
              } else if (Math.abs(v) > Math.abs(bestV)) {
                bestV = v;
                bestCol = c;
              }
            }
            flushHist();
          } else {
            for (let i = g.iStart; i <= g.iEnd; i++) {
              const v = pl.values[i];
              if (v === null || v === undefined || !Number.isFinite(v)) continue;
              const y = oyAt(v);
              ctx.fillStyle =
                pl.barColors?.[i] ?? (v >= 0 ? 'rgba(15,169,129,0.72)' : 'rgba(229,57,69,0.72)');
              ctx.fillRect(g.xAt(i) - barW / 2, Math.min(y, zeroY), barW, Math.max(1, Math.abs(y - zeroY)));
            }
          }
        } else if (pl.barColors && pl.barColors.length > 0) {
          let segColor = '';
          let started = false;
          const strokeSeg = () => {
            if (!started) return;
            ctx.strokeStyle = segColor;
            ctx.stroke();
            started = false;
          };
          for (let i = g.iStart; i <= g.iEnd; i++) {
            const v = pl.values[i];
            if (v === null || v === undefined || !Number.isFinite(v)) {
              strokeSeg();
              continue;
            }
            const x = g.xAt(i);
            const y = oyAt(v);
            const c = pl.barColors[i] ?? pl.color;
            if (!started) {
              ctx.beginPath();
              ctx.moveTo(x, y);
              segColor = c;
              started = true;
            } else if (c !== segColor) {
              ctx.lineTo(x, y);
              ctx.strokeStyle = segColor;
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(x, y);
              segColor = c;
            } else {
              ctx.lineTo(x, y);
            }
          }
          strokeSeg();
        } else {
          ctx.beginPath();
          let started = false;
          for (let i = g.iStart; i <= g.iEnd; i++) {
            const v = pl.values[i];
            if (v === null || v === undefined || !Number.isFinite(v)) {
              started = false;
              continue;
            }
            const x = g.xAt(i);
            const y = oyAt(v);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        }
      }
      ctx.restore();

      // Quiet inline legend readout at top-left of each sub-pane (unboxed, clean)
      if (pane.height >= 40) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(PAD_LEFT, pane.top - 4, Math.max(0, g.plotW - 8), 16);
        ctx.clip();
        let lx = PAD_LEFT + 6;
        const ly = pane.top + 5;
        ctx.font = '500 10px "Inter", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = textMuted;
        ctx.fillText(pane.title, lx, ly);
        lx += ctx.measureText(pane.title).width + 8;

        ctx.font = '10px "JetBrains Mono", monospace';
        for (const pl of pane.plots) {
          const val = pl.values[hoverBarIdx];
          if (val === null || val === undefined || !Number.isFinite(val)) continue;
          const swatchColor =
            pl.style === 'histogram'
              ? (pl.barColors?.[hoverBarIdx] ?? (val >= 0 ? '#0fa981' : '#e53945'))
              : pl.color;
          const txt = formatOscValue(val);
          ctx.fillStyle = swatchColor;
          ctx.fillText(txt, lx, ly);
          lx += ctx.measureText(txt).width + 8;
        }
        ctx.restore();
      }
    }

    // 12. X-Axis date labels (intraday-aware + future whitespace timestamps!)
    ctx.fillStyle = textMuted;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = firstGridBar; i <= Math.ceil(g.end); i += xStep) {
      const x = g.xAt(i);
      if (x < PAD_LEFT + 38 || x > rightEdge - 34) continue;
      if (i < 0) continue;
      ctx.fillText(formatBarDateAt(i), x, g.h - PAD_BOTTOM / 2);
    }

    // 13. Crosshair + Locked Vertical Cursor Line + OHLC Magnet Ring + Axis Badges
    const hover = hoverRef.current;
    const lockedCursor = lockedCursorRef.current;
    let lockedBarResolved: number | null = null;
    if (lockVerticalCursorRef.current && lockedCursor && cs.showCrosshair && bArr.length > 0) {
      if (typeof lockedCursor.time === 'number') {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < bArr.length; i++) {
          const dist = Math.abs(bArr[i].time - lockedCursor.time);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        lockedBarResolved = bestIdx;
      } else {
        lockedBarResolved = lockedCursor.barFloat;
      }
      const lx = Math.round(g.xAt(lockedBarResolved)) + 0.5;
      if (lx >= PAD_LEFT && lx <= rightEdge) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = dark ? 'rgba(228, 228, 231, 0.55)' : 'rgba(17, 17, 19, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(lx, PAD_TOP);
        ctx.lineTo(lx, g.h - PAD_BOTTOM);
        ctx.stroke();
        ctx.restore();

        const lockDateTxt = formatBarDateAt(lockedBarResolved);
        ctx.font = '11px "JetBrains Mono", monospace';
        const ldw = Math.max(82, ctx.measureText(lockDateTxt).width + 14);
        const lbx = Math.max(2, Math.min(rightEdge - ldw, lx - ldw / 2));
        ctx.fillStyle = badgeBg;
        ctx.fillRect(lbx, g.h - PAD_BOTTOM + 1, ldw, PAD_BOTTOM - 2);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lockDateTxt, lbx + ldw / 2, g.h - PAD_BOTTOM / 2);
      }
    }

    if (hover && dragRef.current.kind !== 'pan' && dragRef.current.kind !== 'yaxis' && dragRef.current.kind !== 'osc-resize') {
      const cx = Math.round(g.xAt(hover.barFloat)) + 0.5;
      const inPlot = hover.x >= PAD_LEFT && hover.x <= rightEdge && hover.y >= PAD_TOP && hover.y <= g.h - PAD_BOTTOM;
      if (inPlot && cs.showCrosshair) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = crosshairColor;
        ctx.lineWidth = 1;
        if (lockedBarResolved === null) {
          ctx.beginPath();
          ctx.moveTo(cx, PAD_TOP);
          ctx.lineTo(cx, g.h - PAD_BOTTOM);
          ctx.stroke();
        }

        const cy = Math.round(g.yAt(hover.price)) + 0.5;
        if (cy >= PAD_TOP && cy <= priceBottom) {
          ctx.beginPath();
          ctx.moveTo(PAD_LEFT, cy);
          ctx.lineTo(rightEdge, cy);
          ctx.stroke();
          ctx.restore();

          // Y-axis crosshair badge
          ctx.fillStyle = badgeBg;
          ctx.fillRect(rightEdge + 1, cy - 9, PAD_RIGHT - 2, 18);
          ctx.fillStyle = '#ffffff';
          ctx.font = '11px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(formatPrice(hover.price), rightEdge + 7, cy);
        } else {
          ctx.restore();
        }

        // X-axis date badge (only draw hover date badge if vertical cursor is not locked elsewhere)
        if (lockedBarResolved === null) {
          const dateTxt = formatBarDateAt(hover.barFloat);
          ctx.font = '11px "JetBrains Mono", monospace';
          const dw = Math.max(82, ctx.measureText(dateTxt).width + 14);
          const bx = Math.max(2, Math.min(rightEdge - dw, cx - dw / 2));
          ctx.fillStyle = badgeBg;
          ctx.fillRect(bx, g.h - PAD_BOTTOM + 1, dw, PAD_BOTTOM - 2);
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(dateTxt, bx + dw / 2, g.h - PAD_BOTTOM / 2);
        }

        // Magnet snap ring indicator
        if (hover.snapped && cy >= PAD_TOP && cy <= priceBottom) {
          ctx.fillStyle = 'rgba(41,98,255,0.22)';
          ctx.strokeStyle = '#2962ff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Synced remote crosshair from sibling split-grid pane (zero React re-renders!)
    const remoteTs = syncedCrosshairTsRef.current;
    if (!hover && remoteTs !== null && dataRef.current.syncCrosshair && cs.showCrosshair && bArr.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < bArr.length; i++) {
        const dist = Math.abs(bArr[i].time - remoteTs);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      const rx = Math.round(g.xAt(bestIdx)) + 0.5;
      if (rx >= PAD_LEFT && rx <= rightEdge) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(15, 169, 129, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rx, PAD_TOP);
        ctx.lineTo(rx, g.h - PAD_BOTTOM);
        ctx.stroke();
        ctx.restore();

        const dateTxt = formatBarDateAt(bestIdx);
        ctx.font = '10px "JetBrains Mono", monospace';
        const dw = Math.max(76, ctx.measureText(dateTxt).width + 12);
        const bx = Math.max(2, Math.min(rightEdge - dw, rx - dw / 2));
        ctx.fillStyle = '#0fa981';
        ctx.fillRect(bx, g.h - PAD_BOTTOM + 2, dw, PAD_BOTTOM - 4);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dateTxt, bx + dw / 2, g.h - PAD_BOTTOM / 2);
      }
    }
  }, [getCoords, formatBarDateAt]);

  const scheduleRender = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      renderCanvas();
    });
  }, [renderCanvas]);
  const scheduleRenderRef = useRef(scheduleRender);
  scheduleRenderRef.current = scheduleRender;

  // Kinetic inertia loop
  const startInertia = useCallback((initialVx: number) => {
    if (inertiaRafRef.current !== null) {
      window.cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
    if (Math.abs(initialVx) < 0.08) return;
    cameraRef.current.vx = initialVx;

    const step = () => {
      const cam = cameraRef.current;
      cam.vx *= 0.91;
      if (Math.abs(cam.vx) < 0.03) {
        cam.vx = 0;
        inertiaRafRef.current = null;
        return;
      }
      const next = clampCamera(cam.start + cam.vx, cam.end + cam.vx);
      cam.start = next.start;
      cam.end = next.end;
      renderCanvas();
      inertiaRafRef.current = window.requestAnimationFrame(step);
    };
    inertiaRafRef.current = window.requestAnimationFrame(step);
  }, [clampCamera, renderCanvas]);

  const stopInertia = useCallback(() => {
    if (inertiaRafRef.current !== null) {
      window.cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
    cameraRef.current.vx = 0;
  }, []);

  // Re-render whenever React data props update
  useEffect(() => {
    scheduleRender();
  }, [bars, plots, hlines, plotShapes, bgColors, fills, polylines, lines, boxes, labels, lineFills, barColors, trades, isDark, chartType, drawings, selectedId, hideDrawings, activeTool, focusedTradeId, positionOverlay, pendingOrders, activeSettings, alerts, replayTrade, scheduleRender]);

  // Symbol/timeframe/replay camera reset (preserve zoom & position during live ticks and replay steps!)
  const prevKeyRef = useRef(`${symbol}:${timeframe}`);
  const prevLenRef = useRef(bars.length);
  const prevReplayRef = useRef(isReplayActive);
  useEffect(() => {
    if (bars.length === 0) return;
    const nextKey = `${symbol}:${timeframe}`;
    const lenJump = Math.abs(bars.length - prevLenRef.current);
    const keyChanged = prevKeyRef.current !== nextKey;
    const replayToggled = prevReplayRef.current !== isReplayActive;
    const cam = cameraRef.current;
    const outOfView = isReplayActive && (cam.end < 0 || cam.start >= bars.length - 1);

    if (keyChanged || replayToggled || outOfView || (!isReplayActive && lenJump > 3)) {
      prevKeyRef.current = nextKey;
      prevReplayRef.current = isReplayActive;
      stopInertia();
      const visible = Math.min(bars.length, 130);
      cameraRef.current.end = bars.length - 1 + DEFAULT_RIGHT_OFFSET;
      cameraRef.current.start = Math.max(-4, cameraRef.current.end - visible - DEFAULT_RIGHT_OFFSET);
      cameraRef.current.manualMin = null;
      cameraRef.current.manualMax = null;
      setAutoScale(true);
      setSelectedId(null);
      setLegendIdx(bars.length - 1);
      scheduleRender();
    } else if (bars.length !== prevLenRef.current) {
      const delta = bars.length - prevLenRef.current;
      if (isReplayActive || cam.end >= prevLenRef.current - 3) {
        cam.start += delta;
        cam.end += delta;
      }
      setLegendIdx(bars.length - 1);
      scheduleRender();
    }
    prevReplayRef.current = isReplayActive;
    prevLenRef.current = bars.length;
  }, [bars.length, symbol, timeframe, isReplayActive, scheduleRender, stopInertia]);

  // 1-second candle countdown timer directly on canvas (zero React re-render!)
  useEffect(() => {
    if (!isLiveTicking || isReplayActive || bars.length === 0) {
      countdownRef.current = '';
      scheduleRender();
      return;
    }
    const tick = () => {
      const last = dataRef.current.bars[dataRef.current.bars.length - 1];
      if (!last) return;
      const rem = last.time + timeframeToSeconds(dataRef.current.timeframe) - Date.now() / 1000;
      countdownRef.current = rem > 0 ? formatCountdown(rem) : '00:00';
      scheduleRender();
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [isLiveTicking, isReplayActive, timeframe, bars.length, scheduleRender]);

  // Tick color flash (zero React re-render!)
  useEffect(() => {
    if (!liveTick || liveTick.direction === 'flat') return;
    flashRef.current = { dir: liveTick.direction, until: Date.now() + 550 };
    scheduleRender();
    const t = window.setTimeout(scheduleRender, 580);
    return () => window.clearTimeout(t);
  }, [liveTick?.seq, liveTick?.direction, scheduleRender]);

  useEffect(() => {
    scheduleRender();
  }, [timezone, scheduleRender]);

  // Clear draft only when the active drawing tool actually changes (never on unrelated re-renders!)
  useEffect(() => {
    draftRef.current = null;
    pathPointsRef.current = [];
    if (activeTool !== 'measure' && activeTool !== 'crosshair') measureRef.current = null;
    if (activeTool !== 'crosshair') setSelectedId(null);
    scheduleRenderRef.current();
  }, [activeTool]);

  // Focus clicked trade from trade table
  useEffect(() => {
    if (!focusedTradeId || bars.length === 0) return;
    const trade = trades.find((t) => t.id === focusedTradeId);
    if (!trade) return;
    stopInertia();
    const pad = Math.max(18, Math.round((trade.exitBar - trade.entryBar) * 0.6));
    const start = Math.max(0, trade.entryBar - pad);
    const end = Math.min(bars.length - 1 + DEFAULT_RIGHT_OFFSET, trade.exitBar + pad + 4);
    cameraRef.current.start = start;
    cameraRef.current.end = Math.max(end, start + 26);
    cameraRef.current.manualMin = null;
    cameraRef.current.manualMax = null;
    setAutoScale(true);
    setLegendIdx(trade.entryBar);
    scheduleRender();
  }, [focusedTradeId, trades, bars.length, scheduleRender, stopInertia]);

  // Focus clicked drawing from Object Tree panel
  useEffect(() => {
    if (!focusedDrawingId || bars.length === 0) return;
    const d = projectedDrawings.find((item) => item.id === focusedDrawingId);
    if (!d) return;
    setSelectedId(d.id);
    stopInertia();
    if (d.type !== 'hline' && d.type !== 'hray' && d.type !== 'crossline') {
      const bMin = Math.min(d.bar1, d.bar2, d.bar3 ?? d.bar1);
      const bMax = Math.max(d.bar1, d.bar2, d.bar3 ?? d.bar1);
      const span = Math.max(20, bMax - bMin);
      const pad = Math.round(span * 0.6);
      const start = Math.max(-5, Math.floor(bMin - pad));
      const end = Math.min(bars.length - 1 + DEFAULT_RIGHT_OFFSET + 8, Math.ceil(bMax + pad));
      cameraRef.current.start = start;
      cameraRef.current.end = Math.max(end, start + 30);
    }
    cameraRef.current.manualMin = null;
    cameraRef.current.manualMax = null;
    setAutoScale(true);
    scheduleRender();
    onClearFocusedDrawing?.();
  }, [focusedDrawingId, projectedDrawings, bars.length, scheduleRender, stopInertia, onClearFocusedDrawing]);

  // Subscribe to sibling split-grid pane crosshair broadcasts
  useEffect(() => {
    return crosshairBus.subscribe((event) => {
      if (event.sourceId === paneId) return;
      if (!dataRef.current.syncCrosshair) return;
      syncedCrosshairTsRef.current = event.timestamp;
      scheduleRender();
    });
  }, [paneId, scheduleRender]);

  // Commit helper (defined early so keyboard Enter can finalize path polyline)
  const commitDrawingRef = useRef<(d: ChartDrawing) => void>(() => {});

  // Delete / Escape / Enter keyboard shortcuts for drawings
  const pasteCopiedDrawing = useCallback(
    (targetBarFloat?: number, targetPrice?: number) => {
      if (!sharedCopiedDrawing) return;
      const src = sharedCopiedDrawing;
      const fallbackBar =
        hoverRef.current?.barFloat ??
        Math.max(0, dataRef.current.bars.length - 10);
      const fallbackPrice =
        hoverRef.current?.price ??
        (dataRef.current.bars[dataRef.current.bars.length - 1]?.close ?? src.price1);
      const destBar = targetBarFloat ?? fallbackBar;
      const destPrice = targetPrice ?? fallbackPrice;
      const dBar = destBar - src.bar1;
      const dPrice = destPrice - src.price1;
      const roundBarTool =
        src.type === 'vline' || src.type === 'crossline' || src.type === 'avwap' || src.type === 'avp';
      const nextBar1 = roundBarTool ? Math.round(src.bar1 + dBar) : src.bar1 + dBar;
      const nextBar2 = roundBarTool ? Math.round(src.bar2 + dBar) : src.bar2 + dBar;
      const cloned: ChartDrawing = {
        ...src,
        id: `d-${Date.now()}`,
        locked: false,
        time1: undefined,
        time2: undefined,
        time3: undefined,
        pointsTime: undefined,
        bar1: nextBar1,
        price1: src.price1 + dPrice,
        bar2: nextBar2,
        price2: src.price2 + dPrice,
        ...(typeof src.bar3 === 'number' ? { bar3: src.bar3 + dBar } : {}),
        ...(typeof src.price3 === 'number'
          ? { price3: src.type === 'channel' ? src.price3 : src.price3 + dPrice }
          : {}),
        ...(src.points
          ? {
              points: src.points.map((pt) => ({
                bar: pt.bar + dBar,
                price: pt.price + dPrice,
              })),
            }
          : {}),
      };
      commitDrawingRef.current(cloned);
      scheduleRender();
    },
    [scheduleRender]
  );

  // Close context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
        setShowTemplateSubmenu(false);
        setShowSaveTemplateInput(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [contextMenu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (textModal) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        if (e.key === 'Escape' && contextMenu) setContextMenu(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        const d = dataRef.current.drawings.find((x) => x.id === selectedId);
        if (d && !d.locked) {
          e.preventDefault();
          dataRef.current.onDeleteDrawing?.(selectedId);
          setSelectedId(null);
        }
      } else if (e.key === 'Enter' && dataRef.current.activeTool === 'path' && pathPointsRef.current.length >= 2) {
        e.preventDefault();
        const pts = [...pathPointsRef.current];
        pathPointsRef.current = [];
        commitDrawingRef.current({
          id: `d-${Date.now()}`,
          type: 'path',
          bar1: pts[0].bar,
          price1: pts[0].price,
          bar2: pts[pts.length - 1].bar,
          price2: pts[pts.length - 1].price,
          points: pts,
          color: '#2962ff',
          lineWidth: 2,
        });
        scheduleRender();
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setShowTemplateSubmenu(false);
        setShowSaveTemplateInput(false);
        draftRef.current = null;
        pathPointsRef.current = [];
        measureRef.current = null;
        setSelectedId(null);
        scheduleRender();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedId) {
        const d = dataRef.current.drawings.find((x) => x.id === selectedId);
        if (d) {
          sharedCopiedDrawing = { ...d };
          setCanPasteDrawing(true);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && sharedCopiedDrawing && hoverRef.current) {
        e.preventDefault();
        pasteCopiedDrawing(hoverRef.current.barFloat, hoverRef.current.price);
      } else if (hoverRef.current && e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        const hPrice = hoverRef.current.price;
        const lastPx = dataRef.current.bars[dataRef.current.bars.length - 1]?.close ?? hPrice;
        if (k === 'r' && !e.shiftKey) {
          e.preventDefault();
          stopInertia();
          cameraRef.current.start = Math.max(0, dataRef.current.bars.length - Math.min(dataRef.current.bars.length, 150));
          cameraRef.current.end = dataRef.current.bars.length - 1 + DEFAULT_RIGHT_OFFSET;
          cameraRef.current.manualMin = null;
          cameraRef.current.manualMax = null;
          setAutoScale(true);
          onClearFocus?.();
          scheduleRender();
        } else if (k === 'a' && !e.shiftKey) {
          e.preventDefault();
          onAddAlertAtPrice?.(hPrice);
        } else if (k === 's' && e.shiftKey) {
          e.preventDefault();
          onPlaceOrderAtPrice?.('short', hPrice, hPrice >= lastPx ? 'limit' : 'stop');
        } else if (k === 'b' && e.shiftKey) {
          e.preventDefault();
          onPlaceOrderAtPrice?.('long', hPrice, hPrice <= lastPx ? 'limit' : 'stop');
        }
      } else if (hoverRef.current && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        const hPrice = hoverRef.current.price;
        const lastPx = dataRef.current.bars[dataRef.current.bars.length - 1]?.close ?? hPrice;
        onOpenOrderTicketAtPrice?.(hPrice, hPrice < lastPx ? 'long' : 'short');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, textModal, contextMenu, scheduleRender, pasteCopiedDrawing, stopInertia, onClearFocus, onAddAlertAtPrice, onPlaceOrderAtPrice, onOpenOrderTicketAtPrice]);

  // ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 40 && rect.height > 40) {
        sizeRef.current = { width: Math.floor(rect.width), height: Math.floor(rect.height) };
        scheduleRender();
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [scheduleRender]);

  // Native NON-PASSIVE wheel listener for silky 120fps exponential zoom + trackpad horizontal pan!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setContextMenu(null);
      stopInertia();
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const g = getCoords();
      const cam = cameraRef.current;

      // Wheel over right price scale OR Shift+Wheel -> zoom vertical price scale smoothly
      if (x > g.w - PAD_RIGHT || e.shiftKey) {
        const center = (g.minP + g.maxP) / 2;
        const half = ((g.maxP - g.minP) / 2) * Math.exp(e.deltaY * 0.0018);
        cam.manualMin = center - Math.max(center * 0.0002, half);
        cam.manualMax = center + Math.max(center * 0.0002, half);
        setAutoScale(false);
        scheduleRender();
        return;
      }

      // Horizontal trackpad swipe -> silky continuous pan!
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.6 && Math.abs(e.deltaX) > 0.5) {
        const shiftBars = (e.deltaX / Math.max(1, g.plotW)) * g.count;
        const next = clampCamera(cam.start + shiftBars, cam.end + shiftBars);
        cam.start = next.start;
        cam.end = next.end;
        scheduleRender();
        return;
      }

      // Vertical scroll / pinch -> smooth exponential cursor-anchored zoom!
      const zoomFactor = Math.exp(e.deltaY * 0.0017);
      const nextSpan = Math.max(12, Math.min(dataRef.current.bars.length + FUTURE_WHITESPACE_MAX, g.count * zoomFactor));
      const anchorBar = g.barFromX(Math.max(PAD_LEFT, Math.min(g.w - PAD_RIGHT, x)));
      const ratio = (anchorBar - cam.start) / Math.max(1, g.count);
      const next = clampCamera(anchorBar - nextSpan * ratio, anchorBar + nextSpan * (1 - ratio));
      cam.start = next.start;
      cam.end = next.end;
      scheduleRender();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [clampCamera, getCoords, scheduleRender, stopInertia]);

  // Snap helper (OHLC magnet snap when Magnet Mode ON or Ctrl/Cmd held!)
  const resolvePoint = useCallback((x: number, y: number, forceMagnet: boolean) => {
    const g = getCoords();
    const rawBar = g.barFromX(x);
    const barIdx = Math.max(0, Math.min(dataRef.current.bars.length - 1, Math.round(rawBar)));
    let price = g.priceFromY(y);
    let barFloat = rawBar;
    let snapped = false;

    if ((dataRef.current.magnetMode || forceMagnet) && dataRef.current.bars.length > 0 && rawBar >= -0.5 && rawBar <= dataRef.current.bars.length - 0.5) {
      const b = dataRef.current.bars[barIdx];
      const candidates = [b.open, b.high, b.low, b.close];
      let best = candidates[0];
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = Math.abs(g.yAt(c) - y);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (bestDist <= 38) {
        price = best;
        barFloat = barIdx;
        snapped = true;
      }
    }
    return { barFloat, barIdx, price, snapped };
  }, [getCoords]);

  const emitUpdateDrawing = useCallback((d: ChartDrawing) => {
    const stamped = stampDrawing(d, dataRef.current.bars, dataRef.current.timeframe, dataRef.current.paneId);
    dataRef.current.onUpdateDrawing?.(stamped);
  }, []);

  const commitDrawing = useCallback((d: ChartDrawing) => {
    const withDefault = applyDrawingDefault(d);
    const stamped = stampDrawing(withDefault, dataRef.current.bars, dataRef.current.timeframe, dataRef.current.paneId);
    dataRef.current.onAddDrawing?.(stamped);
    setSelectedId(stamped.id);
    if (!dataRef.current.stayInDrawingMode) {
      dataRef.current.onFinishTool?.();
    }
  }, []);
  commitDrawingRef.current = commitDrawing;

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dataRef.current.onFocus?.();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const g = getCoords();
    const clampedX = Math.max(PAD_LEFT, Math.min(g.w - PAD_RIGHT, x));
    const clampedY = Math.max(PAD_TOP, Math.min(PAD_TOP + g.priceH, y));
    const pt = resolvePoint(clampedX, clampedY, false);
    const clampedIdx = Math.max(0, Math.min(dataRef.current.bars.length - 1, Math.round(pt.barFloat)));
    const barTime = dataRef.current.bars[clampedIdx]?.time;
    setShowTemplateSubmenu(false);
    setShowSaveTemplateInput(false);
    setTemplateNameDraft('');
    setCanPasteDrawing(Boolean(sharedCopiedDrawing));
    setContextMenu({
      x,
      y,
      price: pt.price,
      barFloat: pt.barFloat,
      barIdx: pt.barIdx,
      barTime,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dataRef.current.onFocus?.();
    if (e.button === 0 && contextMenu) {
      setContextMenu(null);
      setShowTemplateSubmenu(false);
      setShowSaveTemplateInput(false);
    }
    if (e.button !== 0 && e.button !== 1) return;
    stopInertia();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch pinch initialization
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragRef.current = { kind: 'none' };
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const g = getCoords();
    const rightEdge = g.w - PAD_RIGHT;
    const tool = dataRef.current.activeTool;
    const pt = resolvePoint(x, y, e.ctrlKey || e.metaKey);

    // 0. Oscillator / Volume sub-pane vertical resize dividers
    const hitDividerIdx = findHoveredOscDivider(g.oscPanes, y);
    if (hitDividerIdx !== null) {
      const targetPane = g.oscPanes[hitDividerIdx];
      const prevPane = hitDividerIdx > 0 ? g.oscPanes[hitDividerIdx - 1] : null;
      dragRef.current = {
        kind: 'osc-resize',
        paneIdx: hitDividerIdx,
        paneId: targetPane.id,
        prevPaneId: prevPane ? prevPane.id : null,
        startY: y,
        origHeight: targetPane.height,
        origPrevHeight: prevPane ? prevPane.height : null,
      };
      oscHoverIdxRef.current = hitDividerIdx;
      setCursorCss('ns-resize');
      scheduleRender();
      return;
    }

    // 1. Price Axis drag -> smooth vertical scale!
    if (x > rightEdge && y >= PAD_TOP && y <= PAD_TOP + g.priceH) {
      dragRef.current = { kind: 'yaxis', startY: y, origMin: g.minP, origMax: g.maxP };
      setCursorCss('ns-resize');
      return;
    }

    // 2. Time Axis drag -> smooth horizontal time zoom!
    if (y > g.h - PAD_BOTTOM && x <= rightEdge) {
      dragRef.current = {
        kind: 'xaxis',
        startX: x,
        origStart: cameraRef.current.start,
        origEnd: cameraRef.current.end,
        anchorBar: cameraRef.current.end,
      };
      setCursorCss('ew-resize');
      return;
    }

    // 3. Crosshair / Select / Pan mode
    if (tool === 'crosshair') {
      // 3.0 TradingView quick Measure Ruler: Shift+Click starts a ruler, click dismisses/locks it
      if (measureRef.current && !measureRef.current.locked) {
        measureRef.current = { ...measureRef.current, bar2: pt.barFloat, price2: pt.price, locked: true };
        scheduleRender();
        return;
      }
      if (e.shiftKey && x >= PAD_LEFT && x <= rightEdge && y >= PAD_TOP && y <= PAD_TOP + g.priceH) {
        measureRef.current = { bar1: pt.barFloat, price1: pt.price, bar2: pt.barFloat, price2: pt.price, locked: false };
        scheduleRender();
        return;
      }
      if (measureRef.current && measureRef.current.locked) {
        measureRef.current = null;
        scheduleRender();
      }

      // 3a. Interactive Position SL/TP/Entry & Pending Limit Order hit-testing (highest priority on main price pane)
      const posObj = dataRef.current.positionOverlay;
      const hasInteractiveOrders =
        Boolean(posObj) || Boolean(dataRef.current.pendingOrders && dataRef.current.pendingOrders.length > 0);
      if (hasInteractiveOrders && x >= PAD_LEFT && x <= rightEdge && y >= PAD_TOP && y <= PAD_TOP + g.priceH) {
        const hitTarget = posHitTargetsRef.current.find(
          (t) => x >= t.x1 && x <= t.x2 && y >= t.y1 && y <= t.y2
        );
        if (hitTarget) {
          if (hitTarget.kind === 'limit-cancel' && typeof hitTarget.orderId === 'number') {
            dataRef.current.onCancelPendingOrder?.(hitTarget.orderId);
            scheduleRender();
            return;
          }
          if (hitTarget.kind === 'limit-order' && typeof hitTarget.orderId === 'number') {
            const ord = dataRef.current.pendingOrders?.find((o) => o.id === hitTarget.orderId);
            const rawPx = ord ? ord.limitPrice : g.priceFromY(y);
            posDragPreviewRef.current = { kind: 'limit', orderId: hitTarget.orderId, price: rawPx };
            dragRef.current = { kind: 'pending-limit', orderId: hitTarget.orderId, currentPrice: rawPx };
            setCursorCss('ns-resize');
            scheduleRender();
            return;
          }
          if (posObj) {
            if (hitTarget.kind === 'sl-remove') {
              dataRef.current.onUpdatePositionSlTp?.(posObj.id, undefined, posObj.takeProfit);
              scheduleRender();
              return;
            }
            if (hitTarget.kind === 'tp-remove') {
              dataRef.current.onUpdatePositionSlTp?.(posObj.id, posObj.stopLoss, undefined);
              scheduleRender();
              return;
            }
            if (hitTarget.kind === 'entry-close') {
              dataRef.current.onClosePosition?.(posObj.id);
              scheduleRender();
              return;
            }
            if (hitTarget.kind === 'sl' || hitTarget.kind === 'spawn-sl') {
              const rawPx = hitTarget.kind === 'spawn-sl' ? g.priceFromY(y) : (posObj.stopLoss ?? g.priceFromY(y));
              posDragPreviewRef.current = { kind: 'sl', price: rawPx };
              dragRef.current = { kind: 'position-sl', posId: posObj.id, currentPrice: rawPx };
              setCursorCss('ns-resize');
              scheduleRender();
              return;
            }
            if (hitTarget.kind === 'tp' || hitTarget.kind === 'spawn-tp') {
              const rawPx = hitTarget.kind === 'spawn-tp' ? g.priceFromY(y) : (posObj.takeProfit ?? g.priceFromY(y));
              posDragPreviewRef.current = { kind: 'tp', price: rawPx };
              dragRef.current = { kind: 'position-tp', posId: posObj.id, currentPrice: rawPx };
              setCursorCss('ns-resize');
              scheduleRender();
              return;
            }
          }
        }
      }

      if (!dataRef.current.hideDrawings) {
        const hit = hitTestDrawings(
          dataRef.current.drawings.filter((item) => item.visible !== false),
          x,
          y,
          selectedId,
          g.xAt,
          g.yAt,
          PAD_LEFT,
          rightEdge,
          PAD_TOP,
          PAD_TOP + g.priceH,
          dataRef.current.bars
        );
        if (hit) {
          const found = dataRef.current.drawings.find((d) => d.id === hit.id);
          if (found) {
            setSelectedId(found.id);
            if (!found.locked) {
              if (hit.part === 'body') {
                dragRef.current = {
                  kind: 'drawing-move',
                  id: found.id,
                  startBar: pt.barFloat,
                  startPrice: pt.price,
                  orig: { ...found, points: found.points ? [...found.points] : undefined },
                };
                setCursorCss('grabbing');
              } else {
                dragRef.current = {
                  kind: 'drawing-handle',
                  id: found.id,
                  part: hit.part,
                  orig: { ...found },
                };
                setCursorCss('nwse-resize');
              }
            }
            scheduleRender();
            return;
          }
        }
      }

      // Start butter-smooth 2D Pan!
      setSelectedId(null);
      dragRef.current = {
        kind: 'pan',
        startX: x,
        startY: y,
        origStart: cameraRef.current.start,
        origEnd: cameraRef.current.end,
        origMin: g.minP,
        origMax: g.maxP,
        lastX: x,
        lastT: performance.now(),
        vx: 0,
      };
      setCursorCss('grabbing');
      return;
    }

    // 3b. Click-and-drag 2-point tools (also gracefully supports click-move-click)
    if (TWO_POINT_DRAG_TOOLS.has(tool) && !draftRef.current) {
      dragRef.current = {
        kind: 'drawing-drag',
        type: tool as Exclude<DrawingTool, 'crosshair' | 'measure'>,
        startX: x,
        startY: y,
        moved: false,
        bar1: pt.barFloat,
        price1: pt.price,
        bar2: pt.barFloat,
        price2: pt.price,
      };
      scheduleRender();
      return;
    }

    // 4. Instant 1-click Tools: hline, hray, vline, crossline, pricelabel, text
    if (tool === 'hline' || tool === 'hray') {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: tool,
        bar1: pt.barFloat,
        price1: pt.price,
        bar2: pt.barFloat,
        price2: pt.price,
        color: '#2962ff',
        lineWidth: 2,
        lineStyle: 'solid',
      });
      return;
    }
    if (tool === 'vline') {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'vline',
        bar1: Math.round(pt.barFloat),
        price1: pt.price,
        bar2: Math.round(pt.barFloat),
        price2: pt.price,
        color: '#2962ff',
        lineWidth: 1.5,
        lineStyle: 'dashed',
      });
      return;
    }
    if (tool === 'crossline') {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'crossline',
        bar1: Math.round(pt.barFloat),
        price1: pt.price,
        bar2: Math.round(pt.barFloat),
        price2: pt.price,
        color: '#2962ff',
        lineWidth: 1.5,
        lineStyle: 'dashed',
      });
      return;
    }
    if (tool === 'pricelabel') {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'pricelabel',
        bar1: pt.barFloat,
        price1: pt.price,
        bar2: pt.barFloat,
        price2: pt.price,
        text: formatPrice(pt.price),
        color: '#2962ff',
      });
      return;
    }
    if (tool === 'avwap') {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'avwap',
        bar1: Math.round(pt.barFloat),
        price1: pt.price,
        bar2: Math.round(pt.barFloat),
        price2: pt.price,
        color: '#2962ff',
        lineWidth: 2,
        lineStyle: 'solid',
        showStats: true,
        showVwapBands: false,
      });
      return;
    }
    if (tool === 'avp') {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'avp',
        bar1: Math.round(pt.barFloat),
        price1: pt.price,
        bar2: Math.max(0, dataRef.current.bars.length - 1),
        price2: pt.price,
        color: '#2962ff',
        profileRows: 24,
        showValueArea: true,
        valueAreaPct: 70,
      });
      return;
    }
    if (tool === 'text') {
      setTextModal({ x: Math.min(g.w - 220, Math.max(12, x)), y: Math.min(g.h - 90, Math.max(40, y)), bar: pt.barFloat, price: pt.price, value: '' });
      return;
    }

    // 5. Freehand Brush / Highlighter Tools
    if (tool === 'brush' || tool === 'highlighter') {
      dragRef.current = { kind: 'brush', points: [{ bar: pt.barFloat, price: pt.price }] };
      scheduleRender();
      return;
    }

    // 6. Multi-point Polyline Path Tool (double-click or Enter finishes)
    if (tool === 'path') {
      const lastPt = pathPointsRef.current[pathPointsRef.current.length - 1];
      if (!lastPt || Math.hypot(g.xAt(pt.barFloat) - g.xAt(lastPt.bar), g.yAt(pt.price) - g.yAt(lastPt.price)) > 4) {
        pathPointsRef.current = [...pathPointsRef.current, { bar: pt.barFloat, price: pt.price }];
        scheduleRender();
      }
      return;
    }

    // 7. Measure Ruler Tool (TradingView workflow: click start -> move -> click lock -> click clear)
    if (tool === 'measure') {
      if (!measureRef.current) {
        measureRef.current = { bar1: pt.barFloat, price1: pt.price, bar2: pt.barFloat, price2: pt.price, locked: false };
      } else if (!measureRef.current.locked) {
        measureRef.current = { ...measureRef.current, bar2: pt.barFloat, price2: pt.price, locked: true };
      } else {
        measureRef.current = null;
        if (!dataRef.current.stayInDrawingMode) {
          dataRef.current.onFinishTool?.();
        }
      }
      scheduleRender();
      return;
    }

    // 8. Two-click and 3-click (channel, triangle, pitchfork, fibext, sector) tools
    const isThreeClick =
      tool === 'channel' ||
      tool === 'triangle' ||
      tool === 'pitchfork' ||
      tool === 'fibext' ||
      tool === 'sector';
    const draft = draftRef.current;
    if (!draft) {
      draftRef.current = { stage: 1, bar1: pt.barFloat, price1: pt.price, bar2: pt.barFloat, price2: pt.price };
      scheduleRender();
      return;
    }

    if (isThreeClick && draft.stage === 1) {
      draftRef.current = { ...draft, stage: 2, bar2: pt.barFloat, price2: pt.price };
      scheduleRender();
      return;
    }

    if (tool === 'channel' && draft.stage === 2) {
      const t = draft.bar2 === draft.bar1 ? 0 : (pt.barFloat - draft.bar1) / (draft.bar2 - draft.bar1);
      const baseAtCursor = draft.price1 + (draft.price2 - draft.price1) * t;
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'channel',
        bar1: draft.bar1,
        price1: draft.price1,
        bar2: draft.bar2,
        price2: draft.price2,
        price3: pt.price - baseAtCursor,
        color: '#2962ff',
        lineWidth: 2,
        fillOpacity: 0.14,
      });
      draftRef.current = null;
      scheduleRender();
      return;
    }

    if (
      (tool === 'triangle' || tool === 'pitchfork' || tool === 'fibext' || tool === 'sector') &&
      draft.stage === 2
    ) {
      commitDrawing({
        id: `d-${Date.now()}`,
        type: tool,
        bar1: draft.bar1,
        price1: draft.price1,
        bar2: draft.bar2,
        price2: draft.price2,
        bar3: pt.barFloat,
        price3: pt.price,
        color: tool === 'triangle' || tool === 'sector' ? '#ab47bc' : '#ff9800',
        lineWidth: 2,
        fillOpacity: 0.14,
      });
      draftRef.current = null;
      scheduleRender();
      return;
    }

    // Complete 2-click drawing
    commitDrawing(
      buildTwoPointDrawing(
        `d-${Date.now()}`,
        tool,
        draft.bar1,
        draft.price1,
        pt.barFloat,
        pt.price,
        dataRef.current.bars
      )
    );
    draftRef.current = null;
    scheduleRender();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch-to-zoom on touchscreens
    if (activePointersRef.current.size === 2 && pinchDistRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scale = pinchDistRef.current / Math.max(1, dist);
      pinchDistRef.current = dist;
      const g = getCoords();
      const center = (cameraRef.current.start + cameraRef.current.end) / 2;
      const nextSpan = Math.max(12, Math.min(dataRef.current.bars.length + FUTURE_WHITESPACE_MAX, g.count * scale));
      const next = clampCamera(center - nextSpan / 2, center + nextSpan / 2);
      cameraRef.current.start = next.start;
      cameraRef.current.end = next.end;
      scheduleRender();
      return;
    }

    const g = getCoords();
    const drag = dragRef.current;

    if (drag.kind === 'drawing-drag') {
      const pt = resolvePoint(x, y, e.ctrlKey || e.metaKey);
      drag.bar2 = pt.barFloat;
      drag.price2 = pt.price;
      if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) >= 4) {
        drag.moved = true;
      }
      hoverRef.current = { x, y, barFloat: pt.barFloat, barIdx: pt.barIdx, price: pt.price, snapped: pt.snapped };
      scheduleRender();
      return;
    }

    if (drag.kind === 'pan') {
      const dx = x - drag.startX;
      const dy = y - drag.startY;
      const origSpan = drag.origEnd - drag.origStart;
      const shiftBars = (-dx / Math.max(1, g.plotW)) * origSpan;
      const next = clampCamera(drag.origStart + shiftBars, drag.origEnd + shiftBars);
      cameraRef.current.start = next.start;
      cameraRef.current.end = next.end;

      // Track kinetic velocity
      const now = performance.now();
      const dt = Math.max(8, now - drag.lastT);
      const instantVx = ((-(x - drag.lastX) / Math.max(1, g.plotW)) * origSpan * 16.6) / dt;
      drag.vx = drag.vx * 0.5 + instantVx * 0.5;
      drag.lastX = x;
      drag.lastT = now;

      // Free 2D vertical pan when autoScale is unlocked (or Shift held!)
      if (!autoScale || e.shiftKey) {
        const pSpan = drag.origMax - drag.origMin;
        const shiftP = (dy / Math.max(1, g.priceH)) * pSpan;
        cameraRef.current.manualMin = drag.origMin + shiftP;
        cameraRef.current.manualMax = drag.origMax + shiftP;
        if (autoScale) setAutoScale(false);
      }

      scheduleRender();
      return;
    }

    if (drag.kind === 'osc-resize') {
      const delta = y - drag.startY;
      if (drag.prevPaneId && drag.origPrevHeight !== null) {
        // Split height between adjacent lower sub-panes so the main price chart stays steady
        const totalPair = drag.origPrevHeight + drag.origHeight;
        const minPair = Math.min(MIN_OSC_PANE_H, Math.floor(totalPair / 2));
        const nextPrev = Math.max(minPair, Math.min(totalPair - minPair, Math.round(drag.origPrevHeight + delta)));
        const nextCurr = totalPair - nextPrev;
        oscPaneHeightsRef.current[drag.prevPaneId] = nextPrev;
        oscPaneHeightsRef.current[drag.paneId] = nextCurr;
      } else {
        // Dragging divider 0 resizes the first sub-pane against the main price chart
        const otherSum = g.oscPanes.reduce((acc, p) => (p.id === drag.paneId ? acc : acc + p.height), 0);
        const totalGaps = g.oscPanes.length * OSC_GAP;
        const maxH = Math.max(MIN_OSC_PANE_H, g.h - PAD_TOP - PAD_BOTTOM - totalGaps - MIN_PRICE_H - otherSum);
        const nextH = Math.max(MIN_OSC_PANE_H, Math.min(maxH, Math.round(drag.origHeight - delta)));
        oscPaneHeightsRef.current[drag.paneId] = nextH;
      }
      oscHoverIdxRef.current = drag.paneIdx;
      setCursorCss('ns-resize');
      scheduleRender();
      return;
    }

    if (drag.kind === 'yaxis') {
      const dy = y - drag.startY;
      const center = (drag.origMin + drag.origMax) / 2;
      const half = ((drag.origMax - drag.origMin) / 2) * Math.exp(dy * 0.006);
      cameraRef.current.manualMin = center - Math.max(Math.abs(center) * 0.0002, half);
      cameraRef.current.manualMax = center + Math.max(Math.abs(center) * 0.0002, half);
      if (autoScale) setAutoScale(false);
      scheduleRender();
      return;
    }

    if (drag.kind === 'xaxis') {
      const dx = x - drag.startX;
      const origSpan = drag.origEnd - drag.origStart;
      const nextSpan = Math.max(12, Math.min(dataRef.current.bars.length + FUTURE_WHITESPACE_MAX, origSpan * Math.exp(-dx * 0.005)));
      const next = clampCamera(drag.anchorBar - nextSpan, drag.anchorBar);
      cameraRef.current.start = next.start;
      cameraRef.current.end = next.end;
      scheduleRender();
      return;
    }

    if (drag.kind === 'position-sl' || drag.kind === 'position-tp' || drag.kind === 'pending-limit') {
      const rawP = g.priceFromY(Math.max(PAD_TOP, Math.min(PAD_TOP + g.priceH, y)));
      if (Number.isFinite(rawP) && rawP > 0) {
        const decimals = Math.abs(rawP) >= 1000 ? 2 : Math.abs(rawP) >= 1 ? 3 : Math.abs(rawP) >= 0.01 ? 5 : 7;
        const rounded = Number(rawP.toFixed(decimals));
        drag.currentPrice = rounded;
        if (drag.kind === 'pending-limit') {
          posDragPreviewRef.current = { kind: 'limit', orderId: drag.orderId, price: rounded };
        } else {
          posDragPreviewRef.current = {
            kind: drag.kind === 'position-sl' ? 'sl' : 'tp',
            price: rounded,
          };
        }
        setCursorCss('ns-resize');
        scheduleRender();
      }
      return;
    }

    const pt = resolvePoint(x, y, e.ctrlKey || e.metaKey);

    if (drag.kind === 'brush') {
      const prev = drag.points[drag.points.length - 1];
      if (Math.hypot(g.xAt(pt.barFloat) - g.xAt(prev.bar), g.yAt(pt.price) - g.yAt(prev.price)) > 2.5) {
        drag.points.push({ bar: pt.barFloat, price: pt.price });
        scheduleRender();
      }
      return;
    }

    if (drag.kind === 'drawing-move') {
      const db = pt.barFloat - drag.startBar;
      const dp = pt.price - drag.startPrice;
      const o = drag.orig;
      const shift3Point =
        o.type === 'triangle' ||
        o.type === 'pitchfork' ||
        o.type === 'fibext' ||
        o.type === 'sector' ||
        o.type === 'barspattern';
      const updated: ChartDrawing = {
        ...o,
        bar1: o.bar1 + db,
        price1: o.price1 + dp,
        bar2: o.bar2 + db,
        price2: o.price2 + dp,
        bar3: shift3Point && typeof o.bar3 === 'number' ? o.bar3 + db : o.bar3,
        points: o.points ? o.points.map((p) => ({ bar: p.bar + db, price: p.price + dp })) : undefined,
        // Long/Short and 3-point tools store absolute price3; channel stores relative offset
        price3:
          (shift3Point || o.type === 'longpos' || o.type === 'shortpos') && typeof o.price3 === 'number'
            ? o.price3 + dp
            : o.price3,
      };
      dataRef.current.onUpdateDrawing?.(
        stampDrawing(updated, dataRef.current.bars, dataRef.current.timeframe, dataRef.current.paneId)
      );
      scheduleRender();
      return;
    }

    if (drag.kind === 'drawing-handle') {
      const o = drag.orig;
      let updated: ChartDrawing = { ...o };
      if (drag.part === 'p1') {
        updated.bar1 =
          o.type === 'vline' || o.type === 'crossline' || o.type === 'avwap' || o.type === 'avp'
            ? Math.round(pt.barFloat)
            : pt.barFloat;
        updated.price1 = pt.price;
        if (o.type === 'path' && o.points && o.points.length >= 2) {
          updated.points = [{ bar: pt.barFloat, price: pt.price }, ...o.points.slice(1)];
        }
        if (o.type === 'barspattern') {
          updated.patternBars = capturePatternSnapshot(
            dataRef.current.bars,
            updated.bar1,
            updated.bar2
          );
        }
      } else if (drag.part === 'p2') {
        updated.bar2 = pt.barFloat;
        updated.price2 = pt.price;
        if (o.type === 'path' && o.points && o.points.length >= 2) {
          updated.points = [...o.points.slice(0, -1), { bar: pt.barFloat, price: pt.price }];
        }
        if (o.type === 'barspattern') {
          updated.patternBars = capturePatternSnapshot(
            dataRef.current.bars,
            updated.bar1,
            updated.bar2
          );
        }
      } else if (drag.part === 'p3') {
        if (o.type === 'channel') {
          const midBase = (o.price1 + o.price2) / 2;
          updated.price3 = pt.price - midBase;
        } else if (
          o.type === 'triangle' ||
          o.type === 'pitchfork' ||
          o.type === 'fibext' ||
          o.type === 'sector' ||
          o.type === 'barspattern'
        ) {
          updated.bar3 = pt.barFloat;
          updated.price3 = pt.price;
        } else {
          // Independent Stop Loss anchor on Long/Short R:R tool!
          updated.bar2 = pt.barFloat;
          updated.price3 = pt.price;
        }
      }
      dataRef.current.onUpdateDrawing?.(
        stampDrawing(updated, dataRef.current.bars, dataRef.current.timeframe, dataRef.current.paneId)
      );
      scheduleRender();
      return;
    }

    // Hover tracking (zero React state thrash!)
    hoverRef.current = { x, y, barFloat: pt.barFloat, barIdx: pt.barIdx, price: pt.price, snapped: pt.snapped };
    if (dataRef.current.syncCrosshair && dataRef.current.bars.length > 0) {
      const clampedIdx = Math.max(0, Math.min(dataRef.current.bars.length - 1, Math.round(pt.barFloat)));
      crosshairBus.emit(dataRef.current.paneId, dataRef.current.bars[clampedIdx].time);
    }

    if (measureRef.current && !measureRef.current.locked) {
      measureRef.current = { ...measureRef.current, bar2: pt.barFloat, price2: pt.price };
    }

    // Update hover cursor context
    const rightEdge = g.w - PAD_RIGHT;
    const hoverDividerIdx = findHoveredOscDivider(g.oscPanes, y);
    oscHoverIdxRef.current = hoverDividerIdx;
    if (hoverDividerIdx !== null) {
      hoveredDrawingIdRef.current = null;
      posHoverKindRef.current = null;
      setCursorCss('ns-resize');
    } else if (x > rightEdge && y >= PAD_TOP && y <= PAD_TOP + g.priceH) {
      hoveredDrawingIdRef.current = null;
      posHoverKindRef.current = null;
      setCursorCss('ns-resize');
    } else if (y > g.h - PAD_BOTTOM && x <= rightEdge) {
      hoveredDrawingIdRef.current = null;
      posHoverKindRef.current = null;
      setCursorCss('ew-resize');
    } else if (dataRef.current.activeTool === 'crosshair') {
      // Check interactive position SL/TP/Entry & Pending Limit hover state first
      const hasInteractiveOrders =
        Boolean(dataRef.current.positionOverlay) ||
        Boolean(dataRef.current.pendingOrders && dataRef.current.pendingOrders.length > 0);
      const posHit =
        hasInteractiveOrders && x >= PAD_LEFT && x <= rightEdge && y >= PAD_TOP && y <= PAD_TOP + g.priceH
          ? posHitTargetsRef.current.find((t) => x >= t.x1 && x <= t.x2 && y >= t.y1 && y <= t.y2)
          : undefined;
      if (posHit) {
        posHoverKindRef.current = posHit.kind;
        posHoverOrderIdRef.current = posHit.orderId ?? null;
        hoveredDrawingIdRef.current = null;
        setCursorCss(
          posHit.kind === 'sl' ||
            posHit.kind === 'tp' ||
            posHit.kind === 'spawn-sl' ||
            posHit.kind === 'spawn-tp' ||
            posHit.kind === 'limit-order'
            ? 'ns-resize'
            : 'pointer'
        );
      } else {
        posHoverKindRef.current = null;
        posHoverOrderIdRef.current = null;
        if (!dataRef.current.hideDrawings) {
          const hit = hitTestDrawings(
            dataRef.current.drawings.filter((item) => item.visible !== false),
            x,
            y,
            selectedId,
            g.xAt,
            g.yAt,
            PAD_LEFT,
            rightEdge,
            PAD_TOP,
            PAD_TOP + g.priceH,
            dataRef.current.bars
          );
          hoveredDrawingIdRef.current = hit?.id ?? null;
          setCursorCss(hit ? (hit.part === 'body' ? 'move' : 'pointer') : 'crosshair');
        } else {
          hoveredDrawingIdRef.current = null;
          setCursorCss('crosshair');
        }
      }
    } else {
      posHoverKindRef.current = null;
      hoveredDrawingIdRef.current = null;
      setCursorCss(dataRef.current.activeTool === 'text' ? 'text' : 'crosshair');
    }

    scheduleRender();

    // Throttle OHLC legend React update smoothly to once per rAF
    if (legendRafRef.current === null) {
      legendRafRef.current = window.requestAnimationFrame(() => {
        legendRafRef.current = null;
        if (hoverRef.current) setLegendIdx(hoverRef.current.barIdx);
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchDistRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    const drag = dragRef.current;
    if (drag.kind === 'drawing-drag') {
      if (drag.moved) {
        commitDrawing(
          buildTwoPointDrawing(
            `d-${Date.now()}`,
            drag.type,
            drag.bar1,
            drag.price1,
            drag.bar2,
            drag.price2,
            dataRef.current.bars
          )
        );
        draftRef.current = null;
      } else {
        // Quick click without dragging: enter 2-click placement mode instead of dropping a zero-size drawing
        draftRef.current = {
          stage: 1,
          bar1: drag.bar1,
          price1: drag.price1,
          bar2: drag.bar1,
          price2: drag.price1,
        };
      }
    } else if (drag.kind === 'pan') {
      startInertia(drag.vx);
    } else if (drag.kind === 'brush' && drag.points.length >= 2) {
      const isHigh = dataRef.current.activeTool === 'highlighter';
      commitDrawing({
        id: `d-${Date.now()}`,
        type: isHigh ? 'highlighter' : 'brush',
        bar1: drag.points[0].bar,
        price1: drag.points[0].price,
        bar2: drag.points[drag.points.length - 1].bar,
        price2: drag.points[drag.points.length - 1].price,
        points: drag.points,
        color: isHigh ? '#f5c451' : '#2962ff',
        lineWidth: isHigh ? 3 : 2,
        fillOpacity: isHigh ? 0.34 : 1,
      });
    } else if (drag.kind === 'position-sl' || drag.kind === 'position-tp') {
      const posObj = dataRef.current.positionOverlay;
      if (posObj && Number.isFinite(drag.currentPrice) && drag.currentPrice > 0) {
        dataRef.current.onUpdatePositionSlTp?.(
          drag.posId,
          drag.kind === 'position-sl' ? drag.currentPrice : posObj.stopLoss,
          drag.kind === 'position-tp' ? drag.currentPrice : posObj.takeProfit
        );
      }
      posDragPreviewRef.current = null;
    } else if (drag.kind === 'pending-limit') {
      if (Number.isFinite(drag.currentPrice) && drag.currentPrice > 0) {
        dataRef.current.onUpdatePendingOrderPrice?.(drag.orderId, drag.currentPrice);
      }
      posDragPreviewRef.current = null;
    } else if (drag.kind === 'osc-resize') {
      saveOscPaneHeights(oscPaneHeightsRef.current);
    }
    dragRef.current = { kind: 'none' };
    setCursorCss(oscHoverIdxRef.current !== null ? 'ns-resize' : 'crosshair');
    scheduleRender();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const g = getCoords();

    // Finish active polyline Path on double-click
    if (dataRef.current.activeTool === 'path' && pathPointsRef.current.length >= 2) {
      const pts = [...pathPointsRef.current];
      pathPointsRef.current = [];
      commitDrawing({
        id: `d-${Date.now()}`,
        type: 'path',
        bar1: pts[0].bar,
        price1: pts[0].price,
        bar2: pts[pts.length - 1].bar,
        price2: pts[pts.length - 1].price,
        points: pts,
        color: '#2962ff',
        lineWidth: 2,
      });
      scheduleRender();
      return;
    }

    // Double-click any oscillator divider -> reset that pane (and neighbor pair) to default height
    const dblDividerIdx = findHoveredOscDivider(g.oscPanes, y);
    if (dblDividerIdx !== null) {
      const targetPane = g.oscPanes[dblDividerIdx];
      delete oscPaneHeightsRef.current[targetPane.id];
      if (dblDividerIdx > 0) {
        delete oscPaneHeightsRef.current[g.oscPanes[dblDividerIdx - 1].id];
      }
      saveOscPaneHeights(oscPaneHeightsRef.current);
      scheduleRender();
      return;
    }

    // Double-click right price axis -> reset Auto scale!
    if (x > g.w - PAD_RIGHT) {
      cameraRef.current.manualMin = null;
      cameraRef.current.manualMax = null;
      setAutoScale(true);
      scheduleRender();
      return;
    }

    // Double-click bottom time axis -> fit all bars with right margin!
    if (y > g.h - PAD_BOTTOM) {
      resetView();
      return;
    }

    // Double-click a text drawing -> edit note inline; other drawings -> open settings modal!
    if (dataRef.current.activeTool === 'crosshair' && !dataRef.current.hideDrawings) {
      const hit = hitTestDrawings(
        dataRef.current.drawings.filter((item) => item.visible !== false),
        x,
        y,
        selectedId,
        g.xAt,
        g.yAt,
        PAD_LEFT,
        g.w - PAD_RIGHT,
        PAD_TOP,
        PAD_TOP + g.priceH,
        dataRef.current.bars
      );
      if (hit) {
        const d = dataRef.current.drawings.find((item) => item.id === hit.id);
        if (d && !d.locked) {
          if (d.type === 'text') {
            setTextModal({
              x: Math.min(g.w - 220, Math.max(12, x)),
              y: Math.min(g.h - 90, Math.max(40, y)),
              bar: d.bar1,
              price: d.price1,
              value: d.text ?? '',
              editingId: d.id,
            });
          } else {
            setSelectedId(d.id);
            setEditingDrawing(d);
          }
        }
      }
    }
  };

  const zoomBy = (factor: number) => {
    stopInertia();
    const g = getCoords();
    const cam = cameraRef.current;
    const nextSpan = Math.max(12, Math.min(bars.length + FUTURE_WHITESPACE_MAX, g.count * factor));
    const anchor = cam.end;
    const next = clampCamera(anchor - nextSpan, anchor);
    cam.start = next.start;
    cam.end = next.end;
    scheduleRender();
  };

  const resetView = () => {
    stopInertia();
    cameraRef.current.start = Math.max(0, bars.length - Math.min(bars.length, 150));
    cameraRef.current.end = bars.length - 1 + DEFAULT_RIGHT_OFFSET;
    cameraRef.current.manualMin = null;
    cameraRef.current.manualMax = null;
    setAutoScale(true);
    onClearFocus?.();
    scheduleRender();
  };

  const toggleAutoScale = () => {
    if (autoScale) {
      const g = getCoords();
      cameraRef.current.manualMin = g.minP;
      cameraRef.current.manualMax = g.maxP;
      setAutoScale(false);
    } else {
      cameraRef.current.manualMin = null;
      cameraRef.current.manualMax = null;
      setAutoScale(true);
    }
    scheduleRender();
  };

  const selectedDrawing = useMemo(
    () => (selectedId ? projectedDrawings.find((d) => d.id === selectedId) ?? null : null),
    [selectedId, projectedDrawings]
  );

  const safeLegendIdx = Math.max(0, Math.min(bars.length - 1, legendIdx));
  const activeBar = bars[safeLegendIdx];
  const barDiff = activeBar ? activeBar.close - activeBar.open : 0;
  const barDiffPct = activeBar && activeBar.open > 0 ? (barDiff / activeBar.open) * 100 : 0;

  const symBadge = getSymbolBadgeStyle(symbol);
  const totalOverlayCount =
    (strategyOnChart && strategyTitle ? 1 : 0) + quickIndicatorChips.length;

  return (
    <div
      ref={containerRef}
      onMouseDown={() => dataRef.current.onFocus?.()}
      className={`relative flex-1 h-full w-full ${compact ? 'min-h-0' : 'min-h-[260px]'} bg-white dark:bg-[#121212] select-none overflow-hidden touch-none`}
    >
      {/* Top-Left Minimal Legend (Vela-style symbol badge + inline OHLC + collapsible chips) */}
      {activeBar && (
        <div className="pointer-events-none absolute top-3 left-3.5 right-48 flex flex-col gap-1.5 z-10">
          {activeSettings.showOhlcLegend && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
              <span
                className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[9px] font-bold text-white shrink-0"
                style={{ backgroundColor: symBadge.bg }}
                aria-hidden="true"
              >
                {symBadge.label}
              </span>
              <span className="font-semibold text-[#111113] dark:text-[#f0f0f2] tracking-tight">
                {getDisplaySymbol(symbol)}
              </span>
              {exchangeLabel && (
                <>
                  <span className="text-[#a1a1aa] dark:text-[#52525b]" aria-hidden="true">·</span>
                  <span className="text-[11px] font-medium text-[#71717a] dark:text-[#9a9aa0] uppercase">
                    {exchangeLabel}
                  </span>
                </>
              )}
              <span className="text-[#a1a1aa] dark:text-[#52525b]" aria-hidden="true">·</span>
              <span className="text-[11px] font-medium text-[#71717a] dark:text-[#9a9aa0]">
                {timeframe}
              </span>
              {chartType === 'heikin_ashi' && (
                <>
                  <span className="text-[#a1a1aa] dark:text-[#52525b]" aria-hidden="true">·</span>
                  <span className="text-[11px] font-medium text-[#0fa981]">HA</span>
                </>
              )}
              {chartType === 'renko' && (
                <>
                  <span className="text-[#a1a1aa] dark:text-[#52525b]" aria-hidden="true">·</span>
                  <span className="text-[11px] font-mono text-[#0fa981]">
                    Renko{renkoBrickLabel ? ` (${renkoBrickLabel})` : ''}
                  </span>
                </>
              )}
              {isLiveTicking && !isReplayActive && (
                <span
                  title="Live market feed"
                  className="inline-block w-1.5 h-1.5 rounded-full bg-[#0fa981] shrink-0"
                />
              )}
              <span className="ml-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums">
                <span className="text-[#71717a]">
                  O{' '}
                  <span style={{ color: barDiff >= 0 ? activeSettings.bullColor : activeSettings.bearColor }}>
                    {formatPrice(activeBar.open)}
                  </span>
                </span>
                <span className="text-[#71717a]">
                  H{' '}
                  <span style={{ color: barDiff >= 0 ? activeSettings.bullColor : activeSettings.bearColor }}>
                    {formatPrice(activeBar.high)}
                  </span>
                </span>
                <span className="text-[#71717a]">
                  L{' '}
                  <span style={{ color: barDiff >= 0 ? activeSettings.bullColor : activeSettings.bearColor }}>
                    {formatPrice(activeBar.low)}
                  </span>
                </span>
                <span className="text-[#71717a]">
                  C{' '}
                  <span style={{ color: barDiff >= 0 ? activeSettings.bullColor : activeSettings.bearColor }}>
                    {formatPrice(activeBar.close)}{' '}
                    {barDiff >= 0 ? '+' : ''}
                    {formatPrice(barDiff)} ({barDiff >= 0 ? '+' : ''}
                    {barDiffPct.toFixed(2)}%)
                  </span>
                </span>
              </span>
            </div>
          )}

          {/* Collapsible Active Strategy & Indicators Toggle + Chips */}
          {totalOverlayCount > 0 && (
            <div className="flex flex-col items-start gap-1">
              <button
                type="button"
                onClick={() => setChipsExpanded((v) => !v)}
                aria-expanded={chipsExpanded}
                title={chipsExpanded ? 'Collapse indicator list' : 'Show active strategy & indicators'}
                className="pointer-events-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/85 dark:bg-[#1c1c1f]/90 border border-[#e4e4e7] dark:border-[#2c2c30] text-[11px] font-mono text-[#52525b] dark:text-[#d4d4d8] hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
              >
                {chipsExpanded ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
                <span>{totalOverlayCount}</span>
              </button>

              {chipsExpanded && (
                <div className="flex flex-col items-start gap-1">
                  {strategyOnChart && strategyTitle && (
                    <div className="pointer-events-auto inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/90 dark:bg-[#1c1c1f]/92 border border-[#e4e4e7] dark:border-[#2c2c30] text-[11px] backdrop-blur-xs">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          strategyVisible ? 'bg-[#0fa981]' : 'bg-[#71717a]/50'
                        }`}
                      />
                      <span
                        className={`font-medium max-w-[220px] truncate ${
                          strategyVisible
                            ? 'text-[#111113] dark:text-[#e4e4e7]'
                            : 'text-[#71717a] line-through'
                        }`}
                      >
                        {strategyTitle}
                      </span>
                      {onToggleStrategyVisible && (
                        <button
                          type="button"
                          onClick={onToggleStrategyVisible}
                          title={strategyVisible ? 'Hide strategy on chart' : 'Show strategy on chart'}
                          aria-label={strategyVisible ? 'Hide strategy' : 'Show strategy'}
                          className="p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a2e] cursor-pointer"
                        >
                          {strategyVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                      )}
                      {onRemoveStrategy && (
                        <button
                          type="button"
                          onClick={onRemoveStrategy}
                          title="Remove strategy from chart"
                          aria-label="Remove strategy from chart"
                          className="p-0.5 rounded text-[#71717a] hover:text-[#e53945] hover:bg-[#e53945]/10 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {quickIndicatorChips.map((chip) => (
                    <div
                      key={chip.id}
                      className="pointer-events-auto inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/90 dark:bg-[#1c1c1f]/92 border border-[#e4e4e7] dark:border-[#2c2c30] text-[10px] font-mono backdrop-blur-xs"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full transition-opacity"
                        style={{ backgroundColor: chip.color, opacity: chip.visible ? 1 : 0.35 }}
                      />
                      <span
                        className={
                          chip.visible
                            ? 'text-[#111113] dark:text-[#e4e4e7]'
                            : 'text-[#71717a] line-through'
                        }
                      >
                        {chip.label}
                      </span>
                      {onToggleQuickIndicatorVisible && (
                        <button
                          type="button"
                          onClick={() => onToggleQuickIndicatorVisible(chip.id)}
                          title={chip.visible ? `Hide ${chip.label}` : `Show ${chip.label}`}
                          aria-label={chip.visible ? `Hide ${chip.label}` : `Show ${chip.label}`}
                          className="p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a2e] cursor-pointer"
                        >
                          {chip.visible ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                        </button>
                      )}
                      {onOpenQuickIndicatorSettings && (
                        <button
                          type="button"
                          onClick={() => onOpenQuickIndicatorSettings(chip.id)}
                          title={`${chip.label} settings`}
                          aria-label={`${chip.label} settings`}
                          className="p-0.5 rounded text-[#71717a] hover:text-[#0fa981] hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a2e] cursor-pointer"
                        >
                          <Settings className="w-2.5 h-2.5" />
                        </button>
                      )}
                      {onRemoveQuickIndicator && (
                        <button
                          type="button"
                          onClick={() => onRemoveQuickIndicator(chip.id)}
                          title={`Remove ${chip.label}`}
                          aria-label={`Remove ${chip.label}`}
                          className="p-0.5 rounded text-[#71717a] hover:text-[#e53945] hover:bg-[#e53945]/10 cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating TradingView Drawing Property Toolbar when a drawing is selected */}
      {selectedDrawing && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-16px)] overflow-x-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white/95 dark:bg-[#1a1a1d]/95 shadow-2xl">
          {/* Color swatches */}
          <div className="flex items-center gap-1">
            {DRAWING_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => emitUpdateDrawing({ ...selectedDrawing, color: col })}
                title={`Color ${col}`}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  selectedDrawing.color === col ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#18181a] scale-110' : 'hover:scale-110'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629]" />

          {/* Width picker */}
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4].map((wVal) => (
              <button
                key={wVal}
                type="button"
                onClick={() => emitUpdateDrawing({ ...selectedDrawing, lineWidth: wVal })}
                title={`${wVal}px stroke`}
                className={`px-1.5 py-0.5 text-[10px] font-mono rounded cursor-pointer ${
                  (selectedDrawing.lineWidth ?? 2) === wVal
                    ? 'bg-[#2962ff] text-white'
                    : 'text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629]'
                }`}
              >
                {wVal}
              </button>
            ))}
          </div>

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629]" />

          {/* Line style */}
          <div className="flex items-center gap-0.5">
            {(['solid', 'dashed', 'dotted'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => emitUpdateDrawing({ ...selectedDrawing, lineStyle: st })}
                title={`${st} line`}
                className={`px-1.5 py-0.5 text-[10px] capitalize rounded cursor-pointer ${
                  (selectedDrawing.lineStyle ?? 'solid') === st
                    ? 'bg-[#2962ff]/20 text-[#2962ff] dark:text-[#5b8cff]'
                    : 'text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629]'
                }`}
              >
                {st === 'solid' ? '—' : st === 'dashed' ? '- -' : '···'}
              </button>
            ))}
          </div>

          {/* Extend left / right for trendline, arrow, channel */}
          {(selectedDrawing.type === 'trendline' ||
            selectedDrawing.type === 'arrow' ||
            selectedDrawing.type === 'channel') && (
            <>
              <button
                type="button"
                onClick={() => emitUpdateDrawing({ ...selectedDrawing, extendLeft: !selectedDrawing.extendLeft })}
                title="Extend left"
                className={`p-1 rounded cursor-pointer ${
                  selectedDrawing.extendLeft
                    ? 'bg-[#2962ff]/20 text-[#2962ff]'
                    : 'text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629]'
                }`}
              >
                <MoveLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => emitUpdateDrawing({ ...selectedDrawing, extendRight: !selectedDrawing.extendRight })}
                title="Extend right"
                className={`p-1 rounded cursor-pointer ${
                  selectedDrawing.extendRight
                    ? 'bg-[#2962ff]/20 text-[#2962ff]'
                    : 'text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629]'
                }`}
              >
                <MoveRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {/* Fill opacity toggle for shaded shapes */}
          {(selectedDrawing.type === 'rect' ||
            selectedDrawing.type === 'ellipse' ||
            selectedDrawing.type === 'triangle' ||
            selectedDrawing.type === 'channel' ||
            selectedDrawing.type === 'sector' ||
            selectedDrawing.type === 'posforecast' ||
            selectedDrawing.type === 'pricerange' ||
            selectedDrawing.type === 'daterange' ||
            selectedDrawing.type === 'datepricerange' ||
            selectedDrawing.type === 'fib' ||
            selectedDrawing.type === 'fibext' ||
            selectedDrawing.type === 'highlighter') && (
            <button
              type="button"
              onClick={() => {
                const cur = selectedDrawing.fillOpacity ?? 0.14;
                const next = cur < 0.12 ? 0.15 : cur < 0.28 ? 0.34 : 0.06;
                emitUpdateDrawing({ ...selectedDrawing, fillOpacity: next });
              }}
              title="Cycle fill opacity"
              className="px-1.5 py-0.5 text-[10px] font-mono rounded text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629] hover:text-[#121212] dark:hover:text-white cursor-pointer"
            >
              {Math.round((selectedDrawing.fillOpacity ?? 0.14) * 100)}%
            </button>
          )}

          {/* Edit text */}
          {selectedDrawing.type === 'text' && (
            <button
              type="button"
              onClick={() => {
                const g = getCoords();
                setTextModal({
                  x: Math.min(g.w - 220, Math.max(12, g.xAt(selectedDrawing.bar1))),
                  y: Math.min(g.h - 90, Math.max(40, g.yAt(selectedDrawing.price1))),
                  bar: selectedDrawing.bar1,
                  price: selectedDrawing.price1,
                  value: selectedDrawing.text ?? '',
                  editingId: selectedDrawing.id,
                });
              }}
              title="Edit note text"
              className="p-1 rounded text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
            >
              <Type className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#262629]" />

          {/* Lock / Unlock */}
          <button
            type="button"
            onClick={() => emitUpdateDrawing({ ...selectedDrawing, locked: !selectedDrawing.locked })}
            title={selectedDrawing.locked ? 'Unlock drawing' : 'Lock drawing'}
            className={`p-1 rounded cursor-pointer ${
              selectedDrawing.locked
                ? 'bg-amber-500/20 text-amber-500'
                : 'text-[#7a7a82] hover:bg-[#f4f4f6] dark:hover:bg-[#262629]'
            }`}
          >
            {selectedDrawing.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          {/* Clone / Duplicate */}
          <button
            type="button"
            onClick={() => onDuplicateDrawing?.(selectedDrawing)}
            title="Duplicate drawing"
            className="p-1 rounded text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          {/* Create Alert from horizontal / trend drawing */}
          {onCreateAlertFromDrawing &&
            (selectedDrawing.type === 'hline' ||
              selectedDrawing.type === 'hray' ||
              selectedDrawing.type === 'crossline' ||
              selectedDrawing.type === 'pricelabel' ||
              selectedDrawing.type === 'trendline' ||
              selectedDrawing.type === 'ray' ||
              selectedDrawing.type === 'extline') && (
              <button
                type="button"
                onClick={() => {
                  const lvl = getDrawingAlertPrice(selectedDrawing, Math.max(0, bars.length - 1));
                  if (lvl !== null) onCreateAlertFromDrawing(selectedDrawing, lvl);
                }}
                title="Add alert at this level"
                className="p-1 rounded text-[#7a7a82] hover:text-amber-500 hover:bg-amber-500/12 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
              </button>
            )}

          {/* Settings */}
          <button
            type="button"
            onClick={() => setEditingDrawing(selectedDrawing)}
            title="Drawing settings"
            className="p-1 rounded text-[#7a7a82] hover:text-[#2962ff] dark:hover:text-[#5b8cff] hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {/* Delete */}
          <button
            type="button"
            onClick={() => {
              if (!selectedDrawing.locked) {
                onDeleteDrawing?.(selectedDrawing.id);
                setSelectedId(null);
              }
            }}
            disabled={selectedDrawing.locked}
            title="Delete drawing (Del)"
            className="p-1 rounded text-[#7a7a82] hover:text-[#e53945] hover:bg-[#e53945]/10 disabled:opacity-30 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Text Callout Input Popover */}
      {textModal && (
        <div
          className="absolute z-30 p-2 rounded-lg border border-[#2962ff] bg-white dark:bg-[#18181a] shadow-xl flex items-center gap-1.5"
          style={{ left: `${textModal.x}px`, top: `${textModal.y}px` }}
        >
          <input
            type="text"
            autoFocus
            value={textModal.value}
            onChange={(e) => setTextModal((m) => (m ? { ...m, value: e.target.value } : null))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && textModal.value.trim()) {
                if (textModal.editingId) {
                  const orig = projectedDrawings.find((d) => d.id === textModal.editingId);
                  if (orig) emitUpdateDrawing({ ...orig, text: textModal.value.trim() });
                } else {
                  commitDrawing({
                    id: `d-${Date.now()}`,
                    type: 'text',
                    bar1: textModal.bar,
                    price1: textModal.price,
                    bar2: textModal.bar,
                    price2: textModal.price,
                    text: textModal.value.trim(),
                    color: '#2962ff',
                  });
                }
                setTextModal(null);
              } else if (e.key === 'Escape') {
                setTextModal(null);
              }
            }}
            placeholder="Chart note..."
            className="w-36 px-2 py-1 text-xs bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] rounded text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
          />
          <button
            type="button"
            onClick={() => {
              if (textModal.value.trim()) {
                if (textModal.editingId) {
                  const orig = projectedDrawings.find((d) => d.id === textModal.editingId);
                  if (orig) emitUpdateDrawing({ ...orig, text: textModal.value.trim() });
                } else {
                  commitDrawing({
                    id: `d-${Date.now()}`,
                    type: 'text',
                    bar1: textModal.bar,
                    price1: textModal.price,
                    bar2: textModal.bar,
                    price2: textModal.price,
                    text: textModal.value.trim(),
                    color: '#2962ff',
                  });
                }
              }
              setTextModal(null);
            }}
            className="px-2 py-1 text-xs font-medium text-white bg-[#2962ff] rounded cursor-pointer"
          >
            Add
          </button>
        </div>
      )}

      {/* Advanced Drawing Settings Modal */}
      {editingDrawing && (
        <DrawingSettingsModal
          drawing={editingDrawing}
          onUpdate={(updated) => {
            emitUpdateDrawing(updated);
            setEditingDrawing(updated);
          }}
          onDelete={(id) => {
            onDeleteDrawing?.(id);
            setSelectedId(null);
            setEditingDrawing(null);
          }}
          onClose={() => setEditingDrawing(null)}
          formatPrice={formatPrice}
        />
      )}

      {/* Active Drawing Prompt */}
      {activeTool !== 'crosshair' && (
        <div className="pointer-events-none absolute bottom-9 left-3 z-10 px-2.5 py-1 rounded bg-[#2962ff]/90 text-white text-[11px] font-medium">
          {activeTool === 'hline'
            ? 'Click to place horizontal line'
            : activeTool === 'hray'
              ? 'Click to place horizontal ray'
              : activeTool === 'vline'
                ? 'Click to place vertical line'
                : activeTool === 'crossline'
                  ? 'Click to place cross line'
                  : activeTool === 'pricelabel'
                    ? 'Click to pin price label'
                    : activeTool === 'text'
                      ? 'Click to place chart note'
                      : activeTool === 'brush'
                        ? 'Drag anywhere to draw freehand'
                        : activeTool === 'highlighter'
                          ? 'Drag to highlight zone'
                          : activeTool === 'path'
                            ? 'Click vertices · Double-click or Enter to finish'
                            : activeTool === 'channel'
                              ? !draftRef.current
                                ? 'Click start of channel baseline'
                                : draftRef.current.stage === 1
                                  ? 'Click end of baseline'
                                  : 'Click to set channel width'
                              : activeTool === 'triangle' ||
                                  activeTool === 'pitchfork' ||
                                  activeTool === 'fibext' ||
                                  activeTool === 'sector'
                                ? !draftRef.current
                                  ? activeTool === 'sector'
                                    ? 'Click sector center (1 of 3)'
                                    : 'Click point A (1 of 3)'
                                  : draftRef.current.stage === 1
                                    ? activeTool === 'sector'
                                      ? 'Click start edge (2 of 3)'
                                      : 'Click point B (2 of 3)'
                                    : activeTool === 'sector'
                                      ? 'Click end angle (3 of 3)'
                                      : 'Click point C (3 of 3)'
                                : activeTool === 'avwap'
                                  ? 'Click a bar to anchor VWAP'
                                  : activeTool === 'avp'
                                    ? 'Click a bar to anchor Volume Profile'
                                    : activeTool === 'frvp'
                                      ? 'Click start & end bars for Volume Profile'
                                      : activeTool === 'barspattern'
                                        ? 'Click start & end bars to clone pattern'
                                        : activeTool === 'ghostfeed'
                                          ? 'Click start & end points for Ghost feed'
                                          : activeTool === 'posforecast'
                                            ? 'Click entry & target points to forecast'
                                            : activeTool === 'measure'
                                              ? !measureRef.current
                                                ? 'Click start point (or Shift+Click anytime)'
                                                : !measureRef.current.locked
                                                  ? 'Move to measure · Click to lock'
                                                  : 'Click anywhere or Esc to clear'
                                              : 'Click two points to place · Esc to cancel'}
        </div>
      )}

      {/* Draggable & Customizable Floating Quick-Favorites Drawing Pill */}
      {!hideFavoriteBar && !compact && onSelectTool && onToggleFavoriteTool && (
        <FavoriteToolsBar
          containerRef={containerRef}
          activeTool={activeTool}
          onSelectTool={onSelectTool}
          favoriteTools={favoriteTools}
          onToggleFavoriteTool={onToggleFavoriteTool}
          onResetFavoriteTools={onResetFavoriteTools}
        />
      )}

      {/* Subtle Bottom-Center Zoom/Reset Controls on Hover */}
      <div className="group absolute bottom-8 right-24 z-10 flex items-center gap-0.5 opacity-40 hover:opacity-100 transition-opacity bg-white/90 dark:bg-[#1a1a1d]/90 border border-[#e4e4e7] dark:border-[#2c2c30] rounded-lg p-0.5">
        <button
          type="button"
          onClick={() => zoomBy(0.75)}
          title="Zoom in"
          aria-label="Zoom in"
          className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.35)}
          title="Zoom out"
          aria-label="Zoom out"
          className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={resetView}
          title="Reset chart view"
          aria-label="Reset chart view"
          className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        {onOpenChartSettings && (
          <button
            type="button"
            onClick={onOpenChartSettings}
            title="Chart settings"
            aria-label="Chart settings"
            className="p-1 rounded text-[#71717a] hover:text-[#0fa981] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Bottom-Right Price Scale Auto Toggle */}
      <button
        type="button"
        onClick={toggleAutoScale}
        title="Toggle auto price scale (or double-click price axis)"
        className={`absolute bottom-1 right-1.5 z-10 px-2 py-0.5 text-[10px] font-mono font-semibold rounded border transition-colors cursor-pointer ${
          autoScale
            ? 'border-[#0fa981]/50 bg-[#0fa981]/12 text-[#0fa981]'
            : 'border-[#e4e4e7] dark:border-[#2c2c30] bg-white/90 dark:bg-[#1a1a1d]/90 text-[#71717a]'
        }`}
      >
        auto
      </button>

      {/* TradingView-style Right-Click Context Menu */}
      {contextMenu && (() => {
        const containerW = sizeRef.current.width || 900;
        const containerH = sizeRef.current.height || 460;
        const menuWidth = 276;
        const estimatedHeight = 456;
        const menuLeft = Math.max(6, Math.min(Math.max(6, containerW - menuWidth - 6), contextMenu.x));
        const menuTop = Math.max(6, Math.min(Math.max(6, containerH - estimatedHeight - 6), contextMenu.y));
        const submenuLeft = menuLeft + menuWidth + 206 > containerW;

        const cleanSym = getDisplaySymbol(symbol);
        const fmtPrice = formatPrice(contextMenu.price);
        const currentPx = bars[bars.length - 1]?.close ?? contextMenu.price;
        const clickedAbove = contextMenu.price >= currentPx;
        const closeMenu = () => {
          setContextMenu(null);
          setShowTemplateSubmenu(false);
          setShowSaveTemplateInput(false);
        };

        return (
          <div
            ref={contextMenuRef}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{ left: `${menuLeft}px`, top: `${menuTop}px`, width: `${menuWidth}px` }}
            className="absolute z-40 rounded-lg border border-[#e4e4e7] dark:border-[#2d2d32] bg-white/98 dark:bg-[#1e1e22]/98 text-[#18181b] dark:text-[#e4e4e7] shadow-2xl py-1 text-[12.5px] select-none backdrop-blur-xs"
          >
            {/* Reset chart view */}
            <button
              type="button"
              onClick={() => {
                resetView();
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <RotateCcw className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">Reset chart view</span>
              </span>
              <span className="text-[11px] font-mono text-[#71717a] shrink-0">Alt + R</span>
            </button>

            <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />

            {/* Copy price */}
            <button
              type="button"
              onClick={() => {
                const rawStr = fmtPrice.replace(/,/g, '');
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(rawStr).catch(() => {});
                }
                onCopyPrice?.(contextMenu.price, fmtPrice);
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Copy className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">Copy price {fmtPrice}</span>
              </span>
            </button>

            {/* Paste drawing */}
            <button
              type="button"
              disabled={!canPasteDrawing}
              onClick={() => {
                if (canPasteDrawing) {
                  pasteCopiedDrawing(contextMenu.barFloat, contextMenu.price);
                }
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Clipboard className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">Paste</span>
              </span>
              <span className="text-[11px] font-mono text-[#71717a] shrink-0">Ctrl + V</span>
            </button>

            <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />

            {/* Add alert */}
            <button
              type="button"
              onClick={() => {
                onAddAlertAtPrice?.(contextMenu.price);
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <AlarmClockPlus className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">
                  Add alert on {cleanSym} at {fmtPrice}...
                </span>
              </span>
              <span className="text-[11px] font-mono text-[#71717a] shrink-0">Alt + A</span>
            </button>

            {/* Quick Limit Order (Sell Limit above market / Buy Limit below market) */}
            <button
              type="button"
              onClick={() => {
                onPlaceOrderAtPrice?.(clickedAbove ? 'short' : 'long', contextMenu.price, 'limit');
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {clickedAbove ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#e53945] shrink-0" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-[#0fa981] shrink-0" />
                )}
                <span className="truncate">
                  {clickedAbove ? 'Sell' : 'Buy'} {defaultOrderQtyLabel} {cleanSym} @ {fmtPrice} limit
                </span>
              </span>
              <span className="text-[11px] font-mono text-[#71717a] shrink-0">
                {clickedAbove ? 'Alt + Shift + S' : 'Alt + Shift + B'}
              </span>
            </button>

            {/* Quick Stop Order (Buy Stop above market / Sell Stop below market) */}
            <button
              type="button"
              onClick={() => {
                onPlaceOrderAtPrice?.(clickedAbove ? 'long' : 'short', contextMenu.price, 'stop');
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {clickedAbove ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#0fa981] shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#e53945] shrink-0" />
                )}
                <span className="truncate">
                  {clickedAbove ? 'Buy' : 'Sell'} {defaultOrderQtyLabel} {cleanSym} @ {fmtPrice} stop
                </span>
              </span>
            </button>

            {/* Add order ticket */}
            <button
              type="button"
              onClick={() => {
                onOpenOrderTicketAtPrice?.(contextMenu.price, clickedAbove ? 'short' : 'long');
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ListPlus className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">
                  Add order on {cleanSym} at {fmtPrice}...
                </span>
              </span>
              <span className="text-[11px] font-mono text-[#71717a] shrink-0">Shift + T</span>
            </button>

            <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />

            {/* Lock vertical cursor line by time */}
            <button
              type="button"
              onClick={() => {
                if (lockVerticalCursor) {
                  lockedCursorRef.current = null;
                  setLockVerticalCursor(false);
                } else {
                  lockedCursorRef.current = {
                    barFloat: contextMenu.barFloat,
                    time: contextMenu.barTime,
                  };
                  setLockVerticalCursor(true);
                }
                scheduleRender();
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-3.5 h-3.5 inline-flex items-center justify-center shrink-0">
                  {lockVerticalCursor && <Check className="w-3.5 h-3.5 text-[#2962ff]" />}
                </span>
                <span className="truncate">Lock vertical cursor line by time</span>
              </span>
            </button>

            <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />

            {/* Table view */}
            <button
              type="button"
              onClick={() => {
                onOpenTableView?.();
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Table2 className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">Table view</span>
              </span>
            </button>

            {/* Object tree */}
            <button
              type="button"
              onClick={() => {
                onOpenObjectTree?.();
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Layers className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">Object tree</span>
              </span>
            </button>

            {/* Chart template submenu */}
            <div
              className="relative"
              onMouseEnter={() => setShowTemplateSubmenu(true)}
              onMouseLeave={() => {
                if (!showSaveTemplateInput) setShowTemplateSubmenu(false);
              }}
            >
              <button
                type="button"
                onClick={() => setShowTemplateSubmenu((v) => !v)}
                className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Chart template</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
              </button>

              {showTemplateSubmenu && (
                <div
                  style={submenuLeft ? { right: '100%', marginRight: '2px' } : { left: '100%', marginLeft: '2px' }}
                  className="absolute top-0 w-52 rounded-lg border border-[#e4e4e7] dark:border-[#2d2d32] bg-white/98 dark:bg-[#1e1e22]/98 shadow-2xl py-1 z-50"
                >
                  {showSaveTemplateInput ? (
                    <div className="px-2.5 py-1.5 flex items-center gap-1">
                      <input
                        type="text"
                        autoFocus
                        value={templateNameDraft}
                        onChange={(e) => setTemplateNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && templateNameDraft.trim()) {
                            onSaveChartTemplate?.(templateNameDraft.trim());
                            closeMenu();
                          } else if (e.key === 'Escape') {
                            setShowSaveTemplateInput(false);
                          }
                        }}
                        placeholder="Template name..."
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-[#f4f4f6] dark:bg-[#121215] border border-[#2962ff] text-[#111113] dark:text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (templateNameDraft.trim()) {
                            onSaveChartTemplate?.(templateNameDraft.trim());
                            closeMenu();
                          }
                        }}
                        className="px-2 py-1 text-[11px] font-semibold bg-[#2962ff] text-white rounded cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSaveTemplateInput(true);
                        setTemplateNameDraft(`Template ${chartTemplates.length + 1}`);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer"
                    >
                      Save As...
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onResetChartTemplate?.();
                      closeMenu();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer"
                  >
                    Apply Default
                  </button>

                  {chartTemplates.length > 0 && (
                    <>
                      <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />
                      {chartTemplates.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onApplyChartTemplate?.(tpl.id);
                              closeMenu();
                            }}
                            className="flex-1 min-w-0 text-left truncate cursor-pointer"
                          >
                            {tpl.name}
                          </button>
                          {onDeleteChartTemplate && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteChartTemplate(tpl.id);
                              }}
                              title={`Delete ${tpl.name}`}
                              className="p-0.5 text-[#71717a] hover:text-[#e53945] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Remove indicators / drawings */}
            {(totalOverlayCount > 0 || drawings.length > 0) && (
              <>
                <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />
                {totalOverlayCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveAllIndicators?.();
                      closeMenu();
                    }}
                    className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Remove {totalOverlayCount} {totalOverlayCount === 1 ? 'indicator' : 'indicators'}
                      </span>
                    </span>
                  </button>
                )}
                {drawings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveAllDrawings?.();
                      closeMenu();
                    }}
                    className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Remove {drawings.length} {drawings.length === 1 ? 'drawing' : 'drawings'}
                      </span>
                    </span>
                  </button>
                )}
              </>
            )}

            <div className="my-1 border-t border-[#e4e4e7] dark:border-[#2d2d32]" />

            {/* Settings */}
            <button
              type="button"
              onClick={() => {
                onOpenChartSettings?.();
                closeMenu();
              }}
              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Settings className="w-3.5 h-3.5 text-[#71717a] dark:text-[#9a9aa2] shrink-0" />
                <span className="truncate">Settings...</span>
              </span>
            </button>
          </div>
        );
      })()}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={handleContextMenu}
        onPointerLeave={() => {
          oscHoverIdxRef.current = null;
          if (dragRef.current.kind === 'none') {
            hoverRef.current = null;
            hoveredDrawingIdRef.current = null;
            if (dataRef.current.syncCrosshair) {
              crosshairBus.emit(dataRef.current.paneId, null);
            }
            scheduleRender();
          }
        }}
        onDoubleClick={handleDoubleClick}
        style={{ cursor: cursorCss }}
        className="w-full h-full block touch-none"
      />
    </div>
  );
});
