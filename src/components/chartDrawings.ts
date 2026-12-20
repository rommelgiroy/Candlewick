import type { ChartDrawing, FibLevelDef } from '../types/trading';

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
  mode: 'segment' | 'ray' | 'both'
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (mode === 'segment') t = Math.max(0, Math.min(1, t));
  else if (mode === 'ray') t = Math.max(0, t);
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
    d.type === 'crossline'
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
  if (d.type === 'triangle' || d.type === 'pitchfork' || d.type === 'fibext') {
    const b3 = typeof d.bar3 === 'number' ? d.bar3 : (d.bar1 + d.bar2) / 2;
    const p3 = typeof d.price3 === 'number' ? d.price3 : d.price1 + (d.price2 - d.price1) * 0.4;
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
  priceBottom: number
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
      const mode = (d.extendRight && d.extendLeft) ? 'both' : d.extendRight ? 'ray' : d.extendLeft ? 'both' : 'segment';
      if (distToLine(px, py, x1, y1, x2, y2, mode) <= 8) return { id: d.id, part: 'body' };
    } else if (d.type === 'ray') {
      if (distToLine(px, py, x1, y1, x2, y2, 'ray') <= 8) return { id: d.id, part: 'body' };
    } else if (d.type === 'extline') {
      if (distToLine(px, py, x1, y1, x2, y2, 'both') <= 8) return { id: d.id, part: 'body' };
    } else if (d.type === 'rect' || d.type === 'pricerange' || d.type === 'daterange') {
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = d.type === 'daterange' ? padTop : Math.min(y1, y2);
      const maxY = d.type === 'daterange' ? priceBottom : Math.max(y1, y2);
      if (px >= minX - 5 && px <= maxX + 5 && py >= minY - 5 && py <= maxY + 5) {
        return { id: d.id, part: 'body' };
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
      if (
        distToSegment(px, py, x1, y1, x2, y2) <= 8 ||
        distToSegment(px, py, x1, y1b, x2, y2b) <= 8
      ) {
        return { id: d.id, part: 'body' };
      }
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      if (px >= minX && px <= maxX) {
        const t = x2 === x1 ? 0 : (px - x1) / (x2 - x1);
        const topY = Math.min(y1 + (y2 - y1) * t, y1b + (y2b - y1b) * t);
        const botY = Math.max(y1 + (y2 - y1) * t, y1b + (y2b - y1b) * t);
        if (py >= topY && py <= botY) return { id: d.id, part: 'body' };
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
    } else if (d.type === 'fib' || d.type === 'fibext') {
      const minX = d.extendLeft ? padLeft : Math.min(x1, x2);
      const maxX = d.extendRight ? rightEdge : Math.max(x1, x2, minX + 70);
      const minY = Math.min(y1, y2, typeof d.price3 === 'number' ? yAt(d.price3) : y1) - 40;
      const maxY = Math.max(y1, y2, typeof d.price3 === 'number' ? yAt(d.price3) : y2) + 40;
      if (px >= minX && px <= maxX && py >= minY - 6 && py <= maxY + 6) {
        return { id: d.id, part: 'body' };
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
    } else if (d.type === 'text' || d.type === 'pricelabel') {
      const textW = Math.max(58, (d.text?.length ?? 5) * 7.2 + 20);
      if (px >= x1 - 4 && px <= x1 + textW && py >= y1 - 15 && py <= y1 + 15) {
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
      ctx.strokeStyle = d.color;
      ctx.lineWidth = isSelected || isHovered ? Math.max(2, lineWidth) : lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(rightEdge, y);
      ctx.stroke();
      ctx.setLineDash([]);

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
    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(rightEdge, y);
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, h - 26);
    ctx.stroke();
    ctx.setLineDash([]);

    // Y pill
    ctx.fillStyle = d.color;
    ctx.fillRect(rightEdge + 1, y - 9, padRight - 2, 18);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatPrice(d.price1), rightEdge + 6, y);

    // X pill
    const lbl = formatBarDate(d.bar1);
    const dw = Math.max(66, ctx.measureText(lbl).width + 10);
    const bx = Math.max(padLeft, Math.min(rightEdge - dw, x - dw / 2));
    ctx.fillStyle = d.color;
    ctx.fillRect(bx, h - 25, dw, 22);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, bx + dw / 2, h - 14);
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
      if (d.type === 'ray' || d.extendRight) {
        tx2 = x1 + (dx / len) * scale;
        ty2 = y1 + (dy / len) * scale;
      } else if (d.type === 'extline') {
        tx1 = x1 - (dx / len) * scale;
        ty1 = y1 - (dy / len) * scale;
        tx2 = x1 + (dx / len) * scale;
        ty2 = y1 + (dy / len) * scale;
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

    if (isSelected || isDraft) {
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

    ctx.fillStyle = hexToRgba(col, 0.14);
    ctx.fillRect(leftX, topY, Math.max(1, rightX - leftX), Math.max(1, botY - topY));
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(leftX, topY, Math.max(1, rightX - leftX), Math.max(1, botY - topY));
    ctx.setLineDash([]);

    const label =
      d.type === 'daterange'
        ? `${Math.abs(barsDiff)} bars · ${formatBarDate(d.bar1)} → ${formatBarDate(d.bar2)}`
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
  } else if (d.type === 'channel') {
    const off = getChannelOffsetPrice(d);
    const y1b = yAt(d.price1 + off);
    const y2b = yAt(d.price2 + off);
    ctx.fillStyle = hexToRgba(d.color, fillAlpha * 0.85);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2, y2b);
    ctx.lineTo(x1, y1b);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = d.color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.moveTo(x1, y1b);
    ctx.lineTo(x2, y2b);
    ctx.stroke();

    ctx.setLineDash([4, 4]);
    ctx.lineWidth = Math.max(1, lineWidth * 0.7);
    ctx.beginPath();
    ctx.moveTo(x1, (y1 + y1b) / 2);
    ctx.lineTo(x2, (y2 + y2b) / 2);
    ctx.stroke();
    ctx.setLineDash([]);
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
    const fillAlpha = d.fillOpacity ?? 0.08;

    // Background shading between consecutive active levels if backgroundFill !== false
    if (d.backgroundFill !== false && fillAlpha > 0 && sortedLevels.length >= 2) {
      for (let k = 0; k < sortedLevels.length - 1; k++) {
        const lvlA = sortedLevels[k];
        const lvlB = sortedLevels[k + 1];
        const pA = d.reverse ? d.price1 + diff * lvlA.level : d.price2 - diff * lvlA.level;
        const pB = d.reverse ? d.price1 + diff * lvlB.level : d.price2 - diff * lvlB.level;
        const ya = yAt(pA);
        const yb = yAt(pB);
        const col = lvlA.color ?? d.color;
        ctx.fillStyle = hexToRgba(col, fillAlpha);
        ctx.fillRect(leftX, Math.min(ya, yb), Math.max(1, rightX - leftX), Math.max(1, Math.abs(yb - ya)));
      }
    }

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = isDark ? 'rgba(209,212,220,0.35)' : 'rgba(19,23,34,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();

    const showPrices = d.showPrices !== false;
    const showLevels = d.showLevels !== false;

    for (const lvl of activeLevels) {
      const p = d.reverse ? d.price1 + diff * lvl.level : d.price2 - diff * lvl.level;
      const y = Math.round(yAt(p)) + 0.5;
      if (y < padTop - 20 || y > priceBottom + 20) continue;
      const col = lvl.color ?? d.color;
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
      if (showLevels) lblParts.push(lvl.level.toString());
      if (showPrices) lblParts.push(`(${formatPrice(p)})`);
      if (lblParts.length > 0) {
        ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
        ctx.font = isGolden ? 'bold 10px "JetBrains Mono", monospace' : '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(lblParts.join(' '), leftX + 4, y - 2);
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
    const fillAlpha = d.fillOpacity ?? 0.07;

    // Trend A->B->C guide
    ctx.strokeStyle = isDark ? 'rgba(209,212,220,0.45)' : 'rgba(19,23,34,0.35)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
    ctx.setLineDash([]);

    if (d.backgroundFill !== false && fillAlpha > 0 && sortedLevels.length >= 2) {
      for (let k = 0; k < sortedLevels.length - 1; k++) {
        const lvlA = sortedLevels[k];
        const lvlB = sortedLevels[k + 1];
        const pA = d.reverse ? p3 - impulse * lvlA.level : p3 + impulse * lvlA.level;
        const pB = d.reverse ? p3 - impulse * lvlB.level : p3 + impulse * lvlB.level;
        const ya = yAt(pA);
        const yb = yAt(pB);
        const col = lvlA.color ?? d.color;
        ctx.fillStyle = hexToRgba(col, fillAlpha);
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
      const col = lvl.color ?? d.color;
      ctx.strokeStyle = col;
      ctx.lineWidth = key ? Math.max(1.4, lineWidth) : lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(leftX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const lblParts: string[] = [];
      if (showLevels) lblParts.push(`Ext ${lvl.level.toString()}`);
      if (showPrices) lblParts.push(`(${formatPrice(p)})`);
      if (lblParts.length > 0) {
        ctx.fillStyle = isDark ? '#d1d4dc' : '#131722';
        ctx.font = key ? 'bold 10px "JetBrains Mono", monospace' : '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(lblParts.join(' '), leftX + 4, y - 2);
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
    const qty = entry > 0 ? riskUsd / (entry * (stpPct / 100)) : 0;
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
    ctx.strokeStyle = d.type === 'highlighter' ? hexToRgba(d.color, 0.34) : d.color;
    ctx.lineWidth = d.type === 'highlighter' ? Math.max(14, lineWidth * 5) : lineWidth;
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
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    const tw = ctx.measureText(label).width + 16;
    const bx = x1;
    const by = y1 - 12;
    ctx.fillStyle = isDark ? 'rgba(30,34,45,0.94)' : 'rgba(255,255,255,0.96)';
    ctx.strokeStyle = isSelected ? '#2962ff' : d.color;
    ctx.lineWidth = isSelected ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = d.color === '#d1d4dc' && !isDark ? '#131722' : d.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + 8, by + 12);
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
