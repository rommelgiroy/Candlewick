import {
  stepEma,
  stepMacd,
  stepRsi,
  stepSma,
  stepStdev,
} from '../engine/taLib';
import type {
  HLineDef,
  OHLCVBar,
  PlotSeries,
  QuickIndicatorId,
} from '../types/trading';

export interface QuickIndicatorMeta {
  id: QuickIndicatorId;
  label: string;
  shortLabel: string;
  category: 'Overlay' | 'Oscillator';
}

export const QUICK_INDICATORS: QuickIndicatorMeta[] = [
  { id: 'ema20', label: 'EMA 20', shortLabel: 'EMA 20', category: 'Overlay' },
  { id: 'ema50', label: 'EMA 50', shortLabel: 'EMA 50', category: 'Overlay' },
  { id: 'sma200', label: 'SMA 200', shortLabel: 'SMA 200', category: 'Overlay' },
  { id: 'bb', label: 'Bollinger Bands (20, 2)', shortLabel: 'BB 20', category: 'Overlay' },
  { id: 'vwap', label: 'Rolling VWAP', shortLabel: 'VWAP', category: 'Overlay' },
  { id: 'rsi', label: 'RSI 14', shortLabel: 'RSI 14', category: 'Oscillator' },
  { id: 'macd', label: 'MACD (12, 26, 9)', shortLabel: 'MACD', category: 'Oscillator' },
];

const cleanVal = (v: number): number | null => (Number.isFinite(v) ? v : null);

export function computeQuickIndicators(
  bars: OHLCVBar[],
  activeIds: QuickIndicatorId[]
): { plots: PlotSeries[]; hlines: HLineDef[] } {
  const plots: PlotSeries[] = [];
  const hlines: HLineDef[] = [];
  if (bars.length === 0 || activeIds.length === 0) {
    return { plots, hlines };
  }

  for (const id of activeIds) {
    if (id === 'ema20') {
      const st = { prev: NaN, count: 0, seedSum: 0 };
      plots.push({
        id: 'qi-ema20',
        title: 'EMA 20',
        color: '#2962ff',
        linewidth: 1.6,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepEma(st, b.close, 20))),
      });
    } else if (id === 'ema50') {
      const st = { prev: NaN, count: 0, seedSum: 0 };
      plots.push({
        id: 'qi-ema50',
        title: 'EMA 50',
        color: '#ff9800',
        linewidth: 1.6,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepEma(st, b.close, 50))),
      });
    } else if (id === 'sma200') {
      const st = { values: [] as number[] };
      plots.push({
        id: 'qi-sma200',
        title: 'SMA 200',
        color: '#ab47bc',
        linewidth: 1.8,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepSma(st, b.close, 200))),
      });
    } else if (id === 'bb') {
      const smaSt = { values: [] as number[] };
      const sdSt = { values: [] as number[] };
      const basis: Array<number | null> = [];
      const upper: Array<number | null> = [];
      const lower: Array<number | null> = [];
      for (const b of bars) {
        const m = stepSma(smaSt, b.close, 20);
        const sd = stepStdev(sdSt, b.close, 20);
        if (Number.isFinite(m) && Number.isFinite(sd)) {
          basis.push(m);
          upper.push(m + 2 * sd);
          lower.push(m - 2 * sd);
        } else {
          basis.push(null);
          upper.push(null);
          lower.push(null);
        }
      }
      plots.push(
        {
          id: 'qi-bb-upper',
          title: 'BB Upper',
          color: '#26a69a',
          linewidth: 1.1,
          style: 'line',
          overlay: true,
          values: upper,
        },
        {
          id: 'qi-bb-basis',
          title: 'BB Basis',
          color: '#787b86',
          linewidth: 1.1,
          style: 'line',
          overlay: true,
          values: basis,
        },
        {
          id: 'qi-bb-lower',
          title: 'BB Lower',
          color: '#26a69a',
          linewidth: 1.1,
          style: 'line',
          overlay: true,
          values: lower,
        }
      );
    } else if (id === 'vwap') {
      let cumPV = 0;
      let cumVol = 0;
      let lastKey = '';
      const values = bars.map((b) => {
        const key = b.date.slice(0, 7); // monthly anchor on daily/weekly charts
        if (key !== lastKey) {
          cumPV = 0;
          cumVol = 0;
          lastKey = key;
        }
        const typical = (b.high + b.low + b.close) / 3;
        const vol = Math.max(0, b.volume || 0);
        cumPV += typical * vol;
        cumVol += vol;
        return cumVol > 0 ? cumPV / cumVol : null;
      });
      plots.push({
        id: 'qi-vwap',
        title: 'VWAP',
        color: '#e91e63',
        linewidth: 1.5,
        style: 'line',
        overlay: true,
        values,
      });
    } else if (id === 'rsi') {
      const st = {
        prevSrc: NaN,
        avgGain: NaN,
        avgLoss: NaN,
        count: 0,
        gainSum: 0,
        lossSum: 0,
      };
      plots.push({
        id: 'qi-rsi',
        title: 'RSI 14',
        color: '#9c27b0',
        linewidth: 1.5,
        style: 'line',
        overlay: false,
        values: bars.map((b) => cleanVal(stepRsi(st, b.close, 14))),
      });
      hlines.push(
        {
          id: 'qi-rsi-ob',
          price: 70,
          title: 'OB 70',
          color: '#787b86',
          linestyle: 'dashed',
          overlay: false,
        },
        {
          id: 'qi-rsi-os',
          price: 30,
          title: 'OS 30',
          color: '#787b86',
          linestyle: 'dashed',
          overlay: false,
        }
      );
    } else if (id === 'macd') {
      const st = {
        fast: { prev: NaN, count: 0, seedSum: 0 },
        slow: { prev: NaN, count: 0, seedSum: 0 },
        signal: { prev: NaN, count: 0, seedSum: 0 },
      };
      const macdVals: Array<number | null> = [];
      const sigVals: Array<number | null> = [];
      const histVals: Array<number | null> = [];
      for (const b of bars) {
        const [m, s, h] = stepMacd(st, b.close, 12, 26, 9);
        macdVals.push(cleanVal(m));
        sigVals.push(cleanVal(s));
        histVals.push(cleanVal(h));
      }
      plots.push(
        {
          id: 'qi-macd-hist',
          title: 'MACD Hist',
          color: '#089981',
          linewidth: 1.2,
          style: 'histogram',
          overlay: false,
          values: histVals,
        },
        {
          id: 'qi-macd-line',
          title: 'MACD',
          color: '#2962ff',
          linewidth: 1.4,
          style: 'line',
          overlay: false,
          values: macdVals,
        },
        {
          id: 'qi-macd-sig',
          title: 'Signal',
          color: '#ff9800',
          linewidth: 1.3,
          style: 'line',
          overlay: false,
          values: sigVals,
        }
      );
      hlines.push({
        id: 'qi-macd-zero',
        price: 0,
        title: '0',
        color: '#787b86',
        linestyle: 'dotted',
        overlay: false,
      });
    }
  }

  return { plots, hlines };
}
