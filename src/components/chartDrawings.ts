import type { ChartDrawing, FibLevelDef, OHLCVBar } from '../types/trading';

export const DRAWING_COLORS = [
  '#2962ff',
  '#089981',
  '#f23645',
  '#ff9800',
  '#ab47bc',
  '#00bcd4',
  '#f5c451',
  '#d1d4dc',
];

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618];
export const FIB_EXT_LEVELS = [0, 0.382, 0.618, 1, 1.272, 1.618, 2.0, 2.618];

export const DEFAULT_FIB_LEVELS: FibLevelDef[] = [
  { level: 0, color: '#787b86', enabled: true },
  { level: 0.236, color: '#f23645', enabled: true },
  { level: 0.382, color: '#ff9800', enabled: true },
  { level: 0.5, color: '#2962ff', enabled: true },
  { level: 0.618, color: '#089981', enabled: true },
  { level: 0.786, color: '#26a69a', enabled: true },
  { level: 1, color: '#787b86', enabled: true },
  { level: 1.272, color: '#9c27b0', enabled: false },
  { level: 1.618, color: '#2962ff', enabled: true },
  { level: 2.618, color: '#e91e63', enabled: false },
  { level: 3.618, color: '#00bcd4', enabled: false },
  { level: 4.236, color: '#787b86', enabled: false },
];

export const DEFAULT_FIB_EXT_LEVELS: FibLevelDef[] = [
  { level: 0, color: '#787b86', enabled: true },
  { level: 0.382, color: '#ff9800', enabled: true },
  { level: 0.618, color: '#2962ff', enabled: true },
  { level: 1, color: '#089981', enabled: true },
  { level: 1.272, color: '#9c27b0', enabled: false },
  { level: 1.618, color: '#ff9800', enabled: true },
  { level: 2.0, color: '#26a69a', enabled: true },
  { level: 2.618, color: '#e91e63', enabled: true },
  { level: 3.618, color: '#00bcd4', enabled: false },
  { level: 4.236, color: '#787b86', enabled: false },
];

export type DrawingHitPart = 'p1' | 'p2' | 'p3' | 'body';

export interface DrawingHitResult {
  id: string;
  part: DrawingHitPart;
}

export interface DrawingRenderContext {
  ctx: CanvasRenderingContext2D;
  isDark: boolean;
  w: number;
  h: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  priceH: number;
  xAt: (barFloat: number) => number;
  yAt: (price: number) => number;
  formatPrice: (p: number) => string;
  formatBarDate: (barFloat: number) => string;
  isSelected: boolean;
  isHovered: boolean;
  isDraft: boolean;
  bars?: OHLCVBar[];
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatDuration(seconds: number): string {
  const abs = Math.abs(Math.round(seconds));
  if (abs < 60) return `${abs}s`;
  const mins = Math.floor(abs / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 24) return remM > 0 ? `${hrs}h ${remM}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
}

export interface AvwapPoint {
  bar: number;
  vwap: number;
  std: number;
}

export function computeAnchoredVwap(bars: OHLCVBar[], startBar: number): AvwapPoint[] {
  if (bars.length === 0) return [];
  const startIdx = Math.max(0, Math.min(bars.length - 1, Math.round(startBar)));
  const out: AvwapPoint[] = [];
  let sumVol = 0;
  let sumPV = 0;
  let sumP2V = 0;
  let sumP = 0;
  let sumP2 = 0;
  let count = 0;

  for (let i = startIdx; i < bars.length; i++) {
    const b = bars[i];
    const tp = (b.high + b.low + b.close) / 3;
    const v = Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0;
    count++;
    sumVol += v;
    sumPV += tp * v;
    sumP2V += tp * tp * v;
    sumP += tp;
    sumP2 += tp * tp;

    let vwap: number;
    let variance: number;
    if (sumVol > 0) {
      vwap = sumPV / sumVol;
      variance = Math.max(0, sumP2V / sumVol - vwap * vwap);
    } else {
      vwap = sumP / count;
      variance = Math.max(0, sumP2 / count - vwap * vwap);
    }
    out.push({ bar: i, vwap, std: Math.sqrt(variance) });
  }
  return out;
}

export interface VolumeProfileBin {
  low: number;
  high: number;
  mid: number;
  upVol: number;
  downVol: number;
  totalVol: number;
  inValueArea: boolean;
}

export interface VolumeProfileResult {
  startIdx: number;
  endIdx: number;
  minPrice: number;
  maxPrice: number;
  maxBinVol: number;
  pocPrice: number;
  pocIndex: number;
  vahPrice: number;
  valPrice: number;
  totalVolume: number;
  bins: VolumeProfileBin[];
}

export function computeVolumeProfile(
  bars: OHLCVBar[],
  barA: number,
  barB: number,
  rowCount = 24,
  valueAreaPct = 70
): VolumeProfileResult | null {
  if (bars.length === 0) return null;
  const startIdx = Math.max(0, Math.min(bars.length - 1, Math.round(Math.min(barA, barB))));
  const endIdx = Math.max(0, Math.min(bars.length - 1, Math.round(Math.max(barA, barB))));
  if (endIdx < startIdx) return null;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (let i = startIdx; i <= endIdx; i++) {
    if (bars[i].low < minPrice) minPrice = bars[i].low;
    if (bars[i].high > maxPrice) maxPrice = bars[i].high;
  }
  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice) || maxPrice <= minPrice) {
    return null;
  }

  const rows = Math.max(8, Math.min(60, Math.round(rowCount)));
  const step = (maxPrice - minPrice) / rows;
  const bins: VolumeProfileBin[] = Array.from({ length: rows }, (_, idx) => ({
    low: minPrice + idx * step,
    high: minPrice + (idx + 1) * step,
    mid: minPrice + (idx + 0.5) * step,
    upVol: 0,
    downVol: 0,
    totalVol: 0,
    inValueArea: false,
  }));

  let totalVolume = 0;
  for (let i = startIdx; i <= endIdx; i++) {
    const b = bars[i];
    const vol = Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 1;
    const isUp = b.close >= b.open;
    const range = Math.max(b.high - b.low, step * 0.01);
    const firstBin = Math.max(0, Math.min(rows - 1, Math.floor((b.low - minPrice) / step)));
    const lastBin = Math.max(0, Math.min(rows - 1, Math.floor((b.high - minPrice) / step)));

    if (firstBin === lastBin) {
      if (isUp) bins[firstBin].upVol += vol;
      else bins[firstBin].downVol += vol;
      bins[firstBin].totalVol += vol;
    } else {
      for (let r = firstBin; r <= lastBin; r++) {
        const overlap = Math.max(0, Math.min(b.high, bins[r].high) - Math.max(b.low, bins[r].low));
        const weight = overlap / range;
        const share = vol * weight;
        if (isUp) bins[r].upVol += share;
        else bins[r].downVol += share;
        bins[r].totalVol += share;
      }
    }
    totalVolume += vol;
  }

  let pocIndex = 0;
  let maxBinVol = 0;
  for (let r = 0; r < rows; r++) {
    if (bins[r].totalVol > maxBinVol) {
      maxBinVol = bins[r].totalVol;
      pocIndex = r;
    }
  }
  if (maxBinVol <= 0) return null;

  // Value Area expansion outward from POC
  const targetVa = totalVolume * (Math.max(10, Math.min(95, valueAreaPct)) / 100);
  let vaLow = pocIndex;
  let vaHigh = pocIndex;
  let accVol = bins[pocIndex].totalVol;
  bins[pocIndex].inValueArea = true;

  while (accVol < targetVa && (vaLow > 0 || vaHigh < rows - 1)) {
    const downCandidate = vaLow > 0 ? bins[vaLow - 1].totalVol : -1;
    const upCandidate = vaHigh < rows - 1 ? bins[vaHigh + 1].totalVol : -1;
    if (upCandidate >= downCandidate && vaHigh < rows - 1) {
      vaHigh++;
      bins[vaHigh].inValueArea = true;
      accVol += bins[vaHigh].totalVol;
    } else if (vaLow > 0) {
      vaLow--;
      bins[vaLow].inValueArea = true;
      accVol += bins[vaLow].totalVol;
    } else {
      break;
    }
  }

  return {
    startIdx,
    endIdx,
    minPrice,
    maxPrice,
    maxBinVol,
    pocPrice: bins[pocIndex].mid,
    pocIndex,
    vahPrice: bins[vaHigh].high,
    valPrice: bins[vaLow].low,
    totalVolume,
    bins,
  };
}

function generateGhostCandles(
  id: string,
  bar1: number,
  price1: number,
  bar2: number,
  price2: number
): Array<{ bar: number; o: number; h: number; l: number; c: number }> {
  const dir = bar2 >= bar1 ? 1 : -1;
  const count = Math.max(4, Math.min(48, Math.round(Math.abs(bar2 - bar1)) || 8));
  const rng = seededRand(hashSeed(id));
  const candles: Array<{ bar: number; o: number; h: number; l: number; c: number }> = [];

  const priceSpan = Math.abs(price2 - price1);
  const volatility = Math.max(priceSpan / Math.sqrt(count) * 0.55, Math.abs(price1) * 0.0025);
  let prevClose = price1;

  for (let i = 0; i < count; i++) {
    const t = (i + 1) / count;
    const targetBridge = price1 + (price2 - price1) * t;
    const remaining = count - i;
    const pull = (targetBridge - prevClose) * Math.min(1, 1.35 / Math.max(1, remaining * 0.55));
    const noise = (rng() - 0.5) * 2 * volatility * (1 - t * 0.45);
    const close = i === count - 1 ? price2 : prevClose + pull + noise;
    const open = prevClose;
    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);
    const wickUp = rng() * volatility * 0.65;
    const wickDown = rng() * volatility * 0.65;
    candles.push({
      bar: bar1 + dir * (i + 0.5) * (Math.max(1, Math.abs(bar2 - bar1)) / count),
      o: open,
      h: bodyMax + wickUp,
      l: bodyMin - wickDown,
      c: close,
    });
    prevClose = close;
  }
  return candles;
}

export function capturePatternSnapshot(
  bars: OHLCVBar[],
  barA: number,
  barB: number
): Array<{ o: number; h: number; l: number; c: number }> {
  if (bars.length === 0) return [];
  const startIdx = Math.max(0, Math.min(bars.length - 1, Math.round(Math.min(barA, barB))));
  const endIdx = Math.max(0, Math.min(bars.length - 1, Math.round(Math.max(barA, barB))));
  const baseOpen = bars[startIdx].open || bars[startIdx].close || 1;
  const out: Array<{ o: number; h: number; l: number; c: number }> = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const b = bars[i];
    out.push({
      o: b.open / baseOpen - 1,
      h: b.high / baseOpen - 1,
      l: b.low / baseOpen - 1,
      c: b.close / baseOpen - 1,
    });
  }
  return out;
}

function getSectorAngles(cx: number, cy: number, x2: number, y2: number, x3: number, y3: number) {
  const radius = Math.max(10, Math.hypot(x2 - cx, y2 - cy));
  const a1 = Math.atan2(y2 - cy, x2 - cx);
  const a2 = Math.atan2(y3 - cy, x3 - cx);
  let delta = a2 - a1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const endAngle = a1 + delta;
  const deg = Math.abs((delta * 180) / Math.PI);
  return { radius, startAngle: a1, endAngle, anticlockwise: delta < 0, deg };
}

function getLineDash(style?: ChartDrawing['lineStyle']): number[] {
  if (style === 'dashed') return [6, 4];
  if (style === 'dotted') return [2, 3];
  return [];
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r},${g},${b},${alpha})`;
    }
  }
  return `rgba(41,98,255,${alpha})`;
}

export function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToLine(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  mode: 'segment' | 'ray' | 'left' | 'both'
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (mode === 'segment') t = Math.max(0, Math.min(1, t));
  else if (mode === 'ray') t = Math.max(0, t);
  else if (mode === 'left') t = Math.min(1, t);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function getStopPrice(d: ChartDrawing): number {
  if (typeof d.price3 === 'number' && Number.isFinite(d.price3)) {
    return d.price3;
  }
  const dist = Math.abs(d.price2 - d.price1);
  const fallback = dist > 0 ? dist * 0.5 : Math.abs(d.price1) * 0.01;
  return d.type === 'longpos' ? d.price1 - fallback : d.price1 + fallback;
}

export function getChannelOffsetPrice(d: ChartDrawing): number {
  if (typeof d.price3 === 'number' && Number.isFinite(d.price3)) {
    return d.price3;
  }
  return Math.max(Math.abs(d.price2 - d.price1) * 0.35, Math.abs(d.price1) * 0.01);
}

export function getDrawingHandles(
  d: ChartDrawing,
  xAt: (barFloat: number) => number,
  yAt: (price: number) => number
): Array<{ part: 'p1' | 'p2' | 'p3'; x: number; y: number }> {
  if (
    d.type === 'brush' ||
    d.type === 'highlighter' ||
    d.type === 'text' ||
    d.type === 'pricelabel' ||
    d.type === 'hline' ||
    d.type === 'hray' ||
    d.type === 'vline' ||
    d.type === 'crossline' ||
    d.type === 'avwap' ||
    d.type === 'avp'
  ) {
    return [{ part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) }];
  }
  if (d.type === 'path') {
    if (d.points && d.points.length >= 2) {
      return [
        { part: 'p1', x: xAt(d.points[0].bar), y: yAt(d.points[0].price) },
        {
          part: 'p2',
          x: xAt(d.points[d.points.length - 1].bar),
          y: yAt(d.points[d.points.length - 1].price),
        },
      ];
    }
    return [{ part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) }];
  }
  if (d.type === 'longpos' || d.type === 'shortpos') {
    const stop = getStopPrice(d);
    return [
      { part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) },
      { part: 'p2', x: xAt(d.bar2), y: yAt(d.price2) },
      { part: 'p3', x: xAt(d.bar2), y: yAt(stop) },
    ];
  }
  if (d.type === 'channel') {
    const off = getChannelOffsetPrice(d);
    const midBar = (d.bar1 + d.bar2) / 2;
    const midBase = (d.price1 + d.price2) / 2;
    return [
      { part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) },
      { part: 'p2', x: xAt(d.bar2), y: yAt(d.price2) },
      { part: 'p3', x: xAt(midBar), y: yAt(midBase + off) },
    ];
  }
  if (
    d.type === 'triangle' ||
    d.type === 'pitchfork' ||
    d.type === 'fibext' ||
    d.type === 'sector'
  ) {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : (d.bar1 + d.bar2) / 2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price1 + (d.price2 - d.price1) * 0.4;
    return [
      { part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) },
      { part: 'p2', x: xAt(d.bar2), y: yAt(d.price2) },
      { part: 'p3', x: xAt(b3), y: yAt(p3) },
    ];
  }
  if (d.type === 'barspattern') {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : Math.max(d.bar1, d.bar2) + 2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price2;
    return [
      { part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) },
      { part: 'p2', x: xAt(d.bar2), y: yAt(d.price2) },
      { part: 'p3', x: xAt(b3), y: yAt(p3) },
    ];
  }
  return [
    { part: 'p1', x: xAt(d.bar1), y: yAt(d.price1) },
    { part: 'p2', x: xAt(d.bar2), y: yAt(d.price2) },
  ];
}

export function hitTestDrawings(
  drawings: ChartDrawing[],
  px: number,
  py: number,
  selectedId: string | null,
  xAt: (b: number) => number,
  yAt: (p: number) => number,
  padLeft: number,
  rightEdge: number,
  padTop: number,
  priceBottom: number,
  bars?: OHLCVBar[]
): DrawingHitResult | null {
  // 1. Check anchor handles of selected drawing first
  if (selectedId) {
    const sel = drawings.find((d) => d.id === selectedId);
    if (sel && !sel.locked) {
      const handles = getDrawingHandles(sel, xAt, yAt);
      for (const h of handles) {
        if (Math.hypot(px - h.x, py - h.y) <= 11) {
          return { id: sel.id, part: h.part };
        }
      }
    }
  }

  // 2. Check all drawings top-down
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];

    if (
      !d.locked &&
      d.type !== 'hline' &&
      d.type !== 'hray' &&
      d.type !== 'vline' &&
      d.type !== 'crossline' &&
      d.type !== 'brush' &&
      d.type !== 'highlighter' &&
      d.type !== 'text' &&
      d.type !== 'pricelabel'
    ) {
      const handles = getDrawingHandles(d, xAt, yAt);
      for (const h of handles) {
        if (Math.hypot(px - h.x, py - h.y) <= 9) {
          return { id: d.id, part: h.part };
        }
      }
    }

    const x1 = xAt(d.bar1);
    const y1 = yAt(d.price1);
    const x2 = xAt(d.bar2);
    const y2 = yAt(d.price2);

    if (d.type === 'hline') {
      if (px >= padLeft && px <= rightEdge && Math.abs(py - y1) <= 7) return { id: d.id, part: 'body' };
    } else if (d.type === 'hray') {
      if (px >= x1 - 4 && px <= rightEdge && Math.abs(py - y1) <= 7) return { id: d.id, part: 'body' };
    } else if (d.type === 'vline') {
      if (py >= padTop && py <= priceBottom && Math.abs(px - x1) <= 7) return { id: d.id, part: 'body' };
    } else if (d.type === 'crossline') {
      if (Math.abs(py - y1) <= 7 || Math.abs(px - x1) <= 7) return { id: d.id, part: 'body' };
    } else if (d.type === 'trendline' || d.type === 'arrow') {
      const mode =
        d.extendRight && d.extendLeft
          ? 'both'
          : d.extendRight
            ? 'ray'
            : d.extendLeft
              ? 'left'
              : 'segment';
      if (distToLine(px, py, x1, y1, x2, y2, mode) <= 8) return { id: d.id, part: 'body' };
    } else if (d.type === 'ray') {
      if (distToLine(px, py, x1, y1, x2, y2, 'ray') <= 8) return { id: d.id, part: 'body' };
    } else if (d.type === 'extline') {
      if (distToLine(px, py, x1, y1, x2, y2, 'both') <= 8) return { id: d.id, part: 'body' };
    } else if (
      d.type === 'rect' ||
      d.type === 'pricerange' ||
      d.type === 'daterange' ||
      d.type === 'datepricerange' ||
      d.type === 'frvp'
    ) {
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = d.type === 'daterange' || d.type === 'frvp' ? padTop : Math.min(y1, y2);
      const maxY = d.type === 'daterange' || d.type === 'frvp' ? priceBottom : Math.max(y1, y2);
      if (px >= minX - 5 && px <= maxX + 5 && py >= minY - 5 && py <= maxY + 5) {
        return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'avp') {
      if (Math.abs(px - x1) <= 10 && py >= padTop && py <= priceBottom) {
        return { id: d.id, part: 'body' };
      }
      if (bars && bars.length > 0) {
        const endX = xAt(bars.length - 1);
        const vp = computeVolumeProfile(bars, d.bar1, bars.length - 1, d.profileRows ?? 24, d.valueAreaPct ?? 70);
        if (vp) {
          const histW = Math.max(48, Math.min(180, (endX - x1) * 0.4));
          if (px >= x1 - 4 && px <= x1 + histW && py >= yAt(vp.maxPrice) - 4 && py <= yAt(vp.minPrice) + 4) {
            return { id: d.id, part: 'body' };
          }
          if (px >= x1 && px <= endX && Math.abs(py - yAt(vp.pocPrice)) <= 7) {
            return { id: d.id, part: 'body' };
          }
        }
      }
    } else if (d.type === 'avwap') {
      if (Math.hypot(px - x1, py - y1) <= 10) return { id: d.id, part: 'body' };
      if (bars && bars.length > 0) {
        const pts = computeAnchoredVwap(bars, d.bar1);
        for (let k = 1; k < pts.length; k++) {
          if (
            distToSegment(
              px,
              py,
              xAt(pts[k - 1].bar),
              yAt(pts[k - 1].vwap),
              xAt(pts[k].bar),
              yAt(pts[k].vwap)
            ) <= 9
          ) {
            return { id: d.id, part: 'body' };
          }
        }
      }
    } else if (d.type === 'posforecast') {
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2, minX + 40);
      const minY = Math.min(y1, y2) - 18;
      const maxY = Math.max(y1, y2) + 18;
      if (px >= minX - 4 && px <= maxX + 4 && py >= minY && py <= maxY) {
        return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'ghostfeed') {
      if (distToSegment(px, py, x1, y1, x2, y2) <= 22) {
        return { id: d.id, part: 'body' };
      }
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2) - 24;
      const maxY = Math.max(y1, y2) + 24;
      if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
        return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'barspattern') {
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2) - 14;
      const maxY = Math.max(y1, y2) + 14;
      if (px >= minX - 5 && px <= maxX + 5 && py >= minY && py <= maxY) {
        return { id: d.id, part: 'body' };
      }
      const b3 = typeof d.bar3 === 'number' ? d.bar3 : Math.max(d.bar1, d.bar2) + 2;
      const p3 = typeof d.price3 === 'number' ? d.price3 : d.price2;
      const spanBars =
        d.patternBars && d.patternBars.length > 0
          ? Math.max(0, d.patternBars.length - 1)
          : Math.max(1, Math.round(Math.abs(d.bar2 - d.bar1)));
      const px3 = xAt(b3);
      const px3End = xAt(b3 + spanBars);
      let pyMin = yAt(p3) - 24;
      let pyMax = yAt(p3) + 24;
      if (d.patternBars && d.patternBars.length > 0) {
        let loP = Infinity;
        let hiP = -Infinity;
        for (const pb of d.patternBars) {
          const l = p3 * (1 + pb.l);
          const h = p3 * (1 + pb.h);
          if (l < loP) loP = l;
          if (h > hiP) hiP = h;
        }
        if (Number.isFinite(loP) && Number.isFinite(hiP)) {
          pyMin = Math.min(yAt(loP), yAt(hiP)) - 12;
          pyMax = Math.max(yAt(loP), yAt(hiP)) + 12;
        }
      }
      if (px >= Math.min(px3, px3End) - 5 && px <= Math.max(px3, px3End) + 5 && py >= pyMin && py <= pyMax) {
        return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'sector') {
      const b3 = typeof d.bar3 === 'number' ? d.bar3 : (d.bar1 + d.bar2) / 2;
      const p3 = typeof d.price3 === 'number' ? d.price3 : d.price1;
      const x3 = xAt(b3);
      const y3 = yAt(p3);
      const { radius, startAngle, endAngle, anticlockwise } = getSectorAngles(x1, y1, x2, y2, x3, y3);
      const dist = Math.hypot(px - x1, py - y1);
      if (dist <= radius + 8) {
        const ang = Math.atan2(py - y1, px - x1);
        const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const a = norm(ang);
        const s = norm(startAngle);
        const e = norm(endAngle);
        const inside = anticlockwise
          ? s >= e ? a <= s && a >= e : a <= s || a >= e
          : s <= e ? a >= s && a <= e : a >= s || a <= e;
        if (inside || dist <= 12) return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'ellipse') {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.max(8, Math.abs(x2 - x1) / 2);
      const ry = Math.max(8, Math.abs(y2 - y1) / 2);
      const norm = ((px - cx) * (px - cx)) / (rx * rx) + ((py - cy) * (py - cy)) / (ry * ry);
      if (norm <= 1.2) return { id: d.id, part: 'body' };
    } else if (d.type === 'triangle') {
      const b3 = typeof d.bar3 === 'number' ? d.bar3 : (d.bar1 + d.bar2) / 2;
      const p3 = typeof d.price3 === 'number' ? d.price3 : d.price1;
      const x3 = xAt(b3);
      const y3 = yAt(p3);
      if (
        distToSegment(px, py, x1, y1, x2, y2) <= 9 ||
        distToSegment(px, py, x2, y2, x3, y3) <= 9 ||
        distToSegment(px, py, x3, y3, x1, y1) <= 9
      ) {
        return { id: d.id, part: 'body' };
      }
      // Barycentric interior check
      const d1 = (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
      const d2 = (px - x3) * (y2 - y3) - (x2 - x3) * (py - y3);
      const d3 = (px - x1) * (y3 - y1) - (x3 - x1) * (py - y1);
      const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
      const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(hasNeg && hasPos)) return { id: d.id, part: 'body' };
    } else if (d.type === 'channel') {
      const off = getChannelOffsetPrice(d);
      const y1b = yAt(d.price1 + off);
      const y2b = yAt(d.price2 + off);
      const mode =
        d.extendRight && d.extendLeft
          ? 'both'
          : d.extendRight
            ? 'ray'
            : d.extendLeft
              ? 'left'
              : 'segment';
      if (
        distToLine(px, py, x1, y1, x2, y2, mode) <= 8 ||
        distToLine(px, py, x1, y1b, x2, y2b, mode) <= 8
      ) {
        return { id: d.id, part: 'body' };
      }
      const dx = x2 - x1;
      const minX = d.extendLeft ? padLeft : Math.min(x1, x2);
      const maxX = d.extendRight ? rightEdge : Math.max(x1, x2);
      if (px >= minX && px <= maxX) {
        const t = Math.abs(dx) < 0.0001 ? 0 : (px - x1) / dx;
        const allowT =
          (d.extendLeft || (dx >= 0 ? t >= 0 : t <= 1)) &&
          (d.extendRight || (dx >= 0 ? t <= 1 : t >= 0));
        if (allowT) {
          const topY = Math.min(y1 + (y2 - y1) * t, y1b + (y2b - y1b) * t);
          const botY = Math.max(y1 + (y2 - y1) * t, y1b + (y2b - y1b) * t);
          if (py >= topY && py <= botY) return { id: d.id, part: 'body' };
        }
      }
    } else if (d.type === 'pitchfork') {
      const b3 = typeof d.bar3 === 'number' ? d.bar3 : d.bar2;
      const p3 = typeof d.price3 === 'number' ? d.price3 : d.price2;
      const x3 = xAt(b3);
      const y3 = yAt(p3);
      const midX = (x2 + x3) / 2;
      const midY = (y2 + y3) / 2;
      const dx = midX - x1;
      const dy = midY - y1;
      if (
        distToLine(px, py, x1, y1, midX, midY, 'ray') <= 8 ||
        distToLine(px, py, x2, y2, x2 + dx, y2 + dy, 'ray') <= 8 ||
        distToLine(px, py, x3, y3, x3 + dx, y3 + dy, 'ray') <= 8
      ) {
        return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'fib') {
      const minX = d.extendLeft ? padLeft : Math.min(x1, x2);
      const maxX = d.extendRight ? rightEdge : Math.max(x1, x2, minX + 70);
      const rawLevels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_LEVELS;
      const activeLevels = rawLevels.filter((l) => l.enabled);
      const diff = d.price2 - d.price1;
      if (distToSegment(px, py, x1, y1, x2, y2) <= 8) return { id: d.id, part: 'body' };
      if (px >= minX - 4 && px <= maxX + 4) {
        let minY = Math.min(y1, y2);
        let maxY = Math.max(y1, y2);
        for (const lvl of activeLevels) {
          const p = d.reverse ? d.price1 + diff * lvl.level : d.price2 - diff * lvl.level;
          const ly = yAt(p);
          if (Math.abs(py - ly) <= 7) return { id: d.id, part: 'body' };
          if (ly < minY) minY = ly;
          if (ly > maxY) maxY = ly;
        }
        if (d.backgroundFill !== false && py >= minY - 6 && py <= maxY + 6) {
          return { id: d.id, part: 'body' };
        }
      }
    } else if (d.type === 'fibext') {
      const b3 = typeof d.bar3 === 'number' ? d.bar3 : d.bar2;
      const p3 = typeof d.price3 === 'number' ? d.price3 : d.price2;
      const x3 = xAt(b3);
      const y3 = yAt(p3);
      if (
        distToSegment(px, py, x1, y1, x2, y2) <= 8 ||
        distToSegment(px, py, x2, y2, x3, y3) <= 8
      ) {
        return { id: d.id, part: 'body' };
      }
      const minX = d.extendLeft ? padLeft : Math.min(x2, x3);
      const maxX = d.extendRight ? rightEdge : Math.max(x2, x3, minX + 110);
      const rawLevels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_EXT_LEVELS;
      const activeLevels = rawLevels.filter((l) => l.enabled);
      const impulse = d.price2 - d.price1;
      if (px >= minX - 4 && px <= maxX + 4) {
        let minY = Math.min(y1, y2, y3);
        let maxY = Math.max(y1, y2, y3);
        for (const lvl of activeLevels) {
          const p = d.reverse ? p3 - impulse * lvl.level : p3 + impulse * lvl.level;
          const ly = yAt(p);
          if (Math.abs(py - ly) <= 7) return { id: d.id, part: 'body' };
          if (ly < minY) minY = ly;
          if (ly > maxY) maxY = ly;
        }
        if (d.backgroundFill !== false && py >= minY - 6 && py <= maxY + 6) {
          return { id: d.id, part: 'body' };
        }
      }
    } else if (d.type === 'longpos' || d.type === 'shortpos') {
      const stop = getStopPrice(d);
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2, minX + 70);
      const ys = [y1, y2, yAt(stop)];
      if (px >= minX && px <= maxX && py >= Math.min(...ys) - 4 && py <= Math.max(...ys) + 4) {
        return { id: d.id, part: 'body' };
      }
    } else if ((d.type === 'brush' || d.type === 'highlighter' || d.type === 'path') && d.points && d.points.length > 0) {
      for (let k = 1; k < d.points.length; k++) {
        const a = d.points[k - 1];
        const b = d.points[k];
        if (distToSegment(px, py, xAt(a.bar), yAt(a.price), xAt(b.bar), yAt(b.price)) <= (d.type === 'highlighter' ? 14 : 9)) {
          return { id: d.id, part: 'body' };
        }
      }
    } else if (d.type === 'text') {
      const raw = d.text || 'Note';
      const lines = raw.split('\n');
      const fs = d.fontSize ?? 12;
      const maxLen = lines.reduce((m, s) => Math.max(m, s.length), 4);
      const textW = Math.max(58, maxLen * fs * 0.62 + 18);
      const textH = Math.max(24, lines.length * (fs * 1.35) + 10);
      if (px >= x1 - 4 && px <= x1 + textW && py >= y1 - textH / 2 - 3 && py <= y1 + textH / 2 + 3) {
        return { id: d.id, part: 'body' };
      }
    } else if (d.type === 'pricelabel') {
      const txtLen = Math.max(5, Math.abs(d.price1) >= 1000 ? 10 : 7);
      const boxW = Math.max(66, txtLen * 7.2 + 28);
      if (px >= x1 - 4 && px <= x1 + boxW && py >= y1 - 12 && py <= y1 + 12) {
        return { id: d.id, part: 'body' };
      }
    }
  }
  return null;
}

export function renderDrawingItem(d: ChartDrawing, rc: DrawingRenderContext) {
  const {
    ctx,
    isDark,
    w,
    h,
    padLeft,
    padRight,
    padTop,
    priceH,
    xAt,
    yAt,
    formatPrice,
    formatBarDate,
    isSelected,
    isHovered,
    isDraft,
    bars,
  } = rc;

  const rightEdge = w - padRight;
  const priceBottom = padTop + priceH;
  const lineWidth = d.lineWidth ?? (isSelected ? 2.2 : 1.8);
  const fillAlpha = d.fillOpacity ?? 0.14;
  const dash = getLineDash(d.lineStyle);

  ctx.save();
  if (isDraft) ctx.globalAlpha = 0.85;

  const x1 = xAt(d.bar1);
  const y1 = yAt(d.price1);
  const x2 = xAt(d.bar2);
  const y2 = yAt(d.price2);

  if (d.type === 'hline' || d.type === 'hray') {
    const y = Math.round(y1) + 0.5;
    if (y >= padTop - 2 && y <= priceBottom + 2) {
      const startX = d.type === 'hray' ? Math.max(padLeft, x1) : padLeft;
      if (startX <= rightEdge) {
        ctx.strokeStyle = d.color;
        ctx.lineWidth = isSelected || isHovered ? Math.max(2, lineWidth) : lineWidth;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(rightEdge, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Price pill on Y-axis
      ctx.fillStyle = d.color;
      ctx.fillRect(rightEdge + 1, y - 9, padRight - 2, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(d.price1), rightEdge + 6, y);

      if (d.type === 'hray') {
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(x1, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (d.type === 'vline') {
    const x = Math.round(x1) + 0.5;
    if (x >= padLeft && x <= rightEdge) {
      ctx.strokeStyle = d.color;
      ctx.lineWidth = isSelected || isHovered ? Math.max(2, lineWidth) : lineWidth;
      ctx.setLineDash(dash.length ? dash : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, h - 26);
      ctx.stroke();
      ctx.setLineDash([]);

      const lbl = formatBarDate(d.bar1);
      ctx.font = '10px "JetBrains Mono", monospace';
      const dw = Math.max(66, ctx.measureText(lbl).width + 10);
      const bx = Math.max(padLeft, Math.min(rightEdge - dw, x - dw / 2));
      ctx.fillStyle = d.color;
      ctx.fillRect(bx, h - 25, dw, 22);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, bx + dw / 2, h - 14);
    }
  } else if (d.type === 'crossline') {
    const x = Math.round(x1) + 0.5;
    const y = Math.round(y1) + 0.5;
    const drawY = y >= padTop - 2 && y <= priceBottom + 2;
    const drawX = x >= padLeft && x <= rightEdge;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = isSelected || isHovered ? Math.max(2, lineWidth) : lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    if (drawY) {
      ctx.moveTo(padLeft, y);
      ctx.lineTo(rightEdge, y);
    }
    if (drawX) {
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, h - 26);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    if (drawY) {
      // Y pill
      ctx.fillStyle = d.color;
      ctx.fillRect(rightEdge + 1, y - 9, padRight - 2, 18);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPrice(d.price1), rightEdge + 6, y);
    }

    if (drawX) {
      // X pill
      const lbl = formatBarDate(d.bar1);
      const dw = Math.max(66, ctx.measureText(lbl).width + 10);
      const bx = Math.max(padLeft, Math.min(rightEdge - dw, x - dw / 2));
      ctx.fillStyle = d.color;
      ctx.fillRect(bx, h - 25, dw, 22);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, bx + dw / 2, h - 14);
    }
  } else if (d.type === 'trendline' || d.type === 'ray' || d.type === 'extline' || d.type === 'arrow') {
    let tx1 = x1;
    let ty1 = y1;
    let tx2 = x2;
    let ty2 = y2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      const scale = Math.max(w, h) * 2.5;
      const ux = dx / len;
      const uy = dy / len;
      const extL = d.type === 'extline' || Boolean(d.extendLeft);
      const extR = d.type === 'extline' || d.type === 'ray' || Boolean(d.extendRight);
      if (extL) {
        tx1 = x1 - ux * scale;
        ty1 = y1 - uy * scale;
      }
      if (extR) {
        tx2 = x2 + ux * scale;
        ty2 = y2 + uy * scale;
      }
    }
    ctx.strokeStyle = d.color;
    ctx.lineWidth = isHovered && !isSelected ? lineWidth + 0.6 : lineWidth;
    ctx.setLineDash(dash);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx1, ty1);
    ctx.lineTo(tx2, ty2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (d.type === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = 10 + lineWidth * 1.2;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }

    if (d.showStats !== false && (isSelected || isDraft)) {
      const pct = d.price1 !== 0 ? ((d.price2 - d.price1) / d.price1) * 100 : 0;
      const barsDelta = Math.round(d.bar2 - d.bar1);
      const txt = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% · ${barsDelta >= 0 ? '+' : ''}${barsDelta} bars`;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 - 14;
      ctx.font = '10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(txt).width + 10;
      ctx.fillStyle = isDark ? 'rgba(30,34,45,0.92)' : 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1;
      ctx.fillRect(mx - tw / 2, my - 9, tw, 18);
      ctx.strokeRect(mx - tw / 2, my - 9, tw, 18);
      ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, mx, my);
    }
  } else if (d.type === 'rect') {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    ctx.fillStyle = hexToRgba(d.color, fillAlpha);
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = d.color;
    ctx.lineWidth = isHovered && !isSelected ? lineWidth + 0.5 : lineWidth;
    ctx.setLineDash(dash);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.setLineDash([]);

    if ((isSelected || isDraft) && rw > 36 && rh > 20) {
      const topP = Math.max(d.price1, d.price2);
      const botP = Math.min(d.price1, d.price2);
      const pct = botP > 0 ? ((topP - botP) / botP) * 100 : 0;
      ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${formatPrice(botP)} – ${formatPrice(topP)} (${pct.toFixed(2)}%)`, rx + 6, ry + 5);
    }
  } else if (d.type === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(4, Math.abs(x2 - x1) / 2);
    const ry = Math.max(4, Math.abs(y2 - y1) / 2);
    ctx.fillStyle = hexToRgba(d.color, fillAlpha);
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (d.type === 'triangle') {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : (d.bar1 + d.bar2) / 2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price1;
    const x3 = xAt(b3);
    const y3 = yAt(p3);
    ctx.fillStyle = hexToRgba(d.color, fillAlpha);
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (d.type === 'pricerange' || d.type === 'daterange') {
    const diff = d.price2 - d.price1;
    const pct = d.price1 !== 0 ? (diff / d.price1) * 100 : 0;
    const barsDiff = Math.round(d.bar2 - d.bar1);
    const up = d.type === 'daterange' ? true : diff >= 0;
    const col = d.type === 'daterange' ? d.color : up ? '#089981' : '#f23645';
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    const topY = d.type === 'daterange' ? padTop : Math.min(y1, y2);
    const botY = d.type === 'daterange' ? priceBottom : Math.max(y1, y2);

    ctx.fillStyle = hexToRgba(col, fillAlpha);
    ctx.fillRect(leftX, topY, Math.max(1, rightX - leftX), Math.max(1, botY - topY));
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1, lineWidth * 0.75);
    ctx.setLineDash(dash.length ? dash : [4, 3]);
    ctx.strokeRect(leftX, topY, Math.max(1, rightX - leftX), Math.max(1, botY - topY));
    ctx.setLineDash([]);

    let durText = '';
    if (d.type === 'daterange' && bars && bars.length > 0) {
      const i1 = Math.max(0, Math.min(bars.length - 1, Math.round(d.bar1)));
      const i2 = Math.max(0, Math.min(bars.length - 1, Math.round(d.bar2)));
      const dt = Math.abs(bars[i2].time - bars[i1].time);
      if (dt > 0) durText = `, ${formatDuration(dt)}`;
    }
    const label =
      d.type === 'daterange'
        ? `${Math.abs(barsDiff)} bars${durText} · ${formatBarDate(d.bar1)} → ${formatBarDate(d.bar2)}`
        : `${diff >= 0 ? '+' : ''}${formatPrice(diff)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    const lw = ctx.measureText(label).width + 14;
    const mx = (leftX + rightX) / 2;
    const ly = d.type === 'daterange' ? padTop + 26 : Math.max(padTop + 14, topY - 12);
    ctx.fillStyle = col;
    ctx.fillRect(mx - lw / 2, ly - 10, lw, 20);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, ly);
  } else if (d.type === 'datepricerange') {
    const diff = d.price2 - d.price1;
    const pct = d.price1 !== 0 ? (diff / d.price1) * 100 : 0;
    const barsDiff = Math.round(d.bar2 - d.bar1);
    const up = diff >= 0;
    const col = up ? '#089981' : '#f23645';
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    const topY = Math.min(y1, y2);
    const botY = Math.max(y1, y2);
    const rw = Math.max(1, rightX - leftX);
    const rh = Math.max(1, botY - topY);

    ctx.fillStyle = hexToRgba(col, fillAlpha);
    ctx.fillRect(leftX, topY, rw, rh);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1, lineWidth * 0.75);
    ctx.setLineDash(dash);
    ctx.strokeRect(leftX, topY, rw, rh);
    ctx.setLineDash([]);

    // Internal vertical arrow (price direction) & horizontal arrow (time direction)
    const mx = (leftX + rightX) / 2;
    const my = (topY + botY) / 2;
    ctx.strokeStyle = hexToRgba(col, 0.9);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx, y1);
    ctx.lineTo(mx, y2);
    ctx.moveTo(x1, my);
    ctx.lineTo(x2, my);
    ctx.stroke();

    // Arrowhead on vertical line
    const vDir = y2 <= y1 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(mx, y2);
    ctx.lineTo(mx - 4, y2 - vDir * 6);
    ctx.moveTo(mx, y2);
    ctx.lineTo(mx + 4, y2 - vDir * 6);
    // Arrowhead on horizontal line
    const hDir = x2 >= x1 ? 1 : -1;
    ctx.moveTo(x2, my);
    ctx.lineTo(x2 - hDir * 6, my - 4);
    ctx.moveTo(x2, my);
    ctx.lineTo(x2 - hDir * 6, my + 4);
    ctx.stroke();

    // Compute time duration from bars if available
    let durText = '';
    if (bars && bars.length > 0) {
      const i1 = Math.max(0, Math.min(bars.length - 1, Math.round(d.bar1)));
      const i2 = Math.max(0, Math.min(bars.length - 1, Math.round(d.bar2)));
      const dt = Math.abs(bars[i2].time - bars[i1].time);
      if (dt > 0) durText = `, ${formatDuration(dt)}`;
    }
    const line1 = `${diff >= 0 ? '+' : ''}${formatPrice(diff)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
    const line2 = `${Math.abs(barsDiff)} bars${durText}`;
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    const lw = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 16;
    const bh = 32;
    const by = up ? Math.max(padTop + 6, topY - bh - 6) : Math.min(priceBottom - bh - 6, botY + 6);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(mx - lw / 2, by, lw, bh, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(line1, mx, by + 10);
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(line2, mx, by + 23);
  } else if (d.type === 'posforecast') {
    const up = d.price2 >= d.price1;
    const col = d.color || (up ? '#089981' : '#f23645');
    const diff = d.price2 - d.price1;
    const pct = d.price1 !== 0 ? (diff / d.price1) * 100 : 0;
    const barsDiff = Math.round(d.bar2 - d.bar1);
    const halfSpread = Math.max(14, Math.abs(y2 - y1) * 0.24);

    // Expanding forecast cone
    ctx.fillStyle = hexToRgba(col, fillAlpha);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2 - halfSpread);
    ctx.lineTo(x2, y2 + halfSpread);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hexToRgba(col, 0.5);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2 - halfSpread);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2 + halfSpread);
    // Vertical entry and target guides
    ctx.moveTo(x1, y1 - 16);
    ctx.lineTo(x1, y1 + 16);
    ctx.moveTo(x2, y2 - halfSpread);
    ctx.lineTo(x2, y2 + halfSpread);
    ctx.stroke();
    ctx.setLineDash([]);

    // Center forecast vector + arrowhead
    ctx.strokeStyle = col;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const ang = Math.atan2(y2 - y1, x2 - x1);
    const head = 9 + lineWidth;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
    ctx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
    ctx.closePath();
    ctx.fill();

    // Forecast label badge
    const lbl = `${up ? 'BULLISH' : 'BEARISH'} · ${formatPrice(d.price2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${Math.abs(barsDiff)}b`;
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    const lw = ctx.measureText(lbl).width + 14;
    const ly = up ? Math.max(padTop + 12, y2 - halfSpread - 12) : Math.min(priceBottom - 12, y2 + halfSpread + 12);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(x2 - lw / 2, ly - 10, lw, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, x2, ly);
  } else if (d.type === 'ghostfeed') {
    const candles = generateGhostCandles(d.id, d.bar1, d.price1, d.bar2, d.price2);
    const col = d.color || '#2962ff';

    // Subtle centerline guide
    ctx.strokeStyle = hexToRgba(col, 0.4);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    const stepPx = Math.abs(x2 - x1) / Math.max(1, candles.length);
    const bodyW = Math.max(2, Math.min(9, stepPx * 0.62));

    for (const c of candles) {
      const cx = xAt(c.bar);
      const yo = yAt(c.o);
      const yh = yAt(c.h);
      const yl = yAt(c.l);
      const yc = yAt(c.c);
      const bull = c.c >= c.o;
      const cCol = bull ? '#089981' : '#f23645';

      ctx.strokeStyle = hexToRgba(cCol, 0.58);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, yh);
      ctx.lineTo(cx, yl);
      ctx.stroke();

      ctx.fillStyle = hexToRgba(cCol, 0.36);
      ctx.strokeStyle = hexToRgba(cCol, 0.72);
      const top = Math.min(yo, yc);
      const bh = Math.max(1.5, Math.abs(yc - yo));
      ctx.fillRect(cx - bodyW / 2, top, bodyW, bh);
      ctx.strokeRect(cx - bodyW / 2, top, bodyW, bh);
    }

    // Anchor end dots
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x1, y1, 3, 0, Math.PI * 2);
    ctx.arc(x2, y2, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (d.type === 'barspattern') {
    const startB = Math.min(d.bar1, d.bar2);
    const endB = Math.max(d.bar1, d.bar2);
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2);
    const topY = Math.min(y1, y2);
    const botY = Math.max(y1, y2);

    // Highlight source range
    ctx.fillStyle = hexToRgba(d.color, 0.08);
    ctx.fillRect(leftX, topY, Math.max(1, rightX - leftX), Math.max(1, botY - topY));
    ctx.strokeStyle = hexToRgba(d.color, 0.55);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(leftX, topY, Math.max(1, rightX - leftX), Math.max(1, botY - topY));
    ctx.setLineDash([]);

    // Resolve normalized pattern bars from snapshot or live slice
    const pat =
      d.patternBars && d.patternBars.length > 0
        ? d.patternBars
        : bars && bars.length > 0
          ? capturePatternSnapshot(bars, startB, endB)
          : [];

    if (pat.length > 0) {
      const destBar = typeof d.bar3 === 'number' ? d.bar3 : Math.round(endB) + 2;
      const destPrice = typeof d.price3 === 'number' ? d.price3 : d.price2;
      const barPx = Math.max(2, Math.abs(xAt(destBar + 1) - xAt(destBar)));
      const bodyW = Math.max(2, Math.min(10, barPx * 0.65));

      // Connector dashed line from source end to projected start
      const projX0 = xAt(destBar);
      const projY0 = yAt(destPrice);
      ctx.strokeStyle = hexToRgba(d.color, 0.45);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(rightX, y2);
      ctx.lineTo(projX0, projY0);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < pat.length; i++) {
        const pb = pat[i];
        const cx = xAt(destBar + i);
        const o = destPrice * (1 + pb.o);
        const hVal = destPrice * (1 + pb.h);
        const lVal = destPrice * (1 + pb.l);
        const c = destPrice * (1 + pb.c);
        const bull = c >= o;
        const cCol = bull ? '#089981' : '#f23645';
        const yo = yAt(o);
        const yc = yAt(c);

        ctx.strokeStyle = hexToRgba(cCol, 0.65);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, yAt(hVal));
        ctx.lineTo(cx, yAt(lVal));
        ctx.stroke();

        ctx.fillStyle = hexToRgba(cCol, 0.35);
        ctx.strokeStyle = hexToRgba(cCol, 0.78);
        ctx.fillRect(cx - bodyW / 2, Math.min(yo, yc), bodyW, Math.max(1.5, Math.abs(yc - yo)));
        ctx.strokeRect(cx - bodyW / 2, Math.min(yo, yc), bodyW, Math.max(1.5, Math.abs(yc - yo)));
      }
      // Subtle label above projected pattern
      if (isSelected || isHovered || isDraft) {
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.fillStyle = d.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`Pattern (${pat.length} bars)`, projX0, projY0 - 14);
      }
    }
  } else if (d.type === 'sector') {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : (d.bar1 + d.bar2) / 2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price1;
    const x3 = xAt(b3);
    const y3 = yAt(p3);
    const { radius, startAngle, endAngle, anticlockwise, deg } = getSectorAngles(x1, y1, x2, y2, x3, y3);

    ctx.fillStyle = hexToRgba(d.color, fillAlpha);
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.arc(x1, y1, radius, startAngle, endAngle, anticlockwise);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    if (isSelected || isDraft || isHovered) {
      const midAng = startAngle + (endAngle - startAngle) / 2;
      const lx = x1 + Math.cos(midAng) * Math.min(radius * 0.55, 64);
      const ly = y1 + Math.sin(midAng) * Math.min(radius * 0.55, 64);
      const txt = `${deg.toFixed(1)}°`;
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(txt).width + 10;
      ctx.fillStyle = isDark ? 'rgba(30,34,45,0.92)' : 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1;
      ctx.fillRect(lx - tw / 2, ly - 9, tw, 18);
      ctx.strokeRect(lx - tw / 2, ly - 9, tw, 18);
      ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, lx, ly);
    }
  } else if (d.type === 'avwap') {
    const col = d.color || '#2962ff';
    if (bars && bars.length > 0) {
      const pts = computeAnchoredVwap(bars, d.bar1);
      if (pts.length > 0) {
        const showBands = Boolean(d.showVwapBands);
        if (showBands && pts.length > 1) {
          // ±1σ shaded band
          ctx.fillStyle = hexToRgba(col, 0.09);
          ctx.beginPath();
          ctx.moveTo(xAt(pts[0].bar), yAt(pts[0].vwap + pts[0].std));
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(xAt(pts[i].bar), yAt(pts[i].vwap + pts[i].std));
          }
          for (let i = pts.length - 1; i >= 0; i--) {
            ctx.lineTo(xAt(pts[i].bar), yAt(pts[i].vwap - pts[i].std));
          }
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = hexToRgba(col, 0.5);
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(xAt(pts[0].bar), yAt(pts[0].vwap + pts[0].std));
          for (let i = 1; i < pts.length; i++) ctx.lineTo(xAt(pts[i].bar), yAt(pts[i].vwap + pts[i].std));
          ctx.moveTo(xAt(pts[0].bar), yAt(pts[0].vwap - pts[0].std));
          for (let i = 1; i < pts.length; i++) ctx.lineTo(xAt(pts[i].bar), yAt(pts[i].vwap - pts[i].std));
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Main Anchored VWAP line
        ctx.strokeStyle = col;
        ctx.lineWidth = isSelected || isHovered ? Math.max(2.2, lineWidth) : lineWidth;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(xAt(pts[0].bar), yAt(pts[0].vwap));
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(xAt(pts[i].bar), yAt(pts[i].vwap));
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Anchor point ring
        const startX = xAt(pts[0].bar);
        const startY = yAt(pts[0].vwap);
        ctx.fillStyle = isDark ? '#141416' : '#ffffff';
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(startX, startY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Compact end label
        if (d.showStats !== false) {
          const last = pts[pts.length - 1];
          const lx = Math.min(rightEdge - 4, xAt(last.bar) + 6);
          const ly = yAt(last.vwap);
          const txt = `AVWAP ${formatPrice(last.vwap)}`;
          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(txt).width + 10;
          const bx = Math.max(padLeft + 2, Math.min(rightEdge - tw - 2, lx));
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.roundRect(bx, ly - 9, tw, 18, 3);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(txt, bx + tw / 2, ly);
        }
      }
    }
  } else if (d.type === 'frvp' || d.type === 'avp') {
    const isAnchored = d.type === 'avp';
    const col = d.color || '#2962ff';
    if (bars && bars.length > 0) {
      const endBar = isAnchored ? bars.length - 1 : d.bar2;
      const vp = computeVolumeProfile(
        bars,
        d.bar1,
        endBar,
        d.profileRows ?? 24,
        d.valueAreaPct ?? 70
      );
      if (vp) {
        const leftX = xAt(vp.startIdx);
        const rightX = xAt(vp.endIdx);
        const spanW = Math.max(12, rightX - leftX);
        const maxBarW = Math.max(36, Math.min(200, spanW * 0.42));
        const showVA = d.showValueArea !== false;

        // Subtle vertical range boundary box
        const topY = yAt(vp.maxPrice);
        const botY = yAt(vp.minPrice);
        ctx.fillStyle = hexToRgba(col, 0.04);
        ctx.fillRect(leftX, topY, spanW, Math.max(1, botY - topY));

        ctx.strokeStyle = hexToRgba(col, isSelected || isHovered ? 0.75 : 0.35);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(leftX, padTop);
        ctx.lineTo(leftX, priceBottom);
        if (!isAnchored) {
          ctx.moveTo(rightX, padTop);
          ctx.lineTo(rightX, priceBottom);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Up/Down horizontal volume histogram bars
        for (const bin of vp.bins) {
          const yTop = yAt(bin.high);
          const yBot = yAt(bin.low);
          const bh = Math.max(1.2, Math.abs(yBot - yTop) - 0.8);
          const yDraw = Math.min(yTop, yBot) + 0.4;
          const upW = (bin.upVol / vp.maxBinVol) * maxBarW;
          const downW = (bin.downVol / vp.maxBinVol) * maxBarW;
          const alpha = !showVA || bin.inValueArea ? 0.68 : 0.28;

          if (upW > 0.3) {
            ctx.fillStyle = `rgba(38,166,154,${alpha})`;
            ctx.fillRect(leftX, yDraw, upW, bh);
          }
          if (downW > 0.3) {
            ctx.fillStyle = `rgba(239,83,80,${alpha})`;
            ctx.fillRect(leftX + upW, yDraw, downW, bh);
          }
        }

        // Value Area High & Low dashed lines
        if (showVA) {
          const yVah = yAt(vp.vahPrice);
          const yVal = yAt(vp.valPrice);
          ctx.strokeStyle = hexToRgba(col, 0.65);
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(leftX, yVah);
          ctx.lineTo(rightX, yVah);
          ctx.moveTo(leftX, yVal);
          ctx.lineTo(rightX, yVal);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Point of Control (POC) prominent line
        const yPoc = Math.round(yAt(vp.pocPrice)) + 0.5;
        ctx.strokeStyle = '#f23645';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(leftX, yPoc);
        ctx.lineTo(rightX, yPoc);
        ctx.stroke();

        // Compact POC badge
        const pocTxt = `POC ${formatPrice(vp.pocPrice)}`;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(pocTxt).width + 10;
        const bx = Math.max(leftX + 4, Math.min(rightEdge - tw - 2, rightX - tw - 4));
        ctx.fillStyle = '#f23645';
        ctx.beginPath();
        ctx.roundRect(bx, yPoc - 18, tw, 16, 3);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pocTxt, bx + tw / 2, yPoc - 10);
      }
    }
  } else if (d.type === 'channel') {
    const off = getChannelOffsetPrice(d);
    const y1b = yAt(d.price1 + off);
    const dyOff = y1b - y1;
    let tx1 = x1;
    let ty1 = y1;
    let tx2 = x2;
    let ty2 = y2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      const scale = Math.max(w, h) * 2.5;
      if (d.extendLeft) {
        tx1 = x1 - (dx / len) * scale;
        ty1 = y1 - (dy / len) * scale;
      }
      if (d.extendRight) {
        tx2 = x2 + (dx / len) * scale;
        ty2 = y2 + (dy / len) * scale;
      }
    }
    const ty1b = ty1 + dyOff;
    const ty2b = ty2 + dyOff;
    ctx.fillStyle = hexToRgba(d.color, fillAlpha * 0.85);
    ctx.beginPath();
    ctx.moveTo(tx1, ty1);
    ctx.lineTo(tx2, ty2);
    ctx.lineTo(tx2, ty2b);
    ctx.lineTo(tx1, ty1b);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(tx1, ty1);
    ctx.lineTo(tx2, ty2);
    ctx.moveTo(tx1, ty1b);
    ctx.lineTo(tx2, ty2b);
    ctx.stroke();

    ctx.setLineDash([4, 4]);
    ctx.lineWidth = Math.max(1, lineWidth * 0.7);
    ctx.beginPath();
    ctx.moveTo(tx1, (ty1 + ty1b) / 2);
    ctx.lineTo(tx2, (ty2 + ty2b) / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (d.showStats !== false && (isSelected || isDraft)) {
      const pct = d.price1 !== 0 ? ((d.price2 - d.price1) / d.price1) * 100 : 0;
      const barsDelta = Math.round(d.bar2 - d.bar1);
      const txt = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% · ${barsDelta >= 0 ? '+' : ''}${barsDelta} bars · W ${formatPrice(Math.abs(off))}`;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 + dyOff / 2;
      ctx.font = '10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(txt).width + 10;
      ctx.fillStyle = isDark ? 'rgba(30,34,45,0.92)' : 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1;
      ctx.fillRect(mx - tw / 2, my - 9, tw, 18);
      ctx.strokeRect(mx - tw / 2, my - 9, tw, 18);
      ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, mx, my);
    }
  } else if (d.type === 'pitchfork') {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : d.bar2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price2 + Math.abs(d.price2 - d.price1) * 0.4;
    const x3 = xAt(b3);
    const y3 = yAt(p3);
    const midX = (x2 + x3) / 2;
    const midY = (y2 + y3) / 2;
    const dx = midX - x1;
    const dy = midY - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ext = Math.max(w, h) * 1.8;
    const ux = dx / len;
    const uy = dy / len;

    // Translucent pitchfork channel
    ctx.fillStyle = hexToRgba(d.color, fillAlpha * 0.55);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 + ux * ext, y2 + uy * ext);
    ctx.lineTo(x3 + ux * ext, y3 + uy * ext);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fill();

    // Tines & median
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + ux * ext, y1 + uy * ext);
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 + ux * ext, y2 + uy * ext);
    ctx.moveTo(x3, y3);
    ctx.lineTo(x3 + ux * ext, y3 + uy * ext);
    ctx.moveTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  } else if (d.type === 'fib') {
    const rawLevels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_LEVELS;
    const activeLevels = rawLevels.filter((l) => l.enabled);
    const sortedLevels = [...activeLevels].sort((a, b) => a.level - b.level);
    const leftX = d.extendLeft ? padLeft : Math.min(x1, x2);
    const rightX = d.extendRight ? rightEdge : Math.max(x1, x2, leftX + 70);
    const diff = d.price2 - d.price1;
    const fibFillAlpha = d.fillOpacity ?? 0.08;
    const oneColor = Boolean(d.useOneColor);
    const fs = d.fontSize ?? 10;
    const alignH = d.labelsAlignH ?? 'left';
    const alignV = d.labelsAlignV ?? 'top';
    const levelsFormat = d.levelsFormat ?? 'values';

    // Background shading between consecutive active levels if backgroundFill !== false
    if (d.backgroundFill !== false && fibFillAlpha > 0 && sortedLevels.length >= 2) {
      for (let k = 0; k < sortedLevels.length - 1; k++) {
        const lvlA = sortedLevels[k];
        const lvlB = sortedLevels[k + 1];
        const pA = d.reverse ? d.price1 + diff * lvlA.level : d.price2 - diff * lvlA.level;
        const pB = d.reverse ? d.price1 + diff * lvlB.level : d.price2 - diff * lvlB.level;
        const ya = yAt(pA);
        const yb = yAt(pB);
        const col = oneColor ? d.color : (lvlA.color ?? d.color);
        ctx.fillStyle = hexToRgba(col, fibFillAlpha);
        ctx.fillRect(leftX, Math.min(ya, yb), Math.max(1, rightX - leftX), Math.max(1, Math.abs(yb - ya)));
      }
    }

    if (d.showTrendLine !== false) {
      ctx.save();
      ctx.setLineDash(getLineDash(d.trendLineStyle ?? 'dashed'));
      ctx.strokeStyle =
        d.trendLineColor || (isDark ? 'rgba(209,212,220,0.45)' : 'rgba(19,23,34,0.35)');
      ctx.lineWidth = d.trendLineWidth ?? 1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    }

    const showPrices = d.showPrices !== false;
    const showLevels = d.showLevels !== false;

    for (const lvl of activeLevels) {
      const p = d.reverse ? d.price1 + diff * lvl.level : d.price2 - diff * lvl.level;
      const y = Math.round(yAt(p)) + 0.5;
      if (y < padTop - 20 || y > priceBottom + 20) continue;
      const col = oneColor ? d.color : (lvl.color ?? d.color);
      const isGolden = Math.abs(lvl.level - 0.618) < 0.001 || Math.abs(lvl.level - 0.5) < 0.001 || Math.abs(lvl.level - 0.382) < 0.001;
      ctx.strokeStyle = col;
      ctx.lineWidth = isGolden ? Math.max(1.4, lineWidth) : lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(leftX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const lblParts: string[] = [];
      if (showLevels) {
        lblParts.push(
          levelsFormat === 'percent'
            ? `${Number((lvl.level * 100).toFixed(2))}%`
            : lvl.level.toString()
        );
      }
      if (showPrices) lblParts.push(`(${formatPrice(p)})`);
      if (lblParts.length > 0) {
        const text = lblParts.join(' ');
        ctx.font = `${isGolden ? 'bold ' : ''}${fs}px "JetBrains Mono", monospace`;
        const textX =
          alignH === 'right' ? rightX - 4 : alignH === 'center' ? (leftX + rightX) / 2 : leftX + 4;
        const textY = alignV === 'bottom' ? y + 3 : alignV === 'middle' ? y : y - 2;
        ctx.textAlign = alignH;
        ctx.textBaseline = alignV === 'bottom' ? 'top' : alignV === 'middle' ? 'middle' : 'bottom';
        if (alignV === 'middle') {
          const tw = ctx.measureText(text).width + 6;
          const bx =
            alignH === 'right' ? textX - tw + 3 : alignH === 'center' ? textX - tw / 2 : textX - 3;
          ctx.fillStyle = isDark ? 'rgba(19,23,34,0.85)' : 'rgba(255,255,255,0.88)';
          ctx.fillRect(bx, y - fs * 0.65, tw, fs * 1.3);
        }
        ctx.fillStyle = oneColor ? d.color : (isDark ? '#d1d4dc' : '#131722');
        ctx.fillText(text, textX, textY);
      }
    }
  } else if (d.type === 'fibext') {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : d.bar2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price2;
    const x3 = xAt(b3);
    const y3 = yAt(p3);
    const impulse = d.price2 - d.price1;
    const leftX = d.extendLeft ? padLeft : Math.min(x2, x3);
    const rightX = d.extendRight ? rightEdge : Math.max(x2, x3, leftX + 110);
    const rawLevels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_EXT_LEVELS;
    const activeLevels = rawLevels.filter((l) => l.enabled);
    const sortedLevels = [...activeLevels].sort((a, b) => a.level - b.level);
    const fibFillAlpha = d.fillOpacity ?? 0.07;
    const oneColor = Boolean(d.useOneColor);
    const fs = d.fontSize ?? 10;
    const alignH = d.labelsAlignH ?? 'left';
    const alignV = d.labelsAlignV ?? 'top';
    const levelsFormat = d.levelsFormat ?? 'values';

    // Trend A->B->C guide
    if (d.showTrendLine !== false) {
      ctx.save();
      ctx.strokeStyle =
        d.trendLineColor || (isDark ? 'rgba(209,212,220,0.45)' : 'rgba(19,23,34,0.35)');
      ctx.setLineDash(getLineDash(d.trendLineStyle ?? 'dashed'));
      ctx.lineWidth = d.trendLineWidth ?? 1.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();
      ctx.restore();
    }

    if (d.backgroundFill !== false && fibFillAlpha > 0 && sortedLevels.length >= 2) {
      for (let k = 0; k < sortedLevels.length - 1; k++) {
        const lvlA = sortedLevels[k];
        const lvlB = sortedLevels[k + 1];
        const pA = d.reverse ? p3 - impulse * lvlA.level : p3 + impulse * lvlA.level;
        const pB = d.reverse ? p3 - impulse * lvlB.level : p3 + impulse * lvlB.level;
        const ya = yAt(pA);
        const yb = yAt(pB);
        const col = oneColor ? d.color : (lvlA.color ?? d.color);
        ctx.fillStyle = hexToRgba(col, fibFillAlpha);
        ctx.fillRect(leftX, Math.min(ya, yb), Math.max(1, rightX - leftX), Math.max(1, Math.abs(yb - ya)));
      }
    }

    const showPrices = d.showPrices !== false;
    const showLevels = d.showLevels !== false;

    for (const lvl of activeLevels) {
      const p = d.reverse ? p3 - impulse * lvl.level : p3 + impulse * lvl.level;
      const y = Math.round(yAt(p)) + 0.5;
      if (y < padTop - 20 || y > priceBottom + 20) continue;
      const key = Math.abs(lvl.level - 1) < 0.001 || Math.abs(lvl.level - 1.618) < 0.001 || Math.abs(lvl.level - 0.618) < 0.001;
      const col = oneColor ? d.color : (lvl.color ?? d.color);
      ctx.strokeStyle = col;
      ctx.lineWidth = key ? Math.max(1.4, lineWidth) : lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(leftX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const lblParts: string[] = [];
      if (showLevels) {
        lblParts.push(
          levelsFormat === 'percent'
            ? `${Number((lvl.level * 100).toFixed(2))}%`
            : lvl.level.toString()
        );
      }
      if (showPrices) lblParts.push(`(${formatPrice(p)})`);
      if (lblParts.length > 0) {
        const text = lblParts.join(' ');
        ctx.font = `${key ? 'bold ' : ''}${fs}px "JetBrains Mono", monospace`;
        const textX =
          alignH === 'right' ? rightX - 4 : alignH === 'center' ? (leftX + rightX) / 2 : leftX + 4;
        const textY = alignV === 'bottom' ? y + 3 : alignV === 'middle' ? y : y - 2;
        ctx.textAlign = alignH;
        ctx.textBaseline = alignV === 'bottom' ? 'top' : alignV === 'middle' ? 'middle' : 'bottom';
        if (alignV === 'middle') {
          const tw = ctx.measureText(text).width + 6;
          const bx =
            alignH === 'right' ? textX - tw + 3 : alignH === 'center' ? textX - tw / 2 : textX - 3;
          ctx.fillStyle = isDark ? 'rgba(19,23,34,0.85)' : 'rgba(255,255,255,0.88)';
          ctx.fillRect(bx, y - fs * 0.65, tw, fs * 1.3);
        }
        ctx.fillStyle = oneColor ? d.color : (isDark ? '#d1d4dc' : '#131722');
        ctx.fillText(text, textX, textY);
      }
    }
  } else if (d.type === 'longpos' || d.type === 'shortpos') {
    const isLong = d.type === 'longpos';
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(x1, x2, leftX + 90);
    const entry = d.price1;
    const target = d.price2;
    const stop = getStopPrice(d);
    const yEntry = yAt(entry);
    const yTarget = yAt(target);
    const yStop = yAt(stop);

    ctx.fillStyle = 'rgba(8,153,129,0.2)';
    ctx.fillRect(leftX, Math.min(yEntry, yTarget), rightX - leftX, Math.abs(yTarget - yEntry));
    ctx.fillStyle = 'rgba(242,54,69,0.2)';
    ctx.fillRect(leftX, Math.min(yEntry, yStop), rightX - leftX, Math.abs(yStop - yEntry));

    ctx.strokeStyle = 'rgba(8,153,129,0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(leftX, yTarget);
    ctx.lineTo(rightX, yTarget);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(242,54,69,0.85)';
    ctx.beginPath();
    ctx.moveTo(leftX, yStop);
    ctx.lineTo(rightX, yStop);
    ctx.stroke();

    ctx.strokeStyle = isDark ? '#d1d4dc' : '#131722';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(leftX, yEntry);
    ctx.lineTo(rightX, yEntry);
    ctx.stroke();

    const reward = Math.abs(target - entry);
    const risk = Math.max(1e-9, Math.abs(entry - stop));
    const rr = reward / risk;
    const tgtPct = entry > 0 ? (reward / entry) * 100 : 0;
    const stpPct = entry > 0 ? (risk / entry) * 100 : 0;

    const accountSize = d.accountSize ?? 10000;
    const riskPct = d.riskPct ?? 1;
    const riskUsd = (accountSize * riskPct) / 100;
    const rawRisk = Math.abs(entry - stop);
    const qty = entry > 0 && rawRisk > 1e-9 ? riskUsd / rawRisk : 0;
    const targetUsd = riskUsd * rr;

    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const midX = (leftX + rightX) / 2;

    const tpTxt = `TP ${formatPrice(target)} (+${tgtPct.toFixed(2)}% | +$${targetUsd.toFixed(1)})`;
    const tpW = Math.min(rightX - leftX, ctx.measureText(tpTxt).width + 10);
    ctx.fillStyle = '#089981';
    ctx.fillRect(midX - tpW / 2, yTarget + (isLong ? -18 : 2), tpW, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(tpTxt, midX, yTarget + (isLong ? -10 : 10));

    const slTxt = `SL ${formatPrice(stop)} (-${stpPct.toFixed(2)}% | -$${riskUsd.toFixed(1)})`;
    const slW = Math.min(rightX - leftX, ctx.measureText(slTxt).width + 10);
    ctx.fillStyle = '#f23645';
    ctx.fillRect(midX - slW / 2, yStop + (isLong ? 2 : -18), slW, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(slTxt, midX, yStop + (isLong ? 10 : -10));

    const rrTxt = `${isLong ? 'LONG' : 'SHORT'} · R:R ${rr.toFixed(2)}${qty > 0 ? ` · Qty ${qty < 1 ? qty.toFixed(4) : qty.toFixed(2)}` : ''}`;
    const rrW = ctx.measureText(rrTxt).width + 14;
    ctx.fillStyle = isDark ? 'rgba(19,23,34,0.94)' : 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = isDark ? '#363c4e' : '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.fillRect(midX - rrW / 2, yEntry - 9, rrW, 18);
    ctx.strokeRect(midX - rrW / 2, yEntry - 9, rrW, 18);
    ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
    ctx.fillText(rrTxt, midX, yEntry);
  } else if ((d.type === 'brush' || d.type === 'highlighter') && d.points && d.points.length > 1) {
    ctx.strokeStyle = d.type === 'highlighter' ? hexToRgba(d.color, d.fillOpacity ?? 0.34) : d.color;
    ctx.lineWidth = d.type === 'highlighter' ? Math.max(12, Math.min(48, lineWidth * 5)) : lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(xAt(d.points[0].bar), yAt(d.points[0].price));
    for (let i = 1; i < d.points.length; i++) {
      ctx.lineTo(xAt(d.points[i].bar), yAt(d.points[i].price));
    }
    ctx.stroke();
  } else if (d.type === 'path' && d.points && d.points.length > 1) {
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(xAt(d.points[0].bar), yAt(d.points[0].price));
    for (let i = 1; i < d.points.length; i++) {
      ctx.lineTo(xAt(d.points[i].bar), yAt(d.points[i].price));
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Small arrow head on final segment
    const a = d.points[d.points.length - 2];
    const b = d.points[d.points.length - 1];
    const ax = xAt(a.bar);
    const ay = yAt(a.price);
    const bx = xAt(b.bar);
    const by = yAt(b.price);
    const ang = Math.atan2(by - ay, bx - ax);
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - 9 * Math.cos(ang - Math.PI / 6), by - 9 * Math.sin(ang - Math.PI / 6));
    ctx.lineTo(bx - 9 * Math.cos(ang + Math.PI / 6), by - 9 * Math.sin(ang + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  } else if (d.type === 'text') {
    const label = d.text || 'Note';
    const lines = label.split('\n');
    const fs = d.fontSize ?? 12;
    const lineH = fs * 1.35;
    ctx.font = `600 ${fs}px "Plus Jakarta Sans", sans-serif`;
    const maxLineW = lines.reduce((m, s) => Math.max(m, ctx.measureText(s).width), 0);
    const tw = Math.max(36, maxLineW + 16);
    const th = Math.max(24, lines.length * lineH + 10);
    const bx = x1;
    const by = y1 - th / 2;
    ctx.fillStyle =
      d.backgroundColor || (isDark ? 'rgba(30,34,45,0.94)' : 'rgba(255,255,255,0.96)');
    ctx.strokeStyle = isSelected ? '#2962ff' : d.color;
    ctx.lineWidth = isSelected ? 1.8 : Math.max(1, lineWidth * 0.7);
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle =
      d.textColor || (d.color === '#d1d4dc' && !isDark ? '#131722' : d.color);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    lines.forEach((line, idx) => {
      ctx.fillText(line, bx + 8, by + 5 + lineH * (idx + 0.5));
    });
  } else if (d.type === 'pricelabel') {
    const label = formatPrice(d.price1);
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    const tw = ctx.measureText(label).width + 18;
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + 9, y1 - 10);
    ctx.lineTo(x1 + 9 + tw, y1 - 10);
    ctx.lineTo(x1 + 9 + tw, y1 + 10);
    ctx.lineTo(x1 + 9, y1 + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x1 + 16, y1);
  }

  // Anchor handles on selection/hover
  if ((isSelected || isHovered) && !isDraft) {
    const handles = getDrawingHandles(d, xAt, yAt);
    for (const h of handles) {
      ctx.fillStyle = d.locked ? '#787b86' : '#ffffff';
      ctx.strokeStyle = d.locked ? '#787b86' : isSelected ? '#2962ff' : d.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, isSelected ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}
