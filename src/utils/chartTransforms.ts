import type { ChartType, OHLCVBar, RenkoBrickMode } from '../types/trading';

export interface ChartTypeOption {
  id: ChartType;
  label: string;
  shortLabel: string;
  description: string;
}

export const CHART_TYPE_OPTIONS: ChartTypeOption[] = [
  { id: 'candles', label: 'Candles', shortLabel: 'Candles', description: 'Standard OHLC candlesticks' },
  { id: 'hollow', label: 'Hollow Candles', shortLabel: 'Hollow', description: 'Hollow up vs. filled down bodies' },
  { id: 'bars', label: 'Bars (OHLC)', shortLabel: 'Bars', description: 'Classic high-low bar ticks' },
  { id: 'line', label: 'Line', shortLabel: 'Line', description: 'Closing price line series' },
  { id: 'area', label: 'Area', shortLabel: 'Area', description: 'Closing line with soft gradient fill' },
  { id: 'heikin_ashi', label: 'Heikin Ashi', shortLabel: 'HA', description: 'Trend-smoothed candles' },
  { id: 'renko', label: 'Renko', shortLabel: 'Renko', description: 'Noise-filtered price bricks' },
];

export function computeHeikinAshi(bars: OHLCVBar[]): OHLCVBar[] {
  if (bars.length === 0) return [];
  const out: OHLCVBar[] = new Array(bars.length);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    out[i] = {
      time: b.time,
      date: b.date,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: b.volume,
    };
  }
  return out;
}

export function computeAtrBrickSize(bars: OHLCVBar[], period = 14): number {
  if (bars.length === 0) return 1;
  if (bars.length < 2) {
    return Math.max(Math.abs(bars[0].high - bars[0].low), Math.abs(bars[0].close) * 0.005, 1e-6);
  }
  const start = Math.max(1, bars.length - Math.max(period * 3, 42));
  let trSum = 0;
  let count = 0;
  for (let i = start; i < bars.length; i++) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    trSum += tr;
    count++;
  }
  const atr = count > 0 ? trSum / count : bars[bars.length - 1].close * 0.01;
  const raw = Math.max(atr, Math.abs(bars[bars.length - 1].close) * 0.0005, 1e-6);
  // Round brick size cleanly to 2 significant figures for crisp labels
  const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
  return Math.max(Math.round(raw / mag) * mag, 1e-6);
}

export interface RenkoTransformResult {
  bars: OHLCVBar[];
  brickSize: number;
}

export function computeRenkoBricks(
  bars: OHLCVBar[],
  mode: RenkoBrickMode = 'atr',
  fixedSize = 0
): RenkoTransformResult {
  if (bars.length === 0) return { bars: [], brickSize: 1 };
  const autoBrick = computeAtrBrickSize(bars, 14);
  const brickSize = mode === 'fixed' && fixedSize > 0 && Number.isFinite(fixedSize) ? fixedSize : autoBrick;

  // Guard against overly tiny manual brick sizes generating huge arrays
  const minSafeBrick = Math.max(
    (Math.max(...bars.map((b) => b.high)) - Math.min(...bars.map((b) => b.low))) / 600,
    1e-6
  );
  const effectiveBrick = Math.max(brickSize, minSafeBrick);

  const bricks: OHLCVBar[] = [];
  let lastBrickClose = Math.round(bars[0].close / effectiveBrick) * effectiveBrick;
  let lastDir: 1 | -1 | 0 = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const diff = b.close - lastBrickClose;

    if (lastDir === 0) {
      if (Math.abs(diff) >= effectiveBrick) {
        const dir: 1 | -1 = diff > 0 ? 1 : -1;
        const steps = Math.floor(Math.abs(diff) / effectiveBrick);
        for (let s = 0; s < steps && bricks.length < 1500; s++) {
          const open = lastBrickClose;
          const close = open + dir * effectiveBrick;
          bricks.push({
            time: b.time,
            date: b.date,
            open,
            close,
            high: Math.max(open, close),
            low: Math.min(open, close),
            volume: b.volume / steps,
          });
          lastBrickClose = close;
        }
        lastDir = dir;
      }
      continue;
    }

    if (lastDir === 1) {
      if (diff >= effectiveBrick) {
        const steps = Math.floor(diff / effectiveBrick);
        for (let s = 0; s < steps && bricks.length < 1500; s++) {
          const open = lastBrickClose;
          const close = open + effectiveBrick;
          bricks.push({
            time: b.time,
            date: b.date,
            open,
            close,
            high: close,
            low: open,
            volume: b.volume / steps,
          });
          lastBrickClose = close;
        }
      } else if (diff <= -effectiveBrick * 2) {
        // Traditional 2-brick reversal
        const reversalStart = lastBrickClose - effectiveBrick;
        const steps = Math.floor((reversalStart - b.close) / effectiveBrick);
        let curOpen = reversalStart;
        for (let s = 0; s < steps && bricks.length < 1500; s++) {
          const close = curOpen - effectiveBrick;
          bricks.push({
            time: b.time,
            date: b.date,
            open: curOpen,
            close,
            high: curOpen,
            low: close,
            volume: b.volume / steps,
          });
          curOpen = close;
          lastBrickClose = close;
        }
        lastDir = -1;
      }
    } else {
      if (diff <= -effectiveBrick) {
        const steps = Math.floor(Math.abs(diff) / effectiveBrick);
        for (let s = 0; s < steps && bricks.length < 1500; s++) {
          const open = lastBrickClose;
          const close = open - effectiveBrick;
          bricks.push({
            time: b.time,
            date: b.date,
            open,
            close,
            high: open,
            low: close,
            volume: b.volume / steps,
          });
          lastBrickClose = close;
        }
      } else if (diff >= effectiveBrick * 2) {
        const reversalStart = lastBrickClose + effectiveBrick;
        const steps = Math.floor((b.close - reversalStart) / effectiveBrick);
        let curOpen = reversalStart;
        for (let s = 0; s < steps && bricks.length < 1500; s++) {
          const close = curOpen + effectiveBrick;
          bricks.push({
            time: b.time,
            date: b.date,
            open: curOpen,
            close,
            high: close,
            low: curOpen,
            volume: b.volume / steps,
          });
          curOpen = close;
          lastBrickClose = close;
        }
        lastDir = 1;
      }
    }
  }

  // Fallback if range hasn't moved one brick yet
  if (bricks.length === 0) {
    const first = bars[0];
    const last = bars[bars.length - 1];
    return {
      bars: [
        {
          time: last.time,
          date: last.date,
          open: first.open,
          close: last.close,
          high: Math.max(first.open, last.close),
          low: Math.min(first.open, last.close),
          volume: last.volume,
        },
      ],
      brickSize: effectiveBrick,
    };
  }

  return { bars: bricks, brickSize: effectiveBrick };
}

export function getDisplayBars(
  rawBars: OHLCVBar[],
  chartType: ChartType,
  renkoBrickMode: RenkoBrickMode = 'atr',
  renkoBrickSize = 0
): { bars: OHLCVBar[]; effectiveBrickSize?: number } {
  if (chartType === 'heikin_ashi') {
    return { bars: computeHeikinAshi(rawBars) };
  }
  if (chartType === 'renko') {
    const res = computeRenkoBricks(rawBars, renkoBrickMode, renkoBrickSize);
    return { bars: res.bars, effectiveBrickSize: res.brickSize };
  }
  return { bars: rawBars };
}
