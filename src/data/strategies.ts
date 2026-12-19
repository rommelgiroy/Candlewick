import type { SavedStrategy } from '../types/trading';

export const BUILT_IN_STRATEGIES: SavedStrategy[] = [
  {
    id: 'builtin-ema-momentum-v6',
    name: 'EMA Crossover Momentum',
    description: 'Pine v6 fast/slow EMA crossover with enum regime state, RSI filter, and ATR stop-loss / take-profit exits.',
    category: 'Momentum',
    builtIn: true,
    updatedAt: 1766080000000,
    defaultSymbol: 'SPY',
    code: `//@version=6
strategy("EMA Crossover Momentum", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_type=strategy.commission.percent, commission_value=0.05, fill_orders_on_standard_ohlc=true)

enum Regime
    bull
    bear
    neutral

// Strategy Inputs
fastLen = input.int(12, "Fast EMA Length", minval=3, maxval=60, step=1)
slowLen = input.int(34, "Slow EMA Length", minval=10, maxval=200, step=2)
rsiLen  = input.int(14, "RSI Filter Length", minval=5, maxval=40, step=1)
rsiMin  = input.int(48, "Min RSI for Long", minval=20, maxval=70, step=2)
atrLen  = input.int(14, "ATR Length", minval=5, maxval=30, step=1)
slMult  = input.float(2.2, "Stop Loss (ATR x)", minval=0.5, maxval=6.0, step=0.2)
tpMult  = input.float(4.5, "Take Profit (ATR x)", minval=1.0, maxval=10.0, step=0.5)

// Indicators
fastEma = ta.ema(close, fastLen)
slowEma = ta.ema(close, slowLen)
rsiVal  = ta.rsi(close, rsiLen)
atrVal  = ta.atr(atrLen)

regime = switch
    fastEma > slowEma and rsiVal > rsiMin => Regime.bull
    fastEma < slowEma and rsiVal < (100 - rsiMin) => Regime.bear
    => Regime.neutral

// Entry & Exit Conditions
longSignal = ta.crossover(fastEma, slowEma) and rsiVal > rsiMin
exitSignal = ta.crossunder(fastEma, slowEma)

if longSignal and strategy.position_size == 0
    strategy.entry("Long", strategy.long, comment="EMA Cross Up")
    strategy.exit("ATR Exit", from_entry="Long", stop=close - atrVal * slMult, limit=close + atrVal * tpMult, comment="Risk Exit")

if exitSignal and strategy.position_size > 0
    strategy.close("Long", comment="EMA Cross Down")

// Visuals
plot(fastEma, title="Fast EMA", color=#2962ff, linewidth=2)
plot(slowEma, title="Slow EMA", color=#f59e0b, linewidth=2)
bgcolor(regime == Regime.bull ? color.new(#089981, 93) : regime == Regime.bear ? color.new(#f23645, 94) : na)
`,
  },
  {
    id: 'builtin-rsi-meanrev-v6',
    name: 'RSI Mean Reversion (Multi-Pane)',
    description: 'Pine v6 oscillator strategy with overlay=false plotting RSI in a sub-pane and force_overlay=true for the 150-SMA trend filter.',
    category: 'Mean Reversion',
    builtIn: true,
    updatedAt: 1766070000000,
    defaultSymbol: 'QQQ',
    code: `//@version=6
strategy("RSI Mean Reversion", overlay=false, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_type=strategy.commission.percent, commission_value=0.05)

// Inputs
rsiLen     = input.int(10, "RSI Length", minval=2, maxval=30, step=1)
oversold   = input.int(34, "Oversold Threshold", minval=15, maxval=45, step=1)
overbought = input.int(68, "Exit RSI Level", minval=55, maxval=90, step=1)
trendLen   = input.int(150, "Trend Filter SMA", minval=50, maxval=300, step=10)
stopPct    = input.float(5.5, "Max Stop Loss %", minval=1.5, maxval=15.0, step=0.5)

// Series
rsiVal  = ta.rsi(close, rsiLen)
trendMa = ta.sma(close, trendLen)

inUptrend = close > trendMa
buyCond   = inUptrend and ta.crossunder(rsiVal, oversold)
exitCond  = ta.crossover(rsiVal, overbought) or close < trendMa * 0.96

if buyCond and strategy.position_size == 0
    strategy.entry("Pullback", strategy.long, comment="RSI Oversold")
    strategy.exit("Stop", from_entry="Pullback", stop=close * (1 - stopPct / 100), comment="Max Stop")

if exitCond and strategy.position_size > 0
    strategy.close("Pullback", comment="Mean Reverted")

// Oscillator Sub-Pane
hline(overbought, "Overbought", color=color.red, linestyle=hline.style_dashed)
hline(oversold, "Oversold", color=color.green, linestyle=hline.style_dashed)
plot(rsiVal, title="RSI", color=#a855f7, linewidth=2)

// Pine v6 force_overlay draws trend SMA on the main price chart!
plot(trendMa, title="Trend SMA", color=#2962ff, linewidth=2, force_overlay=true)
`,
  },
  {
    id: 'builtin-bb-breakout-v6',
    name: 'Bollinger Band Breakout',
    description: 'Pine v6 volatility expansion breakout using array-based bandwidth tracking with negative indexing and ATR risk stops.',
    category: 'Volatility',
    builtIn: true,
    updatedAt: 1766060000000,
    defaultSymbol: 'NVDA',
    code: `//@version=6
strategy("Bollinger Band Breakout", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=90, commission_type=strategy.commission.percent, commission_value=0.05)

// Parameters
bbLen   = input.int(20, "BB Length", minval=10, maxval=60, step=2)
bbMult  = input.float(2.0, "BB StdDev Mult", minval=1.0, maxval=3.5, step=0.1)
atrLen  = input.int(14, "ATR Length", minval=5, maxval=30, step=1)
slMult  = input.float(2.5, "Initial Stop (ATR x)", minval=1.0, maxval=5.0, step=0.25)

// Indicators
[basis, upper, lower] = ta.bb(close, bbLen, bbMult)
atrVal = ta.atr(atrLen)

// Track rolling bandwidth with Pine v6 negative array indexing
var widths = array.new<float>(0)
bw = (upper - lower) / basis * 100
if not na(bw)
    widths.push(bw)
    if widths.size() > 30
        widths.shift()

avgWidth = widths.size() >= 10 ? widths.avg() : bw
lastWidth = widths.size() > 0 ? widths.get(-1) : bw

breakoutUp = ta.crossover(close, upper) and lastWidth >= avgWidth * 0.85
breakdown  = ta.crossunder(close, basis)

if breakoutUp and strategy.position_size == 0
    strategy.entry("Breakout", strategy.long, comment="Upper Band Break")
    strategy.exit("Risk Stop", from_entry="Breakout", stop=close - atrVal * slMult, comment="ATR Stop")

if breakdown and strategy.position_size > 0
    strategy.close("Breakout", comment="Below Basis")

plot(basis, title="BB Basis", color=#787b86, linewidth=1)
plot(upper, title="BB Upper", color=#089981, linewidth=1)
plot(lower, title="BB Lower", color=#f23645, linewidth=1)
`,
  },
  {
    id: 'builtin-macd-trend-v6',
    name: 'MACD Trend Capture',
    description: 'Combines MACD signal crossovers with a macro EMA trend filter for systematic long and short participation.',
    category: 'Trend',
    builtIn: true,
    updatedAt: 1766050000000,
    defaultSymbol: 'BTC-USD',
    code: `//@version=6
strategy("MACD Trend Capture", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=90, commission_type=strategy.commission.percent, commission_value=0.08)

// Inputs
fastLen   = input.int(12, "MACD Fast", minval=5, maxval=30, step=1)
slowLen   = input.int(26, "MACD Slow", minval=15, maxval=60, step=1)
sigLen    = input.int(9, "Signal Length", minval=3, maxval=20, step=1)
regimeLen = input.int(120, "Macro EMA", minval=40, maxval=250, step=10)
useShort  = input.bool(true, "Enable Short Trades")

// Indicators
[macdLine, signalLine, histLine] = ta.macd(close, fastLen, slowLen, sigLen)
macroEma = ta.ema(close, regimeLen)

// Signals
longEntry  = ta.crossover(macdLine, signalLine) and close > macroEma
shortEntry = ta.crossunder(macdLine, signalLine) and close < macroEma

if longEntry
    strategy.entry("Long", strategy.long, comment="MACD Bull Cross")

if shortEntry
    if useShort
        strategy.entry("Short", strategy.short, comment="MACD Bear Cross")
    else
        strategy.close("Long", comment="Macro Exit")

if strategy.position_size > 0 and ta.crossunder(macdLine, signalLine)
    strategy.close("Long", comment="MACD Cross Down")

if strategy.position_size < 0 and ta.crossover(macdLine, signalLine)
    strategy.close("Short", comment="MACD Cross Up")

plot(macroEma, title="Macro EMA", color=#eab308, linewidth=2)
bgcolor(close > macroEma ? color.new(#089981, 94) : color.new(#f23645, 94))
`,
  },
  {
    id: 'builtin-supertrend-v6',
    name: 'Supertrend Adaptive',
    description: 'Systematic Pine v6 trend-following strategy flipping positions on ATR-scaled Supertrend direction changes.',
    category: 'Trend',
    builtIn: true,
    updatedAt: 1766040000000,
    defaultSymbol: 'ETH-USD',
    code: `//@version=6
strategy("Supertrend Adaptive", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_type=strategy.commission.percent, commission_value=0.06)

// Parameters
atrPeriod = input.int(10, "ATR Period", minval=3, maxval=40, step=1)
factor    = input.float(2.8, "Multiplier", minval=1.0, maxval=6.0, step=0.2)
longOnly  = input.bool(false, "Long Only Mode")

[supertrend, direction] = ta.supertrend(factor, atrPeriod)

bullFlip = ta.crossunder(direction, 0)
bearFlip = ta.crossover(direction, 0)

if bullFlip
    strategy.entry("ST Long", strategy.long, comment="Trend Flip Up")

if bearFlip
    if longOnly
        strategy.close("ST Long", comment="Trend Flip Down")
    else
        strategy.entry("ST Short", strategy.short, comment="Trend Flip Down")

plot(supertrend, title="Supertrend", color=#089981, linewidth=2)
bgcolor(direction < 0 ? color.new(#089981, 93) : color.new(#f23645, 93))
`,
  },
];

export const NEW_STRATEGY_TEMPLATE = `//@version=6
strategy("Custom Strategy", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_type=strategy.commission.percent, commission_value=0.05)

// Strategy inputs
length = input.int(20, "EMA Length", minval=5, maxval=100, step=1)

// Calculate indicator
maVal = ta.ema(close, length)

// Entry & exit rules
if ta.crossover(close, maVal)
    strategy.entry("Long", strategy.long, comment="Price > EMA")

if ta.crossunder(close, maVal)
    strategy.close("Long", comment="Price < EMA")

plot(maVal, title="EMA", color=#2962ff, linewidth=2)
`;

export const NEW_INDICATOR_OVERLAY_TEMPLATE = `//@version=6
indicator("Custom Indicator", overlay=true)

// Indicator inputs
fastLen = input.int(9, "Fast EMA", minval=2, maxval=100, step=1)
slowLen = input.int(21, "Slow EMA", minval=5, maxval=200, step=1)

// Calculate indicator lines
fastEma = ta.ema(close, fastLen)
slowEma = ta.ema(close, slowLen)

// Visual signals
bullCross = ta.crossover(fastEma, slowEma)
bearCross = ta.crossunder(fastEma, slowEma)

plot(fastEma, title="Fast EMA", color=#2962ff, linewidth=2)
plot(slowEma, title="Slow EMA", color=#ff9800, linewidth=2)
plotshape(bullCross, title="Bull Cross", style=shape.triangleup, location=location.belowbar, color=#089981, size=size.small)
plotshape(bearCross, title="Bear Cross", style=shape.triangledown, location=location.abovebar, color=#f23645, size=size.small)
`;

export const NEW_INDICATOR_OSCILLATOR_TEMPLATE = `//@version=6
indicator("Custom Oscillator", overlay=false)

// Oscillator inputs
rsiLen = input.int(14, "RSI Length", minval=2, maxval=100, step=1)
obLvl  = input.int(70, "Overbought", minval=55, maxval=95, step=1)
osLvl  = input.int(30, "Oversold", minval=5, maxval=45, step=1)

// Calculate oscillator
rsiVal = ta.rsi(close, rsiLen)
rsiMa  = ta.sma(rsiVal, 9)

hline(obLvl, "Overbought", color=#f23645)
hline(50, "Midline", color=#787b86)
hline(osLvl, "Oversold", color=#089981)
plot(rsiVal, title="RSI", color=#a855f7, linewidth=2)
plot(rsiMa, title="Signal", color=#ff9800, linewidth=1)
`;

export interface PineReferenceItem {
  category: 'Pine v6 Features' | 'Strategy' | 'Technical Analysis' | 'Arrays & Loops' | 'Visuals' | 'Inputs';
  signature: string;
  description: string;
  snippet: string;
}

export const PINE_REFERENCE_ITEMS: PineReferenceItem[] = [
  {
    category: 'Pine v6 Features',
    signature: '//@version=6',
    description: 'Enables Pine Script v6 mode with strict boolean evaluation, lazy and/or short-circuiting, float division, enums, negative array indexing, and force_overlay support.',
    snippet: '//@version=6\nstrategy("My v6 Strategy", overlay=true, fill_orders_on_standard_ohlc=true)',
  },
  {
    category: 'Pine v6 Features',
    signature: 'enum Name { member1, member2 }',
    description: 'Declares strongly-named enum constants used cleanly in switch expressions and regime classification.',
    snippet: 'enum Regime\n    bull\n    bear\n    neutral\n\nstate = close > ta.ema(close, 50) ? Regime.bull : Regime.bear',
  },
  {
    category: 'Pine v6 Features',
    signature: 'switch [expr] { cond => result }',
    description: 'Multi-branch pattern or condition switch statement and expression with default => branch.',
    snippet: 'signal = switch\n    ta.rsi(close, 14) > 70 => -1\n    ta.rsi(close, 14) < 30 => 1\n    => 0',
  },
  {
    category: 'Pine v6 Features',
    signature: 'plot(..., force_overlay=true)',
    description: 'Plots a series, hline, or signal directly onto the main price chart even when the script uses overlay=false.',
    snippet: 'plot(ta.sma(close, 200), title="SMA 200", color=#2962ff, force_overlay=true)',
  },
  {
    category: 'Arrays & Loops',
    signature: 'array.new<float>(size, init) / array.from(...) / arr.get(-1)',
    description: 'Creates typed arrays and supports Pine v6 negative indexing (-1 reads/writes the last element) plus method-call syntax (arr.push, arr.avg, arr.size).',
    snippet: 'var prices = array.new<float>(0)\nprices.push(close)\nif prices.size() > 20\n    prices.shift()\nlast = prices.get(-1)',
  },
  {
    category: 'Arrays & Loops',
    signature: 'for val in arr / for [idx, val] in arr',
    description: 'Iterates cleanly over array elements with optional index binding.',
    snippet: 'total = 0.0\nfor val in prices\n    total += val',
  },
  {
    category: 'Strategy',
    signature: 'strategy(title, overlay, initial_capital, default_qty_type, default_qty_value, commission_value, margin_long, margin_short, fill_orders_on_standard_ohlc)',
    description: 'Declares strategy configuration, capital, position sizing, commissions, slippage, and v6 execution flags.',
    snippet: 'strategy("Momentum v6", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_value=0.05)',
  },
  {
    category: 'Strategy',
    signature: 'strategy.entry(id, direction, qty, comment, when)',
    description: 'Submits a market entry order and automatically reverses opposite positions.',
    snippet: 'strategy.entry("Long", strategy.long, comment="Breakout")',
  },
  {
    category: 'Strategy',
    signature: 'strategy.exit(id, from_entry, stop, limit, profit, loss, trail_points, trail_offset, comment)',
    description: 'Attaches intrabar stop-loss, take-profit, or trailing stop exit rules to an open entry.',
    snippet: 'strategy.exit("Risk Exit", from_entry="Long", stop=close - atr * 2, limit=close + atr * 4)',
  },
  {
    category: 'Technical Analysis',
    signature: 'ta.ema / ta.sma / ta.rma / ta.wma / ta.vwma / ta.linreg / ta.median',
    description: 'Moving average, linear regression, and rolling median estimators.',
    snippet: 'reg = ta.linreg(close, 20, 0)\nema = ta.ema(close, 20)',
  },
  {
    category: 'Technical Analysis',
    signature: 'ta.rsi / ta.mfi / ta.obv / ta.cci / ta.stoch / ta.percentrank',
    description: 'Momentum, volume flow, and oscillator series.',
    snippet: 'rsiVal = ta.rsi(close, 14)\nmfiVal = ta.mfi(hlc3, 14)',
  },
  {
    category: 'Technical Analysis',
    signature: 'ta.macd / ta.bb / ta.supertrend / ta.dmi / ta.atr / ta.crossover / ta.crossunder',
    description: 'Tuple indicators and causal crossover detectors.',
    snippet: '[macdLine, sigLine, hist] = ta.macd(close, 12, 26, 9)\n[basis, upper, lower] = ta.bb(close, 20, 2.0)',
  },
  {
    category: 'Inputs',
    signature: 'input.int / input.float / input.bool / input.string / input.source',
    description: 'Exposes interactive parameter controls in the Inputs drawer and Optimizer sweep.',
    snippet: 'len = input.int(14, "Length", minval=2, maxval=100, step=1)',
  },
  {
    category: 'Visuals',
    signature: 'plot / hline / plotshape / bgcolor / log.info',
    description: 'Charts overlays, sub-pane oscillators, horizontal levels, signal markers, regime fills, and console log diagnostics.',
    snippet: 'hline(70, "OB", color=color.red)\nplot(rsiVal, title="RSI", color=#a855f7, linewidth=2)',
  },
];
