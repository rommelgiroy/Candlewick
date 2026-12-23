import {
  stepAtr,
  stepCci,
  stepDmi,
  stepEma,
  stepHighest,
  stepLowest,
  stepMacd,
  stepMfi,
  stepObv,
  stepRsi,
  stepSma,
  stepStdev,
  stepSupertrend,
  stepVwma,
  stepWma,
  type DmiState,
  type SupertrendState,
} from '../engine/taLib';
import type {
  BgColorEvent,
  HLineDef,
  IndicatorSource,
  OHLCVBar,
  PlotSeries,
  PlotShapeDef,
  QuickIndicatorInstance,
  QuickIndicatorParamValue,
  QuickIndicatorType,
  VwapAnchor,
} from '../types/trading';

const INDICATORS_STORAGE_KEY = 'pinebench.indicators.v1';

export type IndicatorFieldKind = 'int' | 'float' | 'select' | 'color' | 'width';

export type IndicatorGroup = 'Classic';

export interface IndicatorFieldOption {
  value: string;
  label: string;
}

export interface IndicatorFieldDef {
  key: string;
  label: string;
  kind: IndicatorFieldKind;
  section: 'inputs' | 'style';
  min?: number;
  max?: number;
  step?: number;
  options?: IndicatorFieldOption[];
}

export interface IndicatorPreset {
  params: Record<string, QuickIndicatorParamValue>;
}

export interface IndicatorMeta {
  type: QuickIndicatorType;
  name: string;
  shortName: string;
  group: IndicatorGroup;
  category: 'Overlay' | 'Oscillator';
  description: string;
  defaultParams: Record<string, QuickIndicatorParamValue>;
  presets?: IndicatorPreset[];
  fields: IndicatorFieldDef[];
}

export interface QuickIndicatorOutput {
  plots: PlotSeries[];
  hlines: HLineDef[];
  plotShapes: PlotShapeDef[];
  bgColors: BgColorEvent[];
}

export const INDICATOR_COLOR_SWATCHES = [
  '#2962ff',
  '#ff9800',
  '#ab47bc',
  '#26a69a',
  '#089981',
  '#f23645',
  '#e91e63',
  '#00bcd4',
  '#f5c451',
  '#787b86',
];

export const INDICATOR_LINE_WIDTHS = [1, 1.5, 2, 3];

export const INDICATOR_SOURCE_OPTIONS: IndicatorFieldOption[] = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'hl2', label: 'HL2' },
  { value: 'hlc3', label: 'HLC3' },
  { value: 'ohlc4', label: 'OHLC4' },
];

export const VWAP_ANCHOR_OPTIONS: IndicatorFieldOption[] = [
  { value: 'day', label: 'Session (Day)' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

const SOURCE_LABELS: Record<IndicatorSource, string> = {
  open: 'O',
  high: 'H',
  low: 'L',
  close: 'Close',
  hl2: 'HL2',
  hlc3: 'HLC3',
  ohlc4: 'OHLC4',
};

const ANCHOR_SHORT: Record<VwapAnchor, string> = {
  day: 'D',
  week: 'W',
  month: 'M',
};

export const INDICATOR_CATALOG: IndicatorMeta[] = [
  // ---- Classic Core Indicators (6) ----
  {
    type: 'ema',
    name: 'EMA',
    shortName: 'EMA',
    group: 'Classic',
    category: 'Overlay',
    description: 'Exponential Moving Average',
    defaultParams: { length: 20, source: 'close', color: '#2962ff', lineWidth: 1.5 },
    presets: [
      { params: { length: 20, color: '#2962ff' } },
      { params: { length: 50, color: '#ff9800' } },
      { params: { length: 200, color: '#f23645' } },
      { params: { length: 9, color: '#26a69a' } },
      { params: { length: 100, color: '#ab47bc' } },
    ],
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 1, max: 500, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'sma',
    name: 'SMA',
    shortName: 'SMA',
    group: 'Classic',
    category: 'Overlay',
    description: 'Simple Moving Average',
    defaultParams: { length: 50, source: 'close', color: '#ab47bc', lineWidth: 1.5 },
    presets: [
      { params: { length: 50, color: '#ab47bc' } },
      { params: { length: 200, color: '#ff9800' } },
      { params: { length: 20, color: '#2962ff' } },
      { params: { length: 100, color: '#26a69a' } },
    ],
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 1, max: 500, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'bb',
    name: 'Bollinger Bands',
    shortName: 'BB',
    group: 'Classic',
    category: 'Overlay',
    description: 'Volatility envelope bands',
    defaultParams: { length: 20, mult: 2, source: 'close', color: '#26a69a', lineWidth: 1 },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 2, max: 500, step: 1 },
      { key: 'mult', label: 'StdDev', kind: 'float', section: 'inputs', min: 0.1, max: 10, step: 0.1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Band Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'vwap',
    name: 'VWAP',
    shortName: 'VWAP',
    group: 'Classic',
    category: 'Overlay',
    description: 'Volume-weighted average price',
    defaultParams: { anchor: 'month', color: '#e91e63', lineWidth: 1.5 },
    presets: [
      { params: { anchor: 'month', color: '#e91e63' } },
      { params: { anchor: 'week', color: '#f5c451' } },
      { params: { anchor: 'day', color: '#00bcd4' } },
    ],
    fields: [
      { key: 'anchor', label: 'Anchor Period', kind: 'select', section: 'inputs', options: VWAP_ANCHOR_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'rsi',
    name: 'RSI',
    shortName: 'RSI',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Relative Strength Index',
    defaultParams: { length: 14, source: 'close', overbought: 70, oversold: 30, color: '#9c27b0', lineWidth: 1.5 },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'overbought', label: 'Overbought Level', kind: 'int', section: 'inputs', min: 51, max: 99, step: 1 },
      { key: 'oversold', label: 'Oversold Level', kind: 'int', section: 'inputs', min: 1, max: 49, step: 1 },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'macd',
    name: 'MACD',
    shortName: 'MACD',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Moving Avg Convergence Div',
    defaultParams: {
      fast: 12,
      slow: 26,
      signal: 9,
      source: 'close',
      color: '#2962ff',
      signalColor: '#ff9800',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'fast', label: 'Fast Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'slow', label: 'Slow Length', kind: 'int', section: 'inputs', min: 3, max: 300, step: 1 },
      { key: 'signal', label: 'Signal Smoothing', kind: 'int', section: 'inputs', min: 1, max: 100, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'MACD Color', kind: 'color', section: 'style' },
      { key: 'signalColor', label: 'Signal Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'volume',
    name: 'Volume',
    shortName: 'Vol',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Volume histogram with moving average',
    defaultParams: {
      maType: 'sma',
      maLength: 20,
      color: '#0fa981',
      bearColor: '#e53945',
      maColor: '#2962ff',
      lineWidth: 1.5,
    },
    fields: [
      {
        key: 'maType',
        label: 'Volume MA',
        kind: 'select',
        section: 'inputs',
        options: [
          { value: 'sma', label: 'SMA' },
          { value: 'ema', label: 'EMA' },
          { value: 'none', label: 'None' },
        ],
      },
      { key: 'maLength', label: 'MA Length', kind: 'int', section: 'inputs', min: 1, max: 200, step: 1 },
      { key: 'color', label: 'Up Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Down Color', kind: 'color', section: 'style' },
      { key: 'maColor', label: 'MA Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'MA Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'wma',
    name: 'WMA',
    shortName: 'WMA',
    group: 'Classic',
    category: 'Overlay',
    description: 'Weighted Moving Average',
    defaultParams: { length: 20, source: 'close', color: '#00bcd4', lineWidth: 1.5 },
    presets: [
      { params: { length: 20, color: '#00bcd4' } },
      { params: { length: 50, color: '#ff9800' } },
      { params: { length: 100, color: '#ab47bc' } },
    ],
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 1, max: 500, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'vwma',
    name: 'VWMA',
    shortName: 'VWMA',
    group: 'Classic',
    category: 'Overlay',
    description: 'Volume-Weighted Moving Avg',
    defaultParams: { length: 20, source: 'close', color: '#f5c451', lineWidth: 1.5 },
    presets: [
      { params: { length: 20, color: '#f5c451' } },
      { params: { length: 50, color: '#2962ff' } },
    ],
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 1, max: 500, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'dema',
    name: 'DEMA',
    shortName: 'DEMA',
    group: 'Classic',
    category: 'Overlay',
    description: 'Double Exponential Moving Avg',
    defaultParams: { length: 21, source: 'close', color: '#26a69a', lineWidth: 1.5 },
    presets: [
      { params: { length: 21, color: '#26a69a' } },
      { params: { length: 50, color: '#e91e63' } },
    ],
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 1, max: 500, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'hma',
    name: 'HMA',
    shortName: 'HMA',
    group: 'Classic',
    category: 'Overlay',
    description: 'Hull Moving Average (low lag)',
    defaultParams: { length: 21, source: 'close', color: '#ff9800', lineWidth: 1.5 },
    presets: [
      { params: { length: 21, color: '#ff9800' } },
      { params: { length: 55, color: '#00bcd4' } },
      { params: { length: 9, color: '#089981' } },
    ],
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 2, max: 500, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'kc',
    name: 'Keltner Channels',
    shortName: 'KC',
    group: 'Classic',
    category: 'Overlay',
    description: 'EMA envelope using ATR bands',
    defaultParams: { length: 20, atrLength: 10, mult: 2, source: 'close', color: '#2962ff', lineWidth: 1 },
    fields: [
      { key: 'length', label: 'EMA Length', kind: 'int', section: 'inputs', min: 2, max: 500, step: 1 },
      { key: 'atrLength', label: 'ATR Length', kind: 'int', section: 'inputs', min: 1, max: 200, step: 1 },
      { key: 'mult', label: 'Multiplier', kind: 'float', section: 'inputs', min: 0.1, max: 10, step: 0.1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Band Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'dc',
    name: 'Donchian Channels',
    shortName: 'DC',
    group: 'Classic',
    category: 'Overlay',
    description: 'Highest high / lowest low channel',
    defaultParams: { length: 20, color: '#00bcd4', lineWidth: 1 },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 2, max: 500, step: 1 },
      { key: 'color', label: 'Band Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'supertrend',
    name: 'Supertrend',
    shortName: 'ST',
    group: 'Classic',
    category: 'Overlay',
    description: 'ATR trend-following stop band',
    defaultParams: { atrLength: 10, factor: 3, color: '#089981', bearColor: '#f23645', lineWidth: 2 },
    fields: [
      { key: 'atrLength', label: 'ATR Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'factor', label: 'Factor', kind: 'float', section: 'inputs', min: 0.5, max: 15, step: 0.1 },
      { key: 'color', label: 'Bull Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'psar',
    name: 'Parabolic SAR',
    shortName: 'SAR',
    group: 'Classic',
    category: 'Overlay',
    description: 'Stop and reverse trend dots',
    defaultParams: { start: 0.02, increment: 0.02, maxStep: 0.2, color: '#089981', bearColor: '#f23645', lineWidth: 2 },
    fields: [
      { key: 'start', label: 'Start AF', kind: 'float', section: 'inputs', min: 0.005, max: 0.2, step: 0.005 },
      { key: 'increment', label: 'Increment', kind: 'float', section: 'inputs', min: 0.005, max: 0.2, step: 0.005 },
      { key: 'maxStep', label: 'Max AF', kind: 'float', section: 'inputs', min: 0.05, max: 1, step: 0.05 },
      { key: 'color', label: 'Bull Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Dot Size', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'stoch',
    name: 'Stochastic',
    shortName: 'Stoch',
    group: 'Classic',
    category: 'Oscillator',
    description: '%K and %D momentum oscillator',
    defaultParams: {
      kLength: 14,
      kSmooth: 1,
      dSmooth: 3,
      overbought: 80,
      oversold: 20,
      color: '#2962ff',
      dColor: '#ff9800',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'kLength', label: '%K Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'kSmooth', label: '%K Smoothing', kind: 'int', section: 'inputs', min: 1, max: 50, step: 1 },
      { key: 'dSmooth', label: '%D Smoothing', kind: 'int', section: 'inputs', min: 1, max: 50, step: 1 },
      { key: 'overbought', label: 'Overbought', kind: 'int', section: 'inputs', min: 51, max: 99, step: 1 },
      { key: 'oversold', label: 'Oversold', kind: 'int', section: 'inputs', min: 1, max: 49, step: 1 },
      { key: 'color', label: '%K Color', kind: 'color', section: 'style' },
      { key: 'dColor', label: '%D Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'atr',
    name: 'ATR',
    shortName: 'ATR',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Average True Range volatility',
    defaultParams: { length: 14, color: '#f23645', lineWidth: 1.5 },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 1, max: 200, step: 1 },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'adx',
    name: 'ADX / DMI',
    shortName: 'ADX',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Directional Movement & trend strength',
    defaultParams: {
      diLength: 14,
      adxSmooth: 14,
      color: '#e91e63',
      plusColor: '#089981',
      minusColor: '#f23645',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'diLength', label: 'DI Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'adxSmooth', label: 'ADX Smoothing', kind: 'int', section: 'inputs', min: 1, max: 200, step: 1 },
      { key: 'color', label: 'ADX Color', kind: 'color', section: 'style' },
      { key: 'plusColor', label: '+DI Color', kind: 'color', section: 'style' },
      { key: 'minusColor', label: '-DI Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'cci',
    name: 'CCI',
    shortName: 'CCI',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Commodity Channel Index',
    defaultParams: { length: 20, source: 'hlc3', color: '#2962ff', lineWidth: 1.5 },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'source', label: 'Source', kind: 'select', section: 'inputs', options: INDICATOR_SOURCE_OPTIONS },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'obv',
    name: 'OBV',
    shortName: 'OBV',
    group: 'Classic',
    category: 'Oscillator',
    description: 'On-Balance Volume cumulative flow',
    defaultParams: { maLength: 20, showMa: 'none', color: '#2962ff', maColor: '#ff9800', lineWidth: 1.5 },
    fields: [
      {
        key: 'showMa',
        label: 'Signal MA',
        kind: 'select',
        section: 'inputs',
        options: [
          { value: 'none', label: 'None' },
          { value: 'sma', label: 'SMA' },
          { value: 'ema', label: 'EMA' },
        ],
      },
      { key: 'maLength', label: 'MA Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'color', label: 'OBV Color', kind: 'color', section: 'style' },
      { key: 'maColor', label: 'MA Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'mfi',
    name: 'MFI',
    shortName: 'MFI',
    group: 'Classic',
    category: 'Oscillator',
    description: 'Volume-weighted Money Flow Index',
    defaultParams: { length: 14, overbought: 80, oversold: 20, color: '#26a69a', lineWidth: 1.5 },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 2, max: 200, step: 1 },
      { key: 'overbought', label: 'Overbought', kind: 'int', section: 'inputs', min: 51, max: 99, step: 1 },
      { key: 'oversold', label: 'Oversold', kind: 'int', section: 'inputs', min: 1, max: 49, step: 1 },
      { key: 'color', label: 'Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'smc',
    name: 'Smart Money Concepts',
    shortName: 'SMC',
    group: 'Classic',
    category: 'Overlay',
    description: 'Market structure (BOS / CHoCH) & swing highs/lows',
    defaultParams: { swingLen: 10, color: '#089981', bearColor: '#f23645', lineWidth: 1.5 },
    fields: [
      { key: 'swingLen', label: 'Swing Length', kind: 'int', section: 'inputs', min: 3, max: 50, step: 1 },
      { key: 'color', label: 'Bullish Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bearish Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
];

const INDICATOR_META_MAP: Record<QuickIndicatorType, IndicatorMeta> = INDICATOR_CATALOG.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<QuickIndicatorType, IndicatorMeta>
);

export function getIndicatorMeta(type: QuickIndicatorType): IndicatorMeta {
  return INDICATOR_META_MAP[type];
}

let instanceSeq = 1;

export function createIndicatorInstance(
  type: QuickIndicatorType,
  existing: QuickIndicatorInstance[] = []
): QuickIndicatorInstance {
  const meta = getIndicatorMeta(type);
  const sameType = existing.filter((item) => item.type === type);
  let params: Record<string, QuickIndicatorParamValue> = { ...meta.defaultParams };

  if (meta.presets && meta.presets.length > 0) {
    const unused = meta.presets.find((preset) => {
      if ('length' in preset.params) {
        return !sameType.some((inst) => Number(inst.params.length) === Number(preset.params.length));
      }
      if ('anchor' in preset.params) {
        return !sameType.some((inst) => String(inst.params.anchor) === String(preset.params.anchor));
      }
      return false;
    });
    const chosen = unused ?? meta.presets[sameType.length % meta.presets.length];
    params = { ...params, ...chosen.params };
  }

  return {
    id: `ind-${type}-${Date.now().toString(36)}-${instanceSeq++}`,
    type,
    visible: true,
    params,
  };
}

export function clampIndicatorParam(field: IndicatorFieldDef, raw: QuickIndicatorParamValue): QuickIndicatorParamValue {
  if (field.kind === 'int') {
    const n = Number(raw);
    const base = Number.isFinite(n) ? Math.round(n) : field.min ?? 1;
    const min = field.min ?? -Infinity;
    const max = field.max ?? Infinity;
    return Math.max(min, Math.min(max, base));
  }
  if (field.kind === 'float') {
    const n = Number(raw);
    const base = Number.isFinite(n) ? n : field.min ?? 0.1;
    const min = field.min ?? -Infinity;
    const max = field.max ?? Infinity;
    return Math.round(Math.max(min, Math.min(max, base)) * 100) / 100;
  }
  if (field.kind === 'width') {
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0.5 && n <= 5 ? n : 1.5;
  }
  return String(raw);
}

export function getIndicatorColor(inst: QuickIndicatorInstance): string {
  const meta = getIndicatorMeta(inst.type);
  const c = inst.params.color;
  return typeof c === 'string' && c.length > 0 ? c : String(meta.defaultParams.color ?? '#2962ff');
}

function getStr(inst: QuickIndicatorInstance, key: string, fallback: string): string {
  const v = inst.params[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

function getSource(inst: QuickIndicatorInstance): IndicatorSource {
  const s = String(inst.params.source ?? 'close');
  if (s === 'open' || s === 'high' || s === 'low' || s === 'close' || s === 'hl2' || s === 'hlc3' || s === 'ohlc4') {
    return s;
  }
  return 'close';
}

function getNum(inst: QuickIndicatorInstance, key: string, fallback: number): number {
  const v = Number(inst.params[key]);
  return Number.isFinite(v) ? v : fallback;
}

export function formatIndicatorLabel(inst: QuickIndicatorInstance): string {
  const src = getSource(inst);
  const srcSuffix = src !== 'close' ? ` ${SOURCE_LABELS[src]}` : '';
  switch (inst.type) {
    case 'ema':
      return `EMA ${Math.max(1, Math.round(getNum(inst, 'length', 20)))}${srcSuffix}`;
    case 'sma':
      return `SMA ${Math.max(1, Math.round(getNum(inst, 'length', 50)))}${srcSuffix}`;
    case 'bb': {
      const len = Math.max(2, Math.round(getNum(inst, 'length', 20)));
      const mult = Math.round(getNum(inst, 'mult', 2) * 100) / 100;
      return `BB ${len}, ${mult}${srcSuffix}`;
    }
    case 'vwap': {
      const anchor = String(inst.params.anchor ?? 'month') as VwapAnchor;
      return `VWAP (${ANCHOR_SHORT[anchor] ?? 'M'})`;
    }
    case 'rsi':
      return `RSI ${Math.max(2, Math.round(getNum(inst, 'length', 14)))}${srcSuffix}`;
    case 'macd': {
      const fast = Math.max(2, Math.round(getNum(inst, 'fast', 12)));
      const slow = Math.max(3, Math.round(getNum(inst, 'slow', 26)));
      const sig = Math.max(1, Math.round(getNum(inst, 'signal', 9)));
      return `MACD ${fast},${slow},${sig}${srcSuffix}`;
    }
    case 'volume': {
      const maType = String(inst.params.maType ?? 'sma');
      const maLen = Math.max(1, Math.round(getNum(inst, 'maLength', 20)));
      return maType === 'none' ? 'Volume' : `Vol (${maType.toUpperCase()} ${maLen})`;
    }
    case 'wma':
      return `WMA ${Math.max(1, Math.round(getNum(inst, 'length', 20)))}${srcSuffix}`;
    case 'vwma':
      return `VWMA ${Math.max(1, Math.round(getNum(inst, 'length', 20)))}${srcSuffix}`;
    case 'dema':
      return `DEMA ${Math.max(1, Math.round(getNum(inst, 'length', 21)))}${srcSuffix}`;
    case 'hma':
      return `HMA ${Math.max(2, Math.round(getNum(inst, 'length', 21)))}${srcSuffix}`;
    case 'kc': {
      const len = Math.max(2, Math.round(getNum(inst, 'length', 20)));
      const mult = Math.round(getNum(inst, 'mult', 2) * 100) / 100;
      return `KC ${len}, ${mult}`;
    }
    case 'dc':
      return `DC ${Math.max(2, Math.round(getNum(inst, 'length', 20)))}`;
    case 'supertrend':
      return `Supertrend (${Math.round(getNum(inst, 'atrLength', 10))}, ${getNum(inst, 'factor', 3)})`;
    case 'psar':
      return `SAR (${getNum(inst, 'start', 0.02)}, ${getNum(inst, 'maxStep', 0.2)})`;
    case 'stoch': {
      const k = Math.max(2, Math.round(getNum(inst, 'kLength', 14)));
      const ks = Math.max(1, Math.round(getNum(inst, 'kSmooth', 1)));
      const ds = Math.max(1, Math.round(getNum(inst, 'dSmooth', 3)));
      return `Stoch ${k},${ks},${ds}`;
    }
    case 'atr':
      return `ATR ${Math.max(1, Math.round(getNum(inst, 'length', 14)))}`;
    case 'adx':
      return `ADX ${Math.max(2, Math.round(getNum(inst, 'diLength', 14)))},${Math.max(1, Math.round(getNum(inst, 'adxSmooth', 14)))}`;
    case 'cci':
      return `CCI ${Math.max(2, Math.round(getNum(inst, 'length', 20)))}`;
    case 'obv': {
      const ma = String(inst.params.showMa ?? 'none');
      return ma === 'none' ? 'OBV' : `OBV (${ma.toUpperCase()} ${Math.round(getNum(inst, 'maLength', 20))})`;
    }
    case 'mfi':
      return `MFI ${Math.max(2, Math.round(getNum(inst, 'length', 14)))}`;
    case 'smc':
      return `SMC (${Math.max(3, Math.round(getNum(inst, 'swingLen', 10)))})`;
  }
}

export function getSourceValue(bar: OHLCVBar, source: IndicatorSource): number {
  switch (source) {
    case 'open':
      return bar.open;
    case 'high':
      return bar.high;
    case 'low':
      return bar.low;
    case 'hl2':
      return (bar.high + bar.low) / 2;
    case 'hlc3':
      return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) / 4;
    case 'close':
    default:
      return bar.close;
  }
}

function getVwapAnchorKey(bar: OHLCVBar, anchor: VwapAnchor): string {
  if (anchor === 'day') return bar.date.slice(0, 10);
  if (anchor === 'week') {
    const weekIdx = Math.floor((bar.time + 345600) / 604800);
    return `w-${weekIdx}`;
  }
  return bar.date.slice(0, 7);
}

const cleanVal = (v: number): number | null => (Number.isFinite(v) ? v : null);

function newAtrState() {
  return { prevClose: NaN, rma: { prev: NaN, count: 0, seedSum: 0 } };
}

function newEmaState() {
  return { prev: NaN, count: 0, seedSum: 0 };
}

function newStState(): SupertrendState {
  return {
    atr: newAtrState(),
    prevUpper: NaN,
    prevLower: NaN,
    prevClose: NaN,
    prevDir: 1,
    prevSt: NaN,
    initialized: false,
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(41, 98, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(41, 98, 255, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function computeQuickIndicators(
  bars: OHLCVBar[],
  instances: QuickIndicatorInstance[]
): QuickIndicatorOutput {
  const plots: PlotSeries[] = [];
  const hlines: HLineDef[] = [];
  const plotShapes: PlotShapeDef[] = [];
  const bgColors: BgColorEvent[] = [];
  if (bars.length === 0 || instances.length === 0) {
    return { plots, hlines, plotShapes, bgColors };
  }

  for (const inst of instances) {
    if (!inst.visible) continue;
    const src = getSource(inst);
    const color = getIndicatorColor(inst);
    const bearColor = getStr(inst, 'bearColor', '#f23645');
    const lineWidth = Math.max(0.5, Math.min(4, getNum(inst, 'lineWidth', 1.5)));
    const label = formatIndicatorLabel(inst);

    // ---- Classic Indicators ----
    if (inst.type === 'ema') {
      const length = Math.max(1, Math.round(getNum(inst, 'length', 20)));
      const st = newEmaState();
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepEma(st, getSourceValue(b, src), length))),
      });
    } else if (inst.type === 'sma') {
      const length = Math.max(1, Math.round(getNum(inst, 'length', 50)));
      const st = { values: [] as number[] };
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepSma(st, getSourceValue(b, src), length))),
      });
    } else if (inst.type === 'bb') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 20)));
      const mult = Math.max(0.1, getNum(inst, 'mult', 2));
      const smaSt = { values: [] as number[] };
      const sdSt = { values: [] as number[] };
      const basis: Array<number | null> = [];
      const upper: Array<number | null> = [];
      const lower: Array<number | null> = [];
      for (const b of bars) {
        const val = getSourceValue(b, src);
        const m = stepSma(smaSt, val, length);
        const sd = stepStdev(sdSt, val, length);
        if (Number.isFinite(m) && Number.isFinite(sd)) {
          basis.push(m);
          upper.push(m + mult * sd);
          lower.push(m - mult * sd);
        } else {
          basis.push(null);
          upper.push(null);
          lower.push(null);
        }
      }
      plots.push(
        { id: `qi-${inst.id}-upper`, title: `${label} Upper`, color, linewidth: lineWidth, style: 'line', overlay: true, values: upper },
        { id: `qi-${inst.id}-basis`, title: `${label} Basis`, color: '#787b86', linewidth: Math.max(0.8, lineWidth), style: 'line', overlay: true, values: basis },
        { id: `qi-${inst.id}-lower`, title: `${label} Lower`, color, linewidth: lineWidth, style: 'line', overlay: true, values: lower }
      );
    } else if (inst.type === 'vwap') {
      const rawAnchor = String(inst.params.anchor ?? 'month');
      const anchor: VwapAnchor = rawAnchor === 'day' || rawAnchor === 'week' ? rawAnchor : 'month';
      let cumPV = 0;
      let cumVol = 0;
      let lastKey = '';
      const values = bars.map((b) => {
        const key = getVwapAnchorKey(b, anchor);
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
      plots.push({ id: `qi-${inst.id}`, title: label, color, linewidth: lineWidth, style: 'line', overlay: true, values });
    } else if (inst.type === 'rsi') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 14)));
      const ob = Math.max(51, Math.min(99, Math.round(getNum(inst, 'overbought', 70))));
      const os = Math.max(1, Math.min(49, Math.round(getNum(inst, 'oversold', 30))));
      const st = { prevSrc: NaN, avgGain: NaN, avgLoss: NaN, count: 0, gainSum: 0, lossSum: 0 };
      const paneId = `qi-${inst.id}`;
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: false,
        paneId,
        paneTitle: label,
        values: bars.map((b) => cleanVal(stepRsi(st, getSourceValue(b, src), length))),
      });
      hlines.push(
        { id: `qi-${inst.id}-ob`, price: ob, title: `OB ${ob}`, color: '#787b86', linestyle: 'dashed', overlay: false, paneId },
        { id: `qi-${inst.id}-os`, price: os, title: `OS ${os}`, color: '#787b86', linestyle: 'dashed', overlay: false, paneId }
      );
    } else if (inst.type === 'macd') {
      const fast = Math.max(2, Math.round(getNum(inst, 'fast', 12)));
      const slow = Math.max(3, Math.round(getNum(inst, 'slow', 26)));
      const signal = Math.max(1, Math.round(getNum(inst, 'signal', 9)));
      const signalColor = getStr(inst, 'signalColor', '#ff9800');
      const st = { fast: newEmaState(), slow: newEmaState(), signal: newEmaState() };
      const macdVals: Array<number | null> = [];
      const sigVals: Array<number | null> = [];
      const histVals: Array<number | null> = [];
      for (const b of bars) {
        const [m, s, h] = stepMacd(st, getSourceValue(b, src), fast, slow, signal);
        macdVals.push(cleanVal(m));
        sigVals.push(cleanVal(s));
        histVals.push(cleanVal(h));
      }
      const paneId = `qi-${inst.id}`;
      plots.push(
        { id: `qi-${inst.id}-hist`, title: `${label} Hist`, color: '#089981', linewidth: Math.max(1, lineWidth * 0.85), style: 'histogram', overlay: false, paneId, paneTitle: label, values: histVals },
        { id: `qi-${inst.id}-line`, title: label, color, linewidth: lineWidth, style: 'line', overlay: false, paneId, paneTitle: label, values: macdVals },
        { id: `qi-${inst.id}-sig`, title: 'Signal', color: signalColor, linewidth: Math.max(1, lineWidth * 0.9), style: 'line', overlay: false, paneId, paneTitle: label, values: sigVals }
      );
      hlines.push({ id: `qi-${inst.id}-zero`, price: 0, title: '0', color: '#787b86', linestyle: 'dotted', overlay: false, paneId });
    } else if (inst.type === 'volume') {
      const maType = String(inst.params.maType ?? 'sma');
      const maLen = Math.max(1, Math.round(getNum(inst, 'maLength', 20)));
      const volBearColor = getStr(inst, 'bearColor', '#e53945');
      const maColor = getStr(inst, 'maColor', '#2962ff');
      const volValues: Array<number | null> = [];
      const volColors: string[] = [];
      const maValues: Array<number | null> = [];
      const smaSt = { values: [] as number[] };
      const emaSt = newEmaState();

      for (const b of bars) {
        const v = Number.isFinite(b.volume) ? Math.max(0, b.volume) : 0;
        volValues.push(v);
        volColors.push(hexToRgba(b.close >= b.open ? color : volBearColor, 0.72));
        if (maType === 'sma') {
          maValues.push(cleanVal(stepSma(smaSt, v, maLen)));
        } else if (maType === 'ema') {
          maValues.push(cleanVal(stepEma(emaSt, v, maLen)));
        }
      }

      const paneId = `qi-${inst.id}`;
      plots.push({
        id: `qi-${inst.id}-vol`,
        title: 'Volume',
        color,
        linewidth: 1,
        style: 'histogram',
        overlay: false,
        paneId,
        paneTitle: label,
        values: volValues,
        barColors: volColors,
      });

      if (maType !== 'none') {
        plots.push({
          id: `qi-${inst.id}-vol-ma`,
          title: `Vol ${maType.toUpperCase()} ${maLen}`,
          color: maColor,
          linewidth: lineWidth,
          style: 'line',
          overlay: false,
          paneId,
          paneTitle: label,
          values: maValues,
        });
      }
    } else if (inst.type === 'wma') {
      const length = Math.max(1, Math.round(getNum(inst, 'length', 20)));
      const st = { values: [] as number[] };
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepWma(st, getSourceValue(b, src), length))),
      });
    } else if (inst.type === 'vwma') {
      const length = Math.max(1, Math.round(getNum(inst, 'length', 20)));
      const pvSt = { values: [] as number[] };
      const vSt = { values: [] as number[] };
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: true,
        values: bars.map((b) => cleanVal(stepVwma(pvSt, vSt, getSourceValue(b, src), Math.max(0, b.volume || 0), length))),
      });
    } else if (inst.type === 'dema') {
      const length = Math.max(1, Math.round(getNum(inst, 'length', 21)));
      const e1St = newEmaState();
      const e2St = newEmaState();
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: true,
        values: bars.map((b) => {
          const e1 = stepEma(e1St, getSourceValue(b, src), length);
          if (!Number.isFinite(e1)) return null;
          const e2 = stepEma(e2St, e1, length);
          return cleanVal(2 * e1 - e2);
        }),
      });
    } else if (inst.type === 'hma') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 21)));
      const halfLen = Math.max(1, Math.floor(length / 2));
      const sqrtLen = Math.max(1, Math.round(Math.sqrt(length)));
      const wHalf = { values: [] as number[] };
      const wFull = { values: [] as number[] };
      const wDiff = { values: [] as number[] };
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: true,
        values: bars.map((b) => {
          const v = getSourceValue(b, src);
          const h = stepWma(wHalf, v, halfLen);
          const f = stepWma(wFull, v, length);
          if (!Number.isFinite(h) || !Number.isFinite(f)) return null;
          return cleanVal(stepWma(wDiff, 2 * h - f, sqrtLen));
        }),
      });
    } else if (inst.type === 'kc') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 20)));
      const atrLength = Math.max(1, Math.round(getNum(inst, 'atrLength', 10)));
      const mult = Math.max(0.1, getNum(inst, 'mult', 2));
      const emaSt = newEmaState();
      const atrSt = newAtrState();
      const basis: Array<number | null> = [];
      const upper: Array<number | null> = [];
      const lower: Array<number | null> = [];
      for (const b of bars) {
        const m = stepEma(emaSt, getSourceValue(b, src), length);
        const a = stepAtr(atrSt, b.high, b.low, b.close, atrLength);
        if (Number.isFinite(m) && Number.isFinite(a)) {
          basis.push(m);
          upper.push(m + mult * a);
          lower.push(m - mult * a);
        } else {
          basis.push(null);
          upper.push(null);
          lower.push(null);
        }
      }
      plots.push(
        { id: `qi-${inst.id}-upper`, title: `${label} Upper`, color, linewidth: lineWidth, style: 'line', overlay: true, values: upper },
        { id: `qi-${inst.id}-basis`, title: `${label} Basis`, color: '#787b86', linewidth: Math.max(0.8, lineWidth), style: 'line', overlay: true, values: basis },
        { id: `qi-${inst.id}-lower`, title: `${label} Lower`, color, linewidth: lineWidth, style: 'line', overlay: true, values: lower }
      );
    } else if (inst.type === 'dc') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 20)));
      const hSt = { values: [] as number[] };
      const lSt = { values: [] as number[] };
      const upper: Array<number | null> = [];
      const lower: Array<number | null> = [];
      const mid: Array<number | null> = [];
      for (const b of bars) {
        const hi = stepHighest(hSt, b.high, length);
        const lo = stepLowest(lSt, b.low, length);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          upper.push(hi);
          lower.push(lo);
          mid.push((hi + lo) / 2);
        } else {
          upper.push(null);
          lower.push(null);
          mid.push(null);
        }
      }
      plots.push(
        { id: `qi-${inst.id}-upper`, title: `${label} Upper`, color, linewidth: lineWidth, style: 'line', overlay: true, values: upper },
        { id: `qi-${inst.id}-mid`, title: `${label} Mid`, color: '#787b86', linewidth: Math.max(0.8, lineWidth), style: 'line', overlay: true, values: mid },
        { id: `qi-${inst.id}-lower`, title: `${label} Lower`, color, linewidth: lineWidth, style: 'line', overlay: true, values: lower }
      );
    } else if (inst.type === 'supertrend') {
      const atrLength = Math.max(2, Math.round(getNum(inst, 'atrLength', 10)));
      const factor = Math.max(0.5, getNum(inst, 'factor', 3));
      const st = newStState();
      const bullArr: Array<number | null> = [];
      const bearArr: Array<number | null> = [];
      for (const b of bars) {
        const [val, dir] = stepSupertrend(st, b.high, b.low, b.close, factor, atrLength);
        if (Number.isFinite(val)) {
          if (dir < 0) {
            bullArr.push(val);
            bearArr.push(null);
          } else {
            bullArr.push(null);
            bearArr.push(val);
          }
        } else {
          bullArr.push(null);
          bearArr.push(null);
        }
      }
      plots.push(
        { id: `qi-${inst.id}-bull`, title: `${label} Bull`, color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullArr },
        { id: `qi-${inst.id}-bear`, title: `${label} Bear`, color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearArr }
      );
    } else if (inst.type === 'psar') {
      const start = Math.max(0.001, getNum(inst, 'start', 0.02));
      const inc = Math.max(0.001, getNum(inst, 'increment', 0.02));
      const maxAf = Math.max(start, getNum(inst, 'maxStep', 0.2));
      const sarVals: Array<number | null> = [];
      const sarColors: string[] = [];
      let isUp = true;
      let af = start;
      let ep = bars[0].high;
      let sar = bars[0].low;
      sarVals.push(null);
      sarColors.push(color);
      for (let i = 1; i < bars.length; i++) {
        const cur = bars[i];
        const prev = bars[i - 1];
        const prev2 = i >= 2 ? bars[i - 2] : prev;
        let nextSar = sar + af * (ep - sar);
        if (isUp) {
          nextSar = Math.min(nextSar, prev.low, prev2.low);
          if (cur.low < nextSar) {
            isUp = false;
            nextSar = ep;
            ep = cur.low;
            af = start;
          } else if (cur.high > ep) {
            ep = cur.high;
            af = Math.min(maxAf, af + inc);
          }
        } else {
          nextSar = Math.max(nextSar, prev.high, prev2.high);
          if (cur.high > nextSar) {
            isUp = true;
            nextSar = ep;
            ep = cur.high;
            af = start;
          } else if (cur.low < ep) {
            ep = cur.low;
            af = Math.min(maxAf, af + inc);
          }
        }
        sar = nextSar;
        sarVals.push(cleanVal(sar));
        sarColors.push(isUp ? color : bearColor);
      }
      plots.push({
        id: `qi-${inst.id}-sar`,
        title: label,
        color,
        linewidth: Math.max(1.5, Math.min(3.5, lineWidth)),
        style: 'circles',
        overlay: true,
        values: sarVals,
        barColors: sarColors,
      });
    } else if (inst.type === 'stoch') {
      const kLen = Math.max(2, Math.round(getNum(inst, 'kLength', 14)));
      const kSmooth = Math.max(1, Math.round(getNum(inst, 'kSmooth', 1)));
      const dSmooth = Math.max(1, Math.round(getNum(inst, 'dSmooth', 3)));
      const ob = Math.max(51, Math.min(99, Math.round(getNum(inst, 'overbought', 80))));
      const os = Math.max(1, Math.min(49, Math.round(getNum(inst, 'oversold', 20))));
      const dColor = getStr(inst, 'dColor', '#ff9800');
      const hiSt = { values: [] as number[] };
      const loSt = { values: [] as number[] };
      const kSma = { values: [] as number[] };
      const dSma = { values: [] as number[] };
      const kVals: Array<number | null> = [];
      const dVals: Array<number | null> = [];
      for (const b of bars) {
        const hh = stepHighest(hiSt, b.high, kLen);
        const ll = stepLowest(loSt, b.low, kLen);
        if (!Number.isFinite(hh) || !Number.isFinite(ll)) {
          kVals.push(null);
          dVals.push(null);
          continue;
        }
        const rawK = hh === ll ? 50 : ((b.close - ll) / (hh - ll)) * 100;
        const k = kSmooth > 1 ? stepSma(kSma, rawK, kSmooth) : rawK;
        const d = Number.isFinite(k) ? stepSma(dSma, k, dSmooth) : NaN;
        kVals.push(cleanVal(k));
        dVals.push(cleanVal(d));
      }
      const paneId = `qi-${inst.id}`;
      plots.push(
        { id: `qi-${inst.id}-k`, title: '%K', color, linewidth: lineWidth, style: 'line', overlay: false, paneId, paneTitle: label, values: kVals },
        { id: `qi-${inst.id}-d`, title: '%D', color: dColor, linewidth: Math.max(1, lineWidth * 0.9), style: 'line', overlay: false, paneId, paneTitle: label, values: dVals }
      );
      hlines.push(
        { id: `qi-${inst.id}-ob`, price: ob, title: `OB ${ob}`, color: '#787b86', linestyle: 'dashed', overlay: false, paneId },
        { id: `qi-${inst.id}-os`, price: os, title: `OS ${os}`, color: '#787b86', linestyle: 'dashed', overlay: false, paneId }
      );
    } else if (inst.type === 'atr') {
      const length = Math.max(1, Math.round(getNum(inst, 'length', 14)));
      const atrSt = newAtrState();
      const paneId = `qi-${inst.id}`;
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: false,
        paneId,
        paneTitle: label,
        values: bars.map((b) => cleanVal(stepAtr(atrSt, b.high, b.low, b.close, length))),
      });
    } else if (inst.type === 'adx') {
      const diLen = Math.max(2, Math.round(getNum(inst, 'diLength', 14)));
      const adxSmooth = Math.max(1, Math.round(getNum(inst, 'adxSmooth', 14)));
      const plusColor = getStr(inst, 'plusColor', '#089981');
      const minusColor = getStr(inst, 'minusColor', '#f23645');
      const dmiSt: DmiState = {
        prevHigh: NaN,
        prevLow: NaN,
        prevClose: NaN,
        trRma: newEmaState(),
        plusDmRma: newEmaState(),
        minusDmRma: newEmaState(),
        adxRma: newEmaState(),
        hasPrev: false,
      };
      const adxVals: Array<number | null> = [];
      const plusVals: Array<number | null> = [];
      const minusVals: Array<number | null> = [];
      for (const b of bars) {
        const [pDi, mDi, adx] = stepDmi(dmiSt, b.high, b.low, b.close, diLen, adxSmooth);
        plusVals.push(cleanVal(pDi));
        minusVals.push(cleanVal(mDi));
        adxVals.push(cleanVal(adx));
      }
      const paneId = `qi-${inst.id}`;
      plots.push(
        { id: `qi-${inst.id}-adx`, title: 'ADX', color, linewidth: lineWidth, style: 'line', overlay: false, paneId, paneTitle: label, values: adxVals },
        { id: `qi-${inst.id}-plus`, title: '+DI', color: plusColor, linewidth: Math.max(1, lineWidth * 0.85), style: 'line', overlay: false, paneId, paneTitle: label, values: plusVals },
        { id: `qi-${inst.id}-minus`, title: '-DI', color: minusColor, linewidth: Math.max(1, lineWidth * 0.85), style: 'line', overlay: false, paneId, paneTitle: label, values: minusVals }
      );
      hlines.push({ id: `qi-${inst.id}-thr`, price: 25, title: '25', color: '#787b86', linestyle: 'dashed', overlay: false, paneId });
    } else if (inst.type === 'cci') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 20)));
      const st = { values: [] as number[] };
      const paneId = `qi-${inst.id}`;
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: false,
        paneId,
        paneTitle: label,
        values: bars.map((b) => cleanVal(stepCci(st, getSourceValue(b, src), length))),
      });
      hlines.push(
        { id: `qi-${inst.id}-ob`, price: 100, title: '100', color: '#787b86', linestyle: 'dashed', overlay: false, paneId },
        { id: `qi-${inst.id}-z`, price: 0, title: '0', color: '#787b86', linestyle: 'dotted', overlay: false, paneId },
        { id: `qi-${inst.id}-os`, price: -100, title: '-100', color: '#787b86', linestyle: 'dashed', overlay: false, paneId }
      );
    } else if (inst.type === 'obv') {
      const showMa = String(inst.params.showMa ?? 'none');
      const maLen = Math.max(2, Math.round(getNum(inst, 'maLength', 20)));
      const maColor = getStr(inst, 'maColor', '#ff9800');
      const obvSt = { prevClose: NaN, obv: 0 };
      const smaSt = { values: [] as number[] };
      const emaSt = newEmaState();
      const obvVals: Array<number | null> = [];
      const maVals: Array<number | null> = [];
      for (const b of bars) {
        const v = stepObv(obvSt, b.close, Math.max(0, b.volume || 0));
        obvVals.push(cleanVal(v));
        if (showMa === 'sma') maVals.push(cleanVal(stepSma(smaSt, v, maLen)));
        else if (showMa === 'ema') maVals.push(cleanVal(stepEma(emaSt, v, maLen)));
      }
      const paneId = `qi-${inst.id}`;
      plots.push({
        id: `qi-${inst.id}`,
        title: 'OBV',
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: false,
        paneId,
        paneTitle: label,
        values: obvVals,
      });
      if (showMa !== 'none') {
        plots.push({
          id: `qi-${inst.id}-ma`,
          title: `OBV ${showMa.toUpperCase()} ${maLen}`,
          color: maColor,
          linewidth: Math.max(1, lineWidth * 0.9),
          style: 'line',
          overlay: false,
          paneId,
          paneTitle: label,
          values: maVals,
        });
      }
    } else if (inst.type === 'mfi') {
      const length = Math.max(2, Math.round(getNum(inst, 'length', 14)));
      const ob = Math.max(51, Math.min(99, Math.round(getNum(inst, 'overbought', 80))));
      const os = Math.max(1, Math.min(49, Math.round(getNum(inst, 'oversold', 20))));
      const mfiSt = { prevTyp: NaN, pos: [] as number[], neg: [] as number[] };
      const paneId = `qi-${inst.id}`;
      plots.push({
        id: `qi-${inst.id}`,
        title: label,
        color,
        linewidth: lineWidth,
        style: 'line',
        overlay: false,
        paneId,
        paneTitle: label,
        values: bars.map((b) => cleanVal(stepMfi(mfiSt, (b.high + b.low + b.close) / 3, Math.max(0, b.volume || 0), length))),
      });
      hlines.push(
        { id: `qi-${inst.id}-ob`, price: ob, title: `OB ${ob}`, color: '#787b86', linestyle: 'dashed', overlay: false, paneId },
        { id: `qi-${inst.id}-os`, price: os, title: `OS ${os}`, color: '#787b86', linestyle: 'dashed', overlay: false, paneId }
      );
    } else if (inst.type === 'smc') {
      const swingLen = Math.max(3, Math.round(getNum(inst, 'swingLen', 10)));
      const highs: Array<number | null> = [];
      const lows: Array<number | null> = [];
      const bullBosBars: number[] = [];
      const bearBosBars: number[] = [];
      const bullChochBars: number[] = [];
      const bearChochBars: number[] = [];
      let trend: 1 | -1 | 0 = 0;

      for (let i = 0; i < bars.length; i++) {
        let maxH = -Infinity;
        let minL = Infinity;
        const start = Math.max(0, i - swingLen);
        for (let j = start; j <= i; j++) {
          if (bars[j].high > maxH) maxH = bars[j].high;
          if (bars[j].low < minL) minL = bars[j].low;
        }
        highs.push(cleanVal(maxH));
        lows.push(cleanVal(minL));

        if (i > 0) {
          const prevHigh = highs[i - 1];
          const prevLow = lows[i - 1];
          const prevClose = bars[i - 1].close;
          const curClose = bars[i].close;

          if (prevHigh !== null && prevClose <= prevHigh && curClose > prevHigh) {
            if (trend === -1) {
              bullChochBars.push(i);
            } else {
              bullBosBars.push(i);
            }
            trend = 1;
          } else if (prevLow !== null && prevClose >= prevLow && curClose < prevLow) {
            if (trend === 1) {
              bearChochBars.push(i);
            } else {
              bearBosBars.push(i);
            }
            trend = -1;
          }
        }
      }

      plots.push(
        { id: `qi-${inst.id}-high`, title: `${label} Swing High`, color, linewidth: lineWidth, style: 'line', overlay: true, values: highs },
        { id: `qi-${inst.id}-low`, title: `${label} Swing Low`, color: bearColor, linewidth: lineWidth, style: 'line', overlay: true, values: lows }
      );
      if (bullBosBars.length > 0) {
        plotShapes.push({
          id: `qi-${inst.id}-bull-bos`,
          title: 'Bullish BOS',
          style: 'triangleup',
          location: 'belowbar',
          color,
          text: 'BOS',
          bars: bullBosBars,
        });
      }
      if (bullChochBars.length > 0) {
        plotShapes.push({
          id: `qi-${inst.id}-bull-choch`,
          title: 'Bullish CHoCH',
          style: 'triangleup',
          location: 'belowbar',
          color,
          text: 'CHoCH',
          bars: bullChochBars,
        });
      }
      if (bearBosBars.length > 0) {
        plotShapes.push({
          id: `qi-${inst.id}-bear-bos`,
          title: 'Bearish BOS',
          style: 'triangledown',
          location: 'abovebar',
          color: bearColor,
          text: 'BOS',
          bars: bearBosBars,
        });
      }
      if (bearChochBars.length > 0) {
        plotShapes.push({
          id: `qi-${inst.id}-bear-choch`,
          title: 'Bearish CHoCH',
          style: 'triangledown',
          location: 'abovebar',
          color: bearColor,
          text: 'CHoCH',
          bars: bearChochBars,
        });
      }
    }
  }

  return { plots, hlines, plotShapes, bgColors };
}

function sanitizeInstance(raw: unknown): QuickIndicatorInstance | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== 'string' || !(type in INDICATOR_META_MAP)) return null;
  const meta = INDICATOR_META_MAP[type as QuickIndicatorType];
  const rawParams = obj.params && typeof obj.params === 'object' ? (obj.params as Record<string, unknown>) : {};
  const params: Record<string, QuickIndicatorParamValue> = { ...meta.defaultParams };
  for (const field of meta.fields) {
    if (field.key in rawParams) {
      params[field.key] = clampIndicatorParam(field, rawParams[field.key] as QuickIndicatorParamValue);
    }
  }
  return {
    id: typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : `ind-${type}-${instanceSeq++}`,
    type: type as QuickIndicatorType,
    visible: obj.visible !== false,
    params,
  };
}

export function loadQuickIndicators(): QuickIndicatorInstance[] {
  try {
    const raw = window.localStorage.getItem(INDICATORS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: QuickIndicatorInstance[] = [];
    for (const item of parsed) {
      const cleaned = sanitizeInstance(item);
      if (cleaned) result.push(cleaned);
    }
    return result;
  } catch {
    return [];
  }
}

export function saveQuickIndicators(instances: QuickIndicatorInstance[]): void {
  try {
    window.localStorage.setItem(INDICATORS_STORAGE_KEY, JSON.stringify(instances));
  } catch {
    // Ignore storage quota errors
  }
}
