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

export type IndicatorGroup = 'Classic' | 'LuxAlgo';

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

  // ---- Top 10 LuxAlgo-Style Indicators ----
  {
    type: 'smc',
    name: 'Smart Money Concepts',
    shortName: 'SMC',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'BOS / CHoCH market structure',
    defaultParams: {
      swingLen: 10,
      structureMode: 'both',
      color: '#089981',
      bearColor: '#f23645',
      lineWidth: 1,
    },
    fields: [
      { key: 'swingLen', label: 'Swing Length', kind: 'int', section: 'inputs', min: 3, max: 60, step: 1 },
      {
        key: 'structureMode',
        label: 'Structure',
        kind: 'select',
        section: 'inputs',
        options: [
          { value: 'both', label: 'Swing + Internal' },
          { value: 'swing', label: 'Swing Only' },
        ],
      },
      { key: 'color', label: 'Bull Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'signals_overlays',
    name: 'Signals & Overlays',
    shortName: 'S&O',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Buy/Sell signals + trend cloud',
    defaultParams: {
      sensitivity: 2.5,
      atrPeriod: 14,
      color: '#089981',
      bearColor: '#f23645',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'sensitivity', label: 'Sensitivity', kind: 'float', section: 'inputs', min: 0.5, max: 8, step: 0.1 },
      { key: 'atrPeriod', label: 'ATR Period', kind: 'int', section: 'inputs', min: 5, max: 50, step: 1 },
      { key: 'color', label: 'Bull Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'hypertrend',
    name: 'HyperTrend',
    shortName: 'HTrend',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Adaptive trend channel + flips',
    defaultParams: {
      factor: 3,
      slope: 14,
      color: '#089981',
      bearColor: '#f23645',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'factor', label: 'Channel Factor', kind: 'float', section: 'inputs', min: 0.5, max: 10, step: 0.1 },
      { key: 'slope', label: 'Slope Smoothing', kind: 'int', section: 'inputs', min: 2, max: 60, step: 1 },
      { key: 'color', label: 'Bull Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'supertrend_ai',
    name: 'SuperTrend AI',
    shortName: 'ST-AI',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Adaptive clustered SuperTrend',
    defaultParams: {
      atrPeriod: 10,
      minFactor: 1,
      maxFactor: 5,
      factorStep: 0.5,
      perfAlpha: 10,
      color: '#089981',
      bearColor: '#f23645',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'atrPeriod', label: 'ATR Length', kind: 'int', section: 'inputs', min: 3, max: 50, step: 1 },
      { key: 'minFactor', label: 'Min Factor', kind: 'float', section: 'inputs', min: 0.5, max: 8, step: 0.5 },
      { key: 'maxFactor', label: 'Max Factor', kind: 'float', section: 'inputs', min: 1, max: 12, step: 0.5 },
      { key: 'factorStep', label: 'Factor Step', kind: 'float', section: 'inputs', min: 0.25, max: 2, step: 0.25 },
      { key: 'perfAlpha', label: 'Performance Memory', kind: 'int', section: 'inputs', min: 2, max: 50, step: 1 },
      { key: 'color', label: 'Bull Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'trendlines_breaks',
    name: 'Trendlines with Breaks',
    shortName: 'TLB',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Dynamic pivot trendline breaks',
    defaultParams: {
      length: 14,
      mult: 1,
      color: '#26a69a',
      bearColor: '#f23645',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'length', label: 'Pivot Length', kind: 'int', section: 'inputs', min: 3, max: 60, step: 1 },
      { key: 'mult', label: 'Slope Mult', kind: 'float', section: 'inputs', min: 0.1, max: 5, step: 0.1 },
      { key: 'color', label: 'Support / Break Up', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Resist / Break Dn', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'fvg',
    name: 'Fair Value Gaps',
    shortName: 'FVG',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Unmitigated 3-bar imbalances',
    defaultParams: {
      threshold: 0.2,
      color: '#089981',
      bearColor: '#f23645',
      lineWidth: 1,
    },
    fields: [
      { key: 'threshold', label: 'Min ATR Mult', kind: 'float', section: 'inputs', min: 0, max: 3, step: 0.05 },
      { key: 'color', label: 'Bull FVG Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear FVG Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'order_blocks',
    name: 'Order Blocks',
    shortName: 'OB',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Active supply / demand blocks',
    defaultParams: {
      length: 10,
      mitigation: 'close',
      color: '#2962ff',
      bearColor: '#f23645',
      lineWidth: 1,
    },
    fields: [
      { key: 'length', label: 'Swing Length', kind: 'int', section: 'inputs', min: 3, max: 50, step: 1 },
      {
        key: 'mitigation',
        label: 'Mitigation',
        kind: 'select',
        section: 'inputs',
        options: [
          { value: 'close', label: 'Candle Close' },
          { value: 'wick', label: 'High / Low Wick' },
        ],
      },
      { key: 'color', label: 'Bull OB Color', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Bear OB Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'liquidity_sweeps',
    name: 'Liquidity Sweeps',
    shortName: 'Liq',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Stop-hunt wick reversals',
    defaultParams: {
      length: 12,
      color: '#00bcd4',
      bearColor: '#ff9800',
      lineWidth: 1,
    },
    fields: [
      { key: 'length', label: 'Lookback Length', kind: 'int', section: 'inputs', min: 4, max: 60, step: 1 },
      { key: 'color', label: 'Sell-Side Sweep', kind: 'color', section: 'style' },
      { key: 'bearColor', label: 'Buy-Side Sweep', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'oscillator_matrix',
    name: 'Oscillator Matrix',
    shortName: 'OscM',
    group: 'LuxAlgo',
    category: 'Oscillator',
    description: 'HyperWave + Money Flow hist',
    defaultParams: {
      length: 14,
      smooth: 5,
      color: '#2962ff',
      signalColor: '#ff9800',
      lineWidth: 1.5,
    },
    fields: [
      { key: 'length', label: 'Length', kind: 'int', section: 'inputs', min: 4, max: 100, step: 1 },
      { key: 'smooth', label: 'Signal Smooth', kind: 'int', section: 'inputs', min: 2, max: 30, step: 1 },
      { key: 'color', label: 'HyperWave Color', kind: 'color', section: 'style' },
      { key: 'signalColor', label: 'Signal Color', kind: 'color', section: 'style' },
      { key: 'lineWidth', label: 'Line Width', kind: 'width', section: 'style' },
    ],
  },
  {
    type: 'predictive_ranges',
    name: 'Predictive Ranges',
    shortName: 'PR',
    group: 'LuxAlgo',
    category: 'Overlay',
    description: 'Dynamic R1/R2 & S1/S2 bands',
    defaultParams: {
      length: 100,
      mult: 4,
      color: '#ab47bc',
      lineWidth: 1,
    },
    fields: [
      { key: 'length', label: 'ATR Length', kind: 'int', section: 'inputs', min: 10, max: 300, step: 5 },
      { key: 'mult', label: 'Range Mult', kind: 'float', section: 'inputs', min: 1, max: 12, step: 0.5 },
      { key: 'color', label: 'Center Color', kind: 'color', section: 'style' },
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
      return `SMC (${Math.round(getNum(inst, 'swingLen', 10))})`;
    case 'signals_overlays':
      return `S&O (${getNum(inst, 'sensitivity', 2.5)})`;
    case 'hypertrend':
      return `HyperTrend (${getNum(inst, 'factor', 3)})`;
    case 'supertrend_ai':
      return `ST-AI (${getNum(inst, 'minFactor', 1)}-${getNum(inst, 'maxFactor', 5)})`;
    case 'trendlines_breaks':
      return `TLB (${Math.round(getNum(inst, 'length', 14))})`;
    case 'fvg':
      return `FVG (${getNum(inst, 'threshold', 0.2)})`;
    case 'order_blocks':
      return `OB (${Math.round(getNum(inst, 'length', 10))})`;
    case 'liquidity_sweeps':
      return `Liq Sweeps (${Math.round(getNum(inst, 'length', 12))})`;
    case 'oscillator_matrix':
      return `Osc Matrix (${Math.round(getNum(inst, 'length', 14))})`;
    case 'predictive_ranges':
      return `PR (${Math.round(getNum(inst, 'length', 100))}, ${getNum(inst, 'mult', 4)})`;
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

function isPivotHigh(bars: OHLCVBar[], idx: number, len: number): boolean {
  if (idx < len || idx + len >= bars.length) return false;
  const h = bars[idx].high;
  for (let j = idx - len; j <= idx + len; j++) {
    if (j === idx) continue;
    if (bars[j].high >= h) return false;
  }
  return true;
}

function isPivotLow(bars: OHLCVBar[], idx: number, len: number): boolean {
  if (idx < len || idx + len >= bars.length) return false;
  const l = bars[idx].low;
  for (let j = idx - len; j <= idx + len; j++) {
    if (j === idx) continue;
    if (bars[j].low <= l) return false;
  }
  return true;
}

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

    // ---- 1. Smart Money Concepts (BOS / CHoCH + Swing/Internal Structure) ----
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
      const intLen = Math.max(2, Math.floor(swingLen / 2));
      const showInternal = getStr(inst, 'structureMode', 'both') === 'both';

      let sHigh: number | null = null;
      let sLow: number | null = null;
      let sHighBroken = false;
      let sLowBroken = false;
      let sTrend = 0;

      let iHigh: number | null = null;
      let iLow: number | null = null;
      let iHighBroken = false;
      let iLowBroken = false;

      const sHighArr: Array<number | null> = [];
      const sLowArr: Array<number | null> = [];
      const iHighArr: Array<number | null> = [];
      const iLowArr: Array<number | null> = [];
      const bullBreaks: number[] = [];
      const bearBreaks: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const pivIdx = i - swingLen;
        if (pivIdx >= swingLen) {
          if (isPivotHigh(bars, pivIdx, swingLen)) {
            sHigh = bars[pivIdx].high;
            sHighBroken = false;
          }
          if (isPivotLow(bars, pivIdx, swingLen)) {
            sLow = bars[pivIdx].low;
            sLowBroken = false;
          }
        }
        if (sHigh !== null && !sHighBroken && b.close > sHigh) {
          sHighBroken = true;
          bullBreaks.push(i);
          bgColors.push({ barIndex: i, color: hexToRgba(color, sTrend === -1 ? 0.14 : 0.08) });
          sTrend = 1;
        }
        if (sLow !== null && !sLowBroken && b.close < sLow) {
          sLowBroken = true;
          bearBreaks.push(i);
          bgColors.push({ barIndex: i, color: hexToRgba(bearColor, sTrend === 1 ? 0.14 : 0.08) });
          sTrend = -1;
        }
        sHighArr.push(sHighBroken ? null : sHigh);
        sLowArr.push(sLowBroken ? null : sLow);

        if (showInternal) {
          const iPivIdx = i - intLen;
          if (iPivIdx >= intLen) {
            if (isPivotHigh(bars, iPivIdx, intLen)) {
              iHigh = bars[iPivIdx].high;
              iHighBroken = false;
            }
            if (isPivotLow(bars, iPivIdx, intLen)) {
              iLow = bars[iPivIdx].low;
              iLowBroken = false;
            }
          }
          if (iHigh !== null && !iHighBroken && b.close > iHigh) iHighBroken = true;
          if (iLow !== null && !iLowBroken && b.close < iLow) iLowBroken = true;
          iHighArr.push(iHighBroken ? null : iHigh);
          iLowArr.push(iLowBroken ? null : iLow);
        }
      }

      plots.push(
        { id: `qi-${inst.id}-sh`, title: 'SMC Swing High', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: sHighArr },
        { id: `qi-${inst.id}-sl`, title: 'SMC Swing Low', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: sLowArr }
      );
      if (showInternal) {
        plots.push(
          { id: `qi-${inst.id}-ih`, title: 'SMC Internal High', color: hexToRgba(bearColor, 0.55), linewidth: Math.max(0.8, lineWidth * 0.8), style: 'linebr', overlay: true, values: iHighArr },
          { id: `qi-${inst.id}-il`, title: 'SMC Internal Low', color: hexToRgba(color, 0.55), linewidth: Math.max(0.8, lineWidth * 0.8), style: 'linebr', overlay: true, values: iLowArr }
        );
      }
      plotShapes.push(
        { id: `qi-${inst.id}-bull`, title: 'Bull BOS/CHoCH', style: 'triangleup', location: 'belowbar', color, text: 'BOS', bars: bullBreaks },
        { id: `qi-${inst.id}-bear`, title: 'Bear BOS/CHoCH', style: 'triangledown', location: 'abovebar', color: bearColor, text: 'BOS', bars: bearBreaks }
      );

    // ---- 2. Signals & Overlays (Adaptive Trend Cloud + Buy/Sell Signals) ----
    } else if (inst.type === 'signals_overlays') {
      const sens = Math.max(0.5, getNum(inst, 'sensitivity', 2.5));
      const atrPeriod = Math.max(5, Math.round(getNum(inst, 'atrPeriod', 14)));
      const atrSt = newAtrState();
      const emaSt = newEmaState();
      let dir = 1;
      let stop = NaN;
      const bullLine: Array<number | null> = [];
      const bearLine: Array<number | null> = [];
      const upperBand: Array<number | null> = [];
      const lowerBand: Array<number | null> = [];
      const buys: number[] = [];
      const sells: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const atr = stepAtr(atrSt, b.high, b.low, b.close, atrPeriod);
        const basis = stepEma(emaSt, b.close, Math.max(8, atrPeriod));
        if (!Number.isFinite(atr) || !Number.isFinite(basis)) {
          bullLine.push(null);
          bearLine.push(null);
          upperBand.push(null);
          lowerBand.push(null);
          continue;
        }
        const nLoss = sens * atr;
        if (!Number.isFinite(stop)) {
          stop = b.close - nLoss;
          dir = 1;
        } else {
          const prevDir = dir;
          if (b.close > stop) {
            stop = prevDir === 1 ? Math.max(stop, b.close - nLoss) : b.close - nLoss;
            dir = 1;
          } else {
            stop = prevDir === -1 ? Math.min(stop, b.close + nLoss) : b.close + nLoss;
            dir = -1;
          }
          if (dir !== prevDir) {
            if (dir === 1) {
              buys.push(i);
              bgColors.push({ barIndex: i, color: hexToRgba(color, 0.1) });
            } else {
              sells.push(i);
              bgColors.push({ barIndex: i, color: hexToRgba(bearColor, 0.1) });
            }
          }
        }
        bullLine.push(dir === 1 ? stop : null);
        bearLine.push(dir === -1 ? stop : null);
        upperBand.push(basis + atr * (sens * 0.65));
        lowerBand.push(basis - atr * (sens * 0.65));
      }

      plots.push(
        { id: `qi-${inst.id}-bull`, title: 'S&O Bull', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullLine },
        { id: `qi-${inst.id}-bear`, title: 'S&O Bear', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearLine },
        { id: `qi-${inst.id}-ub`, title: 'S&O Cloud Top', color: hexToRgba(color, 0.4), linewidth: 1, style: 'line', overlay: true, values: upperBand },
        { id: `qi-${inst.id}-lb`, title: 'S&O Cloud Bot', color: hexToRgba(bearColor, 0.4), linewidth: 1, style: 'line', overlay: true, values: lowerBand }
      );
      plotShapes.push(
        { id: `qi-${inst.id}-buy`, title: 'Buy Signal', style: 'triangleup', location: 'belowbar', color, text: 'Buy', bars: buys },
        { id: `qi-${inst.id}-sell`, title: 'Sell Signal', style: 'triangledown', location: 'abovebar', color: bearColor, text: 'Sell', bars: sells }
      );

    // ---- 3. HyperTrend (Adaptive Volatility Channel) ----
    } else if (inst.type === 'hypertrend') {
      const factor = Math.max(0.5, getNum(inst, 'factor', 3));
      const slopeLen = Math.max(2, Math.round(getNum(inst, 'slope', 14)));
      const atrSt = newAtrState();
      let avg = NaN;
      let holdAtr = NaN;
      let os = 1;
      const bullAvg: Array<number | null> = [];
      const bearAvg: Array<number | null> = [];
      const upperArr: Array<number | null> = [];
      const lowerArr: Array<number | null> = [];
      const buys: number[] = [];
      const sells: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const atr = stepAtr(atrSt, b.high, b.low, b.close, 14);
        if (!Number.isFinite(atr)) {
          bullAvg.push(null);
          bearAvg.push(null);
          upperArr.push(null);
          lowerArr.push(null);
          continue;
        }
        const scaledAtr = atr * factor;
        if (!Number.isFinite(avg)) {
          avg = b.close;
          holdAtr = scaledAtr;
          os = 1;
        } else {
          const prevOs = os;
          if (Math.abs(b.close - avg) > holdAtr) {
            os = b.close > avg ? 1 : -1;
            avg = os === 1 ? b.close - scaledAtr * 0.5 : b.close + scaledAtr * 0.5;
            holdAtr = scaledAtr;
          } else {
            const drift = (b.close - avg) / slopeLen;
            avg += os === 1 ? Math.max(0, drift) : Math.min(0, drift);
            holdAtr = holdAtr * 0.92 + scaledAtr * 0.08;
          }
          if (os !== prevOs) {
            if (os === 1) buys.push(i);
            else sells.push(i);
          }
        }
        bullAvg.push(os === 1 ? avg : null);
        bearAvg.push(os === -1 ? avg : null);
        upperArr.push(avg + holdAtr);
        lowerArr.push(avg - holdAtr);
      }

      plots.push(
        { id: `qi-${inst.id}-bull`, title: 'HyperTrend Bull', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullAvg },
        { id: `qi-${inst.id}-bear`, title: 'HyperTrend Bear', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearAvg },
        { id: `qi-${inst.id}-up`, title: 'HT Upper', color: hexToRgba(color, 0.45), linewidth: 1, style: 'line', overlay: true, values: upperArr },
        { id: `qi-${inst.id}-dn`, title: 'HT Lower', color: hexToRgba(bearColor, 0.45), linewidth: 1, style: 'line', overlay: true, values: lowerArr }
      );
      plotShapes.push(
        { id: `qi-${inst.id}-buy`, title: 'HT Bull Flip', style: 'triangleup', location: 'belowbar', color, text: '', bars: buys },
        { id: `qi-${inst.id}-sell`, title: 'HT Bear Flip', style: 'triangledown', location: 'abovebar', color: bearColor, text: '', bars: sells }
      );

    // ---- 4. SuperTrend AI (Performance-Weighted Factor Clustering) ----
    } else if (inst.type === 'supertrend_ai') {
      const atrPeriod = Math.max(3, Math.round(getNum(inst, 'atrPeriod', 10)));
      const minF = Math.max(0.5, getNum(inst, 'minFactor', 1));
      const maxF = Math.max(minF + 0.5, getNum(inst, 'maxFactor', 5));
      const fStep = Math.max(0.25, getNum(inst, 'factorStep', 0.5));
      const perfAlpha = Math.max(2, Math.round(getNum(inst, 'perfAlpha', 10)));
      const alpha = 2 / (perfAlpha + 1);

      const factors: number[] = [];
      for (let f = minF; f <= maxF + 1e-6 && factors.length < 16; f += fStep) {
        factors.push(Math.round(f * 100) / 100);
      }
      const states = factors.map(() => newStState());
      const perfs = factors.map(() => 0);
      const prevDirs = factors.map(() => -1);
      const activeSt = newStState();
      let prevClose = bars[0].close;
      let prevActiveDir = 0;

      const bullArr: Array<number | null> = [];
      const bearArr: Array<number | null> = [];
      const buys: number[] = [];
      const sells: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const diff = b.close - prevClose;
        for (let k = 0; k < factors.length; k++) {
          const [, d] = stepSupertrend(states[k], b.high, b.low, b.close, factors[k], atrPeriod);
          const dirSign = prevDirs[k] === -1 ? 1 : -1;
          perfs[k] += alpha * (diff * dirSign - perfs[k]);
          prevDirs[k] = d;
        }
        // Pick top-performing cluster average factor (top 3 factors by smoothed return)
        const ranked = factors.map((f, k) => ({ f, p: perfs[k] })).sort((a, z) => z.p - a.p);
        const topCount = Math.max(1, Math.min(3, Math.ceil(ranked.length / 3)));
        let bestFactor = 0;
        for (let r = 0; r < topCount; r++) bestFactor += ranked[r].f;
        bestFactor /= topCount;

        const [stVal, stDir] = stepSupertrend(activeSt, b.high, b.low, b.close, bestFactor, atrPeriod);
        if (Number.isFinite(stVal)) {
          const isBull = stDir === -1;
          bullArr.push(isBull ? stVal : null);
          bearArr.push(!isBull ? stVal : null);
          if (prevActiveDir !== 0 && stDir !== prevActiveDir) {
            if (isBull) {
              buys.push(i);
              bgColors.push({ barIndex: i, color: hexToRgba(color, 0.1) });
            } else {
              sells.push(i);
              bgColors.push({ barIndex: i, color: hexToRgba(bearColor, 0.1) });
            }
          }
          prevActiveDir = stDir;
        } else {
          bullArr.push(null);
          bearArr.push(null);
        }
        prevClose = b.close;
      }

      plots.push(
        { id: `qi-${inst.id}-bull`, title: 'ST-AI Bull', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullArr },
        { id: `qi-${inst.id}-bear`, title: 'ST-AI Bear', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearArr }
      );
      plotShapes.push(
        { id: `qi-${inst.id}-buy`, title: 'ST-AI Buy', style: 'triangleup', location: 'belowbar', color, text: 'AI+', bars: buys },
        { id: `qi-${inst.id}-sell`, title: 'ST-AI Sell', style: 'triangledown', location: 'abovebar', color: bearColor, text: 'AI-', bars: sells }
      );

    // ---- 5. Trendlines with Breaks ----
    } else if (inst.type === 'trendlines_breaks') {
      const length = Math.max(3, Math.round(getNum(inst, 'length', 14)));
      const mult = Math.max(0.1, getNum(inst, 'mult', 1));
      const atrSt = newAtrState();
      let upper = NaN;
      let lower = NaN;
      let slopePh = 0;
      let slopePl = 0;
      let upBroken = false;
      let dnBroken = false;

      const upperArr: Array<number | null> = [];
      const lowerArr: Array<number | null> = [];
      const breakUps: number[] = [];
      const breakDns: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const atr = stepAtr(atrSt, b.high, b.low, b.close, length);
        const slope = Number.isFinite(atr) ? (atr / length) * mult : 0;

        const pivIdx = i - length;
        if (pivIdx >= length) {
          if (isPivotHigh(bars, pivIdx, length)) {
            upper = bars[pivIdx].high;
            slopePh = slope;
            upBroken = false;
          }
          if (isPivotLow(bars, pivIdx, length)) {
            lower = bars[pivIdx].low;
            slopePl = slope;
            dnBroken = false;
          }
        }

        const prevUpper = upper;
        const prevLower = lower;
        if (Number.isFinite(upper)) upper -= slopePh;
        if (Number.isFinite(lower)) lower += slopePl;

        if (i > 0 && Number.isFinite(upper) && !upBroken && b.close > upper && bars[i - 1].close <= prevUpper) {
          upBroken = true;
          breakUps.push(i);
        }
        if (i > 0 && Number.isFinite(lower) && !dnBroken && b.close < lower && bars[i - 1].close >= prevLower) {
          dnBroken = true;
          breakDns.push(i);
        }

        upperArr.push(Number.isFinite(upper) && !upBroken ? upper : null);
        lowerArr.push(Number.isFinite(lower) && !dnBroken ? lower : null);
      }

      plots.push(
        { id: `qi-${inst.id}-up`, title: 'TL Upper', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: upperArr },
        { id: `qi-${inst.id}-dn`, title: 'TL Lower', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: lowerArr }
      );
      plotShapes.push(
        { id: `qi-${inst.id}-bu`, title: 'TL Break Up', style: 'triangleup', location: 'belowbar', color, text: 'B', bars: breakUps },
        { id: `qi-${inst.id}-bd`, title: 'TL Break Dn', style: 'triangledown', location: 'abovebar', color: bearColor, text: 'B', bars: breakDns }
      );

    // ---- 6. Fair Value Gaps (FVG) ----
    } else if (inst.type === 'fvg') {
      const thresh = Math.max(0, getNum(inst, 'threshold', 0.2));
      const atrSt = newAtrState();
      interface GapZone { top: number; bottom: number; dir: 1 | -1 }
      let activeBull: GapZone | null = null;
      let activeBear: GapZone | null = null;

      const bullTop: Array<number | null> = [];
      const bullBot: Array<number | null> = [];
      const bearTop: Array<number | null> = [];
      const bearBot: Array<number | null> = [];
      const bullMarks: number[] = [];
      const bearMarks: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const atr = stepAtr(atrSt, b.high, b.low, b.close, 14);
        const minGap = (Number.isFinite(atr) ? atr : b.close * 0.005) * thresh;

        // Check mitigation first
        if (activeBull && b.low <= activeBull.bottom) activeBull = null;
        if (activeBear && b.high >= activeBear.top) activeBear = null;

        if (i >= 2) {
          const b2 = bars[i - 2];
          if (b.low > b2.high && b.low - b2.high >= minGap) {
            activeBull = { top: b.low, bottom: b2.high, dir: 1 };
            bullMarks.push(i);
          } else if (b.high < b2.low && b2.low - b.high >= minGap) {
            activeBear = { top: b2.low, bottom: b.high, dir: -1 };
            bearMarks.push(i);
          }
        }

        bullTop.push(activeBull ? activeBull.top : null);
        bullBot.push(activeBull ? activeBull.bottom : null);
        bearTop.push(activeBear ? activeBear.top : null);
        bearBot.push(activeBear ? activeBear.bottom : null);
      }

      plots.push(
        { id: `qi-${inst.id}-bt`, title: 'Bull FVG Top', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullTop },
        { id: `qi-${inst.id}-bb`, title: 'Bull FVG Bot', color: hexToRgba(color, 0.55), linewidth: Math.max(0.8, lineWidth * 0.85), style: 'linebr', overlay: true, values: bullBot },
        { id: `qi-${inst.id}-rt`, title: 'Bear FVG Top', color: hexToRgba(bearColor, 0.55), linewidth: Math.max(0.8, lineWidth * 0.85), style: 'linebr', overlay: true, values: bearTop },
        { id: `qi-${inst.id}-rb`, title: 'Bear FVG Bot', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearBot }
      );
      plotShapes.push(
        { id: `qi-${inst.id}-bm`, title: 'Bull FVG', style: 'triangleup', location: 'belowbar', color: hexToRgba(color, 0.8), text: '', bars: bullMarks },
        { id: `qi-${inst.id}-rm`, title: 'Bear FVG', style: 'triangledown', location: 'abovebar', color: hexToRgba(bearColor, 0.8), text: '', bars: bearMarks }
      );

    // ---- 7. Order Blocks (OB) ----
    } else if (inst.type === 'order_blocks') {
      const length = Math.max(3, Math.round(getNum(inst, 'length', 10)));
      const useWick = getStr(inst, 'mitigation', 'close') === 'wick';
      let pivH: number | null = null;
      let pivL: number | null = null;
      let bullOb: { top: number; bottom: number } | null = null;
      let bearOb: { top: number; bottom: number } | null = null;

      const bullTop: Array<number | null> = [];
      const bullBot: Array<number | null> = [];
      const bearTop: Array<number | null> = [];
      const bearBot: Array<number | null> = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const pivIdx = i - length;
        if (pivIdx >= length) {
          if (isPivotHigh(bars, pivIdx, length)) pivH = bars[pivIdx].high;
          if (isPivotLow(bars, pivIdx, length)) pivL = bars[pivIdx].low;
        }

        // Check mitigation
        if (bullOb && (useWick ? b.low < bullOb.bottom : b.close < bullOb.bottom)) bullOb = null;
        if (bearOb && (useWick ? b.high > bearOb.top : b.close > bearOb.top)) bearOb = null;

        // Detect breakout creating a new Order Block
        if (pivH !== null && b.close > pivH) {
          pivH = null;
          let found = i;
          for (let j = i - 1; j >= Math.max(0, i - length * 2); j--) {
            if (bars[j].close < bars[j].open) {
              found = j;
              break;
            }
          }
          bullOb = { top: bars[found].high, bottom: bars[found].low };
        }
        if (pivL !== null && b.close < pivL) {
          pivL = null;
          let found = i;
          for (let j = i - 1; j >= Math.max(0, i - length * 2); j--) {
            if (bars[j].close > bars[j].open) {
              found = j;
              break;
            }
          }
          bearOb = { top: bars[found].high, bottom: bars[found].low };
        }

        bullTop.push(bullOb ? bullOb.top : null);
        bullBot.push(bullOb ? bullOb.bottom : null);
        bearTop.push(bearOb ? bearOb.top : null);
        bearBot.push(bearOb ? bearOb.bottom : null);
      }

      plots.push(
        { id: `qi-${inst.id}-bt`, title: 'Bull OB Top', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullTop },
        { id: `qi-${inst.id}-bb`, title: 'Bull OB Bot', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: bullBot },
        { id: `qi-${inst.id}-rt`, title: 'Bear OB Top', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearTop },
        { id: `qi-${inst.id}-rb`, title: 'Bear OB Bot', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bearBot }
      );

    // ---- 8. Liquidity Sweeps ----
    } else if (inst.type === 'liquidity_sweeps') {
      const length = Math.max(4, Math.round(getNum(inst, 'length', 12)));
      let bsl: number | null = null;
      let ssl: number | null = null;
      const bslArr: Array<number | null> = [];
      const sslArr: Array<number | null> = [];
      const bullSweeps: number[] = [];
      const bearSweeps: number[] = [];

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const pivIdx = i - length;
        if (pivIdx >= length) {
          if (isPivotHigh(bars, pivIdx, length)) bsl = bars[pivIdx].high;
          if (isPivotLow(bars, pivIdx, length)) ssl = bars[pivIdx].low;
        }
        if (bsl !== null && b.high > bsl && b.close < bsl) {
          bearSweeps.push(i);
          bgColors.push({ barIndex: i, color: hexToRgba(bearColor, 0.14) });
          bsl = b.high; // raise pool after sweep
        } else if (bsl !== null && b.close > bsl) {
          bsl = null;
        }
        if (ssl !== null && b.low < ssl && b.close > ssl) {
          bullSweeps.push(i);
          bgColors.push({ barIndex: i, color: hexToRgba(color, 0.14) });
          ssl = b.low;
        } else if (ssl !== null && b.close < ssl) {
          ssl = null;
        }
        bslArr.push(bsl);
        sslArr.push(ssl);
      }

      plots.push(
        { id: `qi-${inst.id}-bsl`, title: 'BSL Pool', color: bearColor, linewidth: lineWidth, style: 'linebr', overlay: true, values: bslArr },
        { id: `qi-${inst.id}-ssl`, title: 'SSL Pool', color, linewidth: lineWidth, style: 'linebr', overlay: true, values: sslArr }
      );
      plotShapes.push(
        { id: `qi-${inst.id}-bull`, title: 'SSL Sweep', style: 'triangleup', location: 'belowbar', color, text: 'SW', bars: bullSweeps },
        { id: `qi-${inst.id}-bear`, title: 'BSL Sweep', style: 'triangledown', location: 'abovebar', color: bearColor, text: 'SW', bars: bearSweeps }
      );

    // ---- 9. Oscillator Matrix (HyperWave + Signal + Money Flow Histogram) ----
    } else if (inst.type === 'oscillator_matrix') {
      const length = Math.max(4, Math.round(getNum(inst, 'length', 14)));
      const smooth = Math.max(2, Math.round(getNum(inst, 'smooth', 5)));
      const signalColor = getStr(inst, 'signalColor', '#ff9800');

      const rsiSt = { prevSrc: NaN, avgGain: NaN, avgLoss: NaN, count: 0, gainSum: 0, lossSum: 0 };
      const smaSt = { values: [] as number[] };
      const atrSt = newAtrState();
      const hwEma1 = newEmaState();
      const hwEma2 = newEmaState();
      const sigSt = { values: [] as number[] };
      const mfEma = newEmaState();

      const hwVals: Array<number | null> = [];
      const sigVals: Array<number | null> = [];
      const mfVals: Array<number | null> = [];

      for (const b of bars) {
        const rsi = stepRsi(rsiSt, b.close, length);
        const sma = stepSma(smaSt, b.close, length);
        const atr = stepAtr(atrSt, b.high, b.low, b.close, length);
        const range = Math.max(b.high - b.low, 1e-9);
        const rawMf = ((b.close - b.open) / range) * 100;
        const mf = stepEma(mfEma, rawMf, length);

        if (Number.isFinite(rsi) && Number.isFinite(sma) && Number.isFinite(atr) && atr > 0) {
          const normMom = Math.max(-100, Math.min(100, ((b.close - sma) / atr) * 45));
          const composite = (rsi - 50) * 1.4 + normMom * 0.6;
          const e1 = stepEma(hwEma1, composite, Math.max(2, Math.round(smooth)));
          const hw = stepEma(hwEma2, e1, Math.max(2, Math.round(smooth / 2)));
          const sig = stepSma(sigSt, hw, smooth);
          hwVals.push(cleanVal(hw));
          sigVals.push(cleanVal(sig));
        } else {
          hwVals.push(null);
          sigVals.push(null);
        }
        mfVals.push(cleanVal(mf));
      }

      const paneId = `qi-${inst.id}`;
      plots.push(
        { id: `qi-${inst.id}-mf`, title: 'Money Flow', color: '#089981', linewidth: Math.max(1, lineWidth * 0.85), style: 'histogram', overlay: false, paneId, paneTitle: label, values: mfVals },
        { id: `qi-${inst.id}-hw`, title: 'HyperWave', color, linewidth: lineWidth, style: 'line', overlay: false, paneId, paneTitle: label, values: hwVals },
        { id: `qi-${inst.id}-sig`, title: 'Signal', color: signalColor, linewidth: Math.max(1, lineWidth * 0.9), style: 'line', overlay: false, paneId, paneTitle: label, values: sigVals }
      );
      hlines.push(
        { id: `qi-${inst.id}-ob`, price: 50, title: 'OB 50', color: '#787b86', linestyle: 'dashed', overlay: false, paneId },
        { id: `qi-${inst.id}-z`, price: 0, title: '0', color: '#787b86', linestyle: 'dotted', overlay: false, paneId },
        { id: `qi-${inst.id}-os`, price: -50, title: 'OS -50', color: '#787b86', linestyle: 'dashed', overlay: false, paneId }
      );

    // ---- 10. Predictive Ranges (R2, R1, Avg, S1, S2) ----
    } else if (inst.type === 'predictive_ranges') {
      const length = Math.max(10, Math.round(getNum(inst, 'length', 100)));
      const mult = Math.max(1, getNum(inst, 'mult', 4));
      const atrSt = newAtrState();
      let avg = NaN;
      let holdAtr = NaN;

      const r2: Array<number | null> = [];
      const r1: Array<number | null> = [];
      const mid: Array<number | null> = [];
      const s1: Array<number | null> = [];
      const s2: Array<number | null> = [];

      for (const b of bars) {
        const atr = stepAtr(atrSt, b.high, b.low, b.close, Math.min(length, Math.max(10, Math.floor(bars.length / 2))));
        if (!Number.isFinite(atr)) {
          r2.push(null);
          r1.push(null);
          mid.push(null);
          s1.push(null);
          s2.push(null);
          continue;
        }
        const scaled = atr * mult;
        if (!Number.isFinite(avg)) {
          avg = b.close;
          holdAtr = scaled;
        } else {
          const prevAvg = avg;
          if (b.close - avg > holdAtr) {
            avg += holdAtr * 0.5;
          } else if (avg - b.close > holdAtr) {
            avg -= holdAtr * 0.5;
          }
          if (avg !== prevAvg) {
            holdAtr = scaled;
          }
        }
        r2.push(avg + holdAtr);
        r1.push(avg + holdAtr * 0.5);
        mid.push(avg);
        s1.push(avg - holdAtr * 0.5);
        s2.push(avg - holdAtr);
      }

      plots.push(
        { id: `qi-${inst.id}-r2`, title: 'PR R2', color: '#f23645', linewidth: lineWidth, style: 'line', overlay: true, values: r2 },
        { id: `qi-${inst.id}-r1`, title: 'PR R1', color: hexToRgba('#f23645', 0.55), linewidth: Math.max(0.8, lineWidth * 0.85), style: 'line', overlay: true, values: r1 },
        { id: `qi-${inst.id}-mid`, title: 'PR Avg', color, linewidth: Math.max(1.2, lineWidth), style: 'line', overlay: true, values: mid },
        { id: `qi-${inst.id}-s1`, title: 'PR S1', color: hexToRgba('#089981', 0.55), linewidth: Math.max(0.8, lineWidth * 0.85), style: 'line', overlay: true, values: s1 },
        { id: `qi-${inst.id}-s2`, title: 'PR S2', color: '#089981', linewidth: lineWidth, style: 'line', overlay: true, values: s2 }
      );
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
