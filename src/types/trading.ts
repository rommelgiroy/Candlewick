export interface OHLCVBar {
  time: number; // Unix seconds
  date: string; // Formatted YYYY-MM-DD or YYYY-MM-DD HH:mm
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type MarketDataSource = 'ccxt' | 'yahoo' | 'reference';
export type CcxtExchangeId = 'binance' | 'okx' | 'kucoin' | 'bybit' | 'bitget' | 'coinbase' | 'kraken';
export type Timeframe =
  | '1m'
  | '3m'
  | '5m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '12h'
  | '1d'
  | '3d'
  | '1w'
  | '1M';
export type DateRange = '6mo' | '1y' | '2y' | '5y' | 'max';

export interface LiveTickerSnapshot {
  symbol: string;
  exchange: string;
  last: number;
  bid?: number;
  ask?: number;
  open?: number;
  high?: number;
  low?: number;
  changePct?: number;
  quoteVolume?: number;
  baseVolume?: number;
  timestamp: number;
}

export interface MarketDataset {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  interval: Timeframe;
  range: DateRange | 'custom';
  source: MarketDataSource;
  bars: OHLCVBar[];
  notice?: string;
}

export type PineInputType = 'int' | 'float' | 'bool' | 'string' | 'source';

export interface PineInputDef {
  varName: string;
  type: PineInputType;
  title: string;
  defaultValue: number | boolean | string;
  minval?: number;
  maxval?: number;
  step?: number;
  options?: string[];
  group?: string;
  line: number;
}

export type PineInputOverrides = Record<string, number | boolean | string>;

export interface StrategyConfig {
  title: string;
  shorttitle: string;
  pineVersion: 5 | 6;
  isIndicator: boolean;
  overlay: boolean;
  initialCapital: number;
  defaultQtyType: 'percent_of_equity' | 'fixed' | 'cash';
  defaultQtyValue: number;
  commissionType: 'percent' | 'cash_per_order' | 'cash_per_contract';
  commissionValue: number;
  slippage: number; // in bps or ticks simplified as price ticks / 0.01% when > 0
  pyramiding: number;
  processOrdersOnClose: boolean;
  marginLong?: number;
  marginShort?: number;
  fillOrdersOnStandardOhlc?: boolean;
}

export interface PlotSeries {
  id: string;
  title: string;
  color: string;
  linewidth: number;
  style: 'line' | 'linebr' | 'stepline' | 'histogram' | 'circles' | 'area';
  overlay: boolean;
  values: Array<number | null>;
  barColors?: string[];
  paneId?: string;
  paneTitle?: string;
}

export interface PineFillDef {
  id: string;
  plot1Id?: string;
  plot2Id?: string;
  hline1Id?: string;
  hline2Id?: string;
  color?: string;
  barColors?: Array<string | null>;
  topValues?: Array<number | null>;
  bottomValues?: Array<number | null>;
  topColors?: Array<string | null>;
  bottomColors?: Array<string | null>;
  overlay: boolean;
  paneId?: string;
}

export interface PinePolylinePoint {
  index: number;
  price: number;
}

export interface PinePolylineDef {
  id: string;
  points: PinePolylinePoint[];
  lineColor: string;
  fillColor?: string;
  lineWidth: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  closed: boolean;
  overlay: boolean;
}

export interface PineLineDef {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  style: 'solid' | 'dashed' | 'dotted';
  extend: 'none' | 'left' | 'right' | 'both';
  overlay: boolean;
}

export interface PineBoxDef {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  borderColor: string;
  borderWidth: number;
  borderStyle: 'solid' | 'dashed' | 'dotted';
  bgColor: string;
  extend: 'none' | 'left' | 'right' | 'both';
  text?: string;
  textColor?: string;
  textSize?: 'tiny' | 'small' | 'normal' | 'large' | 'huge';
  textHAlign?: 'left' | 'center' | 'right';
  textVAlign?: 'top' | 'center' | 'bottom';
  overlay: boolean;
}

export interface PineLabelDef {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  textColor: string;
  style:
    | 'labelup'
    | 'labeldown'
    | 'labelleft'
    | 'labelright'
    | 'labelcenter'
    | 'none'
    | 'circle'
    | 'diamond'
    | 'square'
    | 'triangleup'
    | 'triangledown'
    | 'cross'
    | 'xcross'
    | 'flag'
    | 'arrowup'
    | 'arrowdown';
  size: 'tiny' | 'small' | 'normal' | 'large' | 'huge';
  yloc: 'price' | 'abovebar' | 'belowbar';
  textAlign?: 'left' | 'center' | 'right';
  overlay: boolean;
}

export interface PineLineFillDef {
  id: string;
  line1Id: string;
  line2Id: string;
  color: string;
  overlay: boolean;
}

export type DrawingTool =
  | 'crosshair'
  | 'trendline'
  | 'ray'
  | 'extline'
  | 'hline'
  | 'hray'
  | 'vline'
  | 'crossline'
  | 'channel'
  | 'fib'
  | 'fibext'
  | 'pitchfork'
  | 'longpos'
  | 'shortpos'
  | 'posforecast'
  | 'barspattern'
  | 'ghostfeed'
  | 'sector'
  | 'avwap'
  | 'frvp'
  | 'avp'
  | 'pricerange'
  | 'daterange'
  | 'datepricerange'
  | 'measure'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'path'
  | 'brush'
  | 'highlighter'
  | 'arrow'
  | 'text'
  | 'pricelabel';

export interface FibLevelDef {
  level: number;
  color?: string;
  enabled: boolean;
}

export interface ChartDrawing {
  id: string;
  type: Exclude<DrawingTool, 'crosshair' | 'measure'>;
  bar1: number;
  price1: number;
  bar2: number;
  price2: number;
  bar3?: number;
  price3?: number;
  points?: Array<{ bar: number; price: number }>;
  text?: string;
  color: string;
  lineWidth?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  fillOpacity?: number;
  extendRight?: boolean;
  extendLeft?: boolean;
  locked?: boolean;
  name?: string;
  visible?: boolean;
  // Multi-chart grid alignment & pane scoping
  paneId?: string;
  time1?: number;
  time2?: number;
  time3?: number;
  pointsTime?: number[];
  // Fib Retracement & Extension Settings
  fibLevels?: FibLevelDef[];
  showPrices?: boolean;
  showLevels?: boolean;
  levelsFormat?: 'values' | 'percent';
  labelsAlignH?: 'left' | 'center' | 'right';
  labelsAlignV?: 'top' | 'middle' | 'bottom';
  reverse?: boolean;
  backgroundFill?: boolean;
  useOneColor?: boolean;
  showTrendLine?: boolean;
  trendLineColor?: string;
  trendLineWidth?: number;
  trendLineStyle?: 'solid' | 'dashed' | 'dotted';
  // Position Tool Settings (Long / Short)
  accountSize?: number;
  riskPct?: number;
  // Volume Profile & Anchored VWAP Settings
  profileRows?: number;
  showValueArea?: boolean;
  valueAreaPct?: number;
  showVwapBands?: boolean;
  // Bars Pattern Snapshot (relative normalized candles captured at creation)
  patternBars?: Array<{ o: number; h: number; l: number; c: number }>;
  // Generic Stats & Display Options
  showStats?: boolean;
  fontSize?: number;
  textColor?: string;
  backgroundColor?: string;
}

export type QuickIndicatorType =
  | 'ema'
  | 'sma'
  | 'wma'
  | 'vwma'
  | 'dema'
  | 'hma'
  | 'bb'
  | 'kc'
  | 'dc'
  | 'vwap'
  | 'supertrend'
  | 'psar'
  | 'rsi'
  | 'stoch'
  | 'macd'
  | 'atr'
  | 'adx'
  | 'cci'
  | 'obv'
  | 'mfi'
  | 'volume';

export type IndicatorSource = 'open' | 'high' | 'low' | 'close' | 'hl2' | 'hlc3' | 'ohlc4';

export type VwapAnchor = 'day' | 'week' | 'month';

export type QuickIndicatorParamValue = number | string;

export interface QuickIndicatorInstance {
  id: string;
  type: QuickIndicatorType;
  visible: boolean;
  params: Record<string, QuickIndicatorParamValue>;
}

export interface ChartSettings {
  bullColor: string;
  bearColor: string;
  showVolume: boolean;
  showGrid: boolean;
  showCrosshair: boolean;
  showTradeMarkers: boolean;
  showCountdown: boolean;
  showOhlcLegend: boolean;
  showSessions?: boolean;
  sessionAsia?: boolean;
  sessionLondon?: boolean;
  sessionNewYork?: boolean;
}

export interface HLineDef {
  id: string;
  price: number;
  title: string;
  color: string;
  linestyle: 'solid' | 'dashed' | 'dotted';
  overlay: boolean;
  paneId?: string;
}

export interface PlotShapeDef {
  id: string;
  title: string;
  style: string;
  location: 'abovebar' | 'belowbar' | 'top' | 'bottom' | 'absolute';
  color: string;
  text: string;
  bars: number[];
}

export interface BgColorEvent {
  barIndex: number;
  color: string;
}

export interface TradeRecord {
  id: number;
  entryId: string;
  exitId: string;
  direction: 'long' | 'short';
  entryBar: number;
  entryTime: number;
  entryDate: string;
  entryPrice: number;
  exitBar: number;
  exitTime: number;
  exitDate: string;
  exitPrice: number;
  qty: number;
  entryValue: number;
  commission: number;
  grossPnl: number;
  netPnl: number;
  returnPct: number;
  cumPnl: number;
  cumReturnPct: number;
  barsHeld: number;
  mfePct: number; // Max favorable excursion
  maePct: number; // Max adverse excursion
  entryComment: string;
  exitComment: string;
  isOpen: boolean;
}

export interface EquityPoint {
  barIndex: number;
  time: number;
  date: string;
  equity: number;
  buyHoldEquity: number;
  drawdownPct: number;
  drawdownAbs: number;
  returnPct: number;
  buyHoldReturnPct: number;
  positionQty: number;
}

export interface MonthlyReturnCell {
  year: number;
  month: number; // 0-11
  returnPct: number;
}

export interface SideBreakdown {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  evenTrades: number;
  winRatePct: number;
  netProfit: number;
  netProfitPct: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  avgTrade: number;
  avgTradePct: number;
  avgWin: number;
  avgWinPct: number;
  avgLoss: number;
  avgLossPct: number;
  largestWin: number;
  largestLoss: number;
  payoffRatio: number;
  expectancy: number;
  avgBarsInTrade: number;
  avgBarsWinning: number;
  avgBarsLosing: number;
  maxConsecWins: number;
  maxConsecLosses: number;
  totalCommission: number;
}

export interface BacktestMetrics {
  initialCapital: number;
  finalEquity: number;
  netProfit: number;
  netProfitPct: number;
  buyHoldProfit: number;
  buyHoldReturnPct: number;
  alphaPct: number;
  cagrPct: number;
  annualizedVolPct: number;
  maxDrawdownAbs: number;
  maxDrawdownPct: number;
  maxDrawdownStart: string;
  maxDrawdownEnd: string;
  maxRunupAbs: number;
  maxRunupPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  timeInMarketPct: number;
  openPositionPnl: number;
  all: SideBreakdown;
  long: SideBreakdown;
  short: SideBreakdown;
  monthlyReturns: MonthlyReturnCell[];
}

export interface DiagnosticMessage {
  severity: 'error' | 'warning' | 'info';
  line: number;
  column: number;
  message: string;
}

export interface BacktestResult {
  ok: boolean;
  executionMs: number;
  config: StrategyConfig;
  inputs: PineInputDef[];
  appliedInputValues: PineInputOverrides;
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
  equityCurve: EquityPoint[];
  metrics: BacktestMetrics;
  diagnostics: DiagnosticMessage[];
}

export interface SavedStrategy {
  id: string;
  name: string;
  description: string;
  category: 'Momentum' | 'Mean Reversion' | 'Volatility' | 'Trend' | 'Indicator' | 'Custom';
  code: string;
  builtIn: boolean;
  updatedAt: number;
  defaultSymbol?: string;
  lastSummary?: {
    symbol: string;
    netProfitPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
    totalTrades: number;
    winRatePct: number;
  };
}

export interface SweepPoint {
  param1Value: number;
  param2Value?: number;
  netProfitPct: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  profitFactor: number;
  winRatePct: number;
  totalTrades: number;
  score: number;
}

export interface ManualTrade {
  id: number;
  symbol: string;
  direction: 'long' | 'short';
  entryBar: number;
  entryDate: string;
  entryPrice: number;
  exitBar: number;
  exitDate: string;
  exitPrice: number;
  sizeUsd: number;
  qty: number;
  stopLoss?: number;
  takeProfit?: number;
  commission: number;
  netPnl: number;
  returnPct: number;
  reason: 'Manual' | 'SL' | 'TP' | 'Reverse' | 'End';
  note: string;
  isOpen: boolean;
}

export interface ManualBacktestState {
  symbol: string;
  initialCapital: number;
  sizePct: number;
  stopLossPct: number; // 0 = disabled
  takeProfitPct: number; // 0 = disabled
  feePct: number;
  barIndex: number; // current replay bar pointer (1..bars.length)
  showStrategySignals: boolean;
  trades: ManualTrade[];
}

export interface SavedWorkspace {
  id: string;
  name: string;
  mode: 'auto' | 'manual';
  pairs: string[];
  exchange: CcxtExchangeId;
  timeframe: Timeframe;
  strategyId: string;
  startDate: string;
  endDate: string;
  manual: ManualBacktestState;
  updatedAt: number;
}

export type LivePaperSide = 'long' | 'short';
export type LivePaperOrderType = 'market' | 'limit';

export interface TrailingStopConfig {
  mode: 'pct' | 'price';
  distance: number;
  active: boolean;
  watermark: number;
}

export interface LivePaperPosition {
  id: number;
  symbol: string;
  exchange: CcxtExchangeId;
  side: LivePaperSide;
  qty: number;
  entryPrice: number;
  sizeUsd: number; // notional USD exposure
  leverage?: number; // default 1 (spot)
  marginUsed?: number; // isolated margin reserved (sizeUsd / leverage)
  liquidationPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  trailingStop?: TrailingStopConfig;
  initialRiskUsd?: number; // dollar risk at open for R-multiple tracking
  initialQty?: number;
  setupTags?: string[];
  entryFee: number;
  openedAt: number;
  note: string;
}

export interface LivePaperOrder {
  id: number;
  symbol: string;
  exchange: CcxtExchangeId;
  side: LivePaperSide;
  triggerKind?: 'limit' | 'stop';
  limitPrice: number;
  sizeUsd: number; // notional USD exposure
  leverage?: number;
  stopLoss?: number;
  takeProfit?: number;
  setupTags?: string[];
  ocoGroupId?: string;
  createdAt: number;
  note: string;
}

export type LivePaperExitReason =
  | 'Manual'
  | 'SL'
  | 'TP'
  | 'Partial TP'
  | 'Trail'
  | 'Liq'
  | 'Reverse';

export interface LivePaperClosedTrade {
  id: number;
  symbol: string;
  exchange: CcxtExchangeId;
  side: LivePaperSide;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  sizeUsd: number;
  leverage?: number;
  isPartial?: boolean;
  parentPositionId?: number;
  rMultiple?: number;
  setupTags?: string[];
  commission: number;
  netPnl: number;
  returnPct: number;
  reason: LivePaperExitReason;
  openedAt: number;
  closedAt: number;
  note: string;
}

export interface LivePaperAccount {
  startingBalance: number;
  cashBalance: number;
  feePct: number;
  nextId: number;
  positions: LivePaperPosition[];
  pendingOrders: LivePaperOrder[];
  closedTrades: LivePaperClosedTrade[];
}

export interface PaperTicketPreset {
  side?: LivePaperSide;
  orderType?: LivePaperOrderType;
  limitPrice?: number;
  slPct?: number;
  tpPct?: number;
  note?: string;
  seq: number;
}

export interface StrategyBaselineSnapshot {
  id: string;
  label: string;
  symbol: string;
  interval: Timeframe;
  savedAt: number;
  netProfitPct: number;
  netProfit: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  profitFactor: number;
  winRatePct: number;
  totalTrades: number;
  expectancy: number;
  inputOverrides: PineInputOverrides;
}

export type ChartType =
  | 'candles'
  | 'hollow'
  | 'bars'
  | 'line'
  | 'area'
  | 'heikin_ashi'
  | 'renko';

export type RenkoBrickMode = 'atr' | 'fixed';

export type GridLayoutMode = '1x1' | '1x2' | '2x1' | '2x2';

export interface GridSyncOptions {
  crosshair: boolean;
  symbol: boolean;
  interval: boolean;
  chartType: boolean;
  drawings?: boolean;
}

export interface GridWorkspaceTemplate {
  id: string;
  name: string;
  mode: GridLayoutMode;
  splitRatioX: number;
  splitRatioY: number;
  sync: GridSyncOptions;
  panes: ChartPaneConfig[];
  createdAt: number;
}

export interface ChartTemplate {
  id: string;
  name: string;
  settings: ChartSettings;
  quickIndicators: QuickIndicatorInstance[];
  createdAt: number;
}

export interface ReplayTradeContext {
  symbol: string;
  interval: Timeframe;
  side: LivePaperSide;
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  exitPrice: number;
  openedAt: number;
  closedAt: number;
  reason: LivePaperExitReason;
  netPnl: number;
}

export interface ChartPaneConfig {
  id: string;
  symbol: string;
  exchange: CcxtExchangeId;
  interval: Timeframe;
  chartType: ChartType;
  renkoBrickMode: RenkoBrickMode;
  renkoBrickSize: number;
  hideDrawings?: boolean;
  hideIndicators?: boolean;
}

export type RightDrawerTab = 'watchlist' | 'layers' | 'alerts' | 'dom' | null;

export interface OrderBookLevel {
  price: number;
  size: number;
  total: number;
}

export interface OrderBookSnapshot {
  symbol: string;
  exchange: CcxtExchangeId;
  timestamp: number;
  bestBid: number | null;
  bestAsk: number | null;
  midPrice: number | null;
  spread: number | null;
  spreadPct: number | null;
  bidVolume: number;
  askVolume: number;
  imbalancePct: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

export interface MarketTradePrint {
  id: string;
  timestamp: number;
  price: number;
  amount: number;
  notional: number;
  side: 'buy' | 'sell';
}

export interface MarketTradesSnapshot {
  symbol: string;
  exchange: CcxtExchangeId;
  timestamp: number;
  trades: MarketTradePrint[];
}

export type JournalMarketBias = '' | 'bullish' | 'bearish' | 'neutral';

export interface JournalDayMeta {
  date: string; // YYYY-MM-DD in active chart timezone
  rating: 1 | 2 | 3 | 4 | 5 | null;
  marketBias: JournalMarketBias;
  dailyNotes: string;
  updatedAt: number;
}

export type JournalMetaMap = Record<string, JournalDayMeta>;

export type AlertKind = 'price' | 'drawing' | 'indicator';

export type AlertCondition = 'cross' | 'cross_up' | 'cross_down' | 'gt' | 'lt';

export type AlertTriggerMode = 'once' | 'once_per_bar' | 'repeat';

export interface AlertRule {
  id: string;
  symbol: string;
  interval: Timeframe;
  kind: AlertKind;
  condition: AlertCondition;
  targetValue: number;
  drawingId?: string;
  drawingLabel?: string;
  sourcePlotId?: string;
  sourcePlotLabel?: string;
  targetPlotId?: string; // if omitted for indicator alert, compare source plot against targetValue
  targetPlotLabel?: string;
  triggerMode: AlertTriggerMode;
  cooldownSec: number;
  sound: boolean;
  message: string;
  enabled: boolean;
  createdAt: number;
  lastTriggeredAt?: number;
  lastTriggeredBarTime?: number;
  lastSourceValue?: number;
  lastTargetValue?: number;
}

export interface AlertLogEntry {
  id: string;
  alertId: string;
  symbol: string;
  conditionLabel: string;
  message: string;
  price: number;
  triggeredAt: number;
  acknowledged: boolean;
}
