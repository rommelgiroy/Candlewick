# Candlewick 📈

> Professional TradingView-Grade Quant Trading, Pine Script v6 Studio & Real-Time Paper Trading Platform.

Candlewick is a high-performance web-based technical analysis studio built for quantitative traders, Pine Script algorithm developers, and active discretionary traders. It features a custom 60 FPS HTML5 Canvas charting engine, complete Pine Script v6 strategy backtesting and indicator parser, live cryptocurrency streams via CCXT, Yahoo Finance multi-asset data, a simulated paper trading engine with draggable on-chart SL/TP order lines, the Top 10 LuxAlgo indicator suite, and customizable drawing tools with Fibonacci level editors.

---

## 🌟 Key Features

### 1. High-Performance HTML5 Canvas Charting Engine
- **Ultra-Smooth 60 FPS Rendering**: Hardware-accelerated sub-pixel crispness optimized for Retina and High-DPI screens.
- **Physics-Based Navigation**: Smooth inertial panning, trackpad pinch zoom, cursor-anchored mouse wheel zoom, and manual price scale dragging.
- **Auto & Logarithmic Scaling**: Double-click the price axis to toggle Auto scale; double-click the time scale to fit all candles.
- **Real-Time Bar Countdown**: Live countdown timer displaying time remaining until current candle close.
- **Visual Customization**: Toggle between Japanese Candlesticks and Line chart. Fully customizable bullish/bearish candle bodies, borders, wicks, volume bars, grid lines, and crosshair styles.

### 2. Multi-Market Live Data Feeds & Bar Replay
- **Live Crypto Data**: Real-time tick streaming and historical OHLCV data from major exchanges via CCXT (Binance, OKX, Bybit, Coinbase, Kraken, etc.).
- **Yahoo Finance Integration**: Global equity tickers, indices (S&P 500, NASDAQ, Dow), ETFs, foreign exchange pairs, and commodities.
- **Multiple Timeframes**: 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 1d, 1w.
- **Interactive Bar Replay**: Practice execution and validate setups bar-by-bar with customizable playback speed (1x to 10x) and jump-to-bar scrubbing.

### 3. Live Paper Trading with Draggable On-Chart SL/TP
- **Simulated Trading Account**: Practice with a configurable starting balance ($10,000 default) with zero real financial risk.
- **Execution Types**: Instant Market orders and resting Limit orders with automatic fill simulation.
- **Draggable Visual Brackets**: Stop Loss (SL) and Take Profit (TP) order lines rendered directly on the chart canvas. Click and drag the handles to reposition stop and profit targets in real time with live dollar PnL and risk-to-reward previews.
- **Active Position Tracking**: Dedicated trade panel detailing Entry Price, Position Size (units and USD), Current Price, Stop Loss, Take Profit, R:R Ratio, and Live Unrealized PnL with 1-click market close.

### 4. Comprehensive Drawing Tools & Advanced Settings
- **Geometric & Trend Tools**: Trend Line, Ray, Extended Line, Horizontal Line, Horizontal Ray, Vertical Line, Cross Line, Parallel Channel, Pitchfork.
- **Fibonacci Suite**:
  - **Fib Retracement & Trend-Based Fib Extension**:
    - Complete level manager: 0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0, 1.272, 1.618, 2.618, 3.618, 4.236.
    - Checkbox to toggle each level on/off.
    - Custom numeric ratio inputs to add arbitrary Fibonacci ratios.
    - Custom color picker per level.
    - Reverse levels toggle.
    - Extend lines left and right.
    - Multi-level background fill shading.
    - Toggle price values and ratio level tags.
- **Long & Short Position Projection**:
  - Automatically calculates Risk-to-Reward Ratio (R:R).
  - Risk parameters: Account Size ($) and Risk Percentage (%) inputs calculate position size in units, dollar risk at SL, and dollar target at TP.
- **Annotations & Shapes**: Rectangles, Ellipses, Triangles, Polylines (Path), Freehand Brush, Highlighter, Arrows, Price Labels, and Inline Text Notes.
- **Floating Toolbar & Settings Modal**:
  - Quick-access floating toolbar on selection for color, line thickness (1–4px), stroke pattern (solid, dashed, dotted), lock/unlock, duplicate, and delete.
  - Full **Drawing Settings Modal** accessible via the Gear icon or by double-clicking any drawing on chart.

### 5. Pine Script v6 Backtesting & Diagnostics Engine
- **Pine Script v6 Syntax**: Compatible with `//@version=6`, `indicator()`, `strategy()`, `plot()`, `plotshape()`, `hline()`, and `bgcolor()`.
- **Built-in Technical Analysis (`ta.*`) Functions**:
  - `ta.sma`, `ta.ema`, `ta.rma`, `ta.wma`, `ta.vwma`
  - `ta.rsi`, `ta.macd`, `ta.atr`, `ta.supertrend`
  - `ta.bb` (Bollinger Bands), `ta.bbw`
  - `ta.stoch`, `ta.highest`, `ta.lowest`, `ta.crossover`, `ta.crossunder`
- **Quantitative Strategy Metrics**:
  - Net Profit ($ and %)
  - Win Rate (%)
  - Profit Factor
  - Maximum Drawdown ($ and %)
  - Sharpe Ratio
  - Total Closed Trades & Average Trade Duration
  - Full trade execution journal with Entry/Exit timestamps, prices, and signals.
- **Integrated Code Editor**: Syntax highlighting, code folding, error diagnostics, console log inspector, and built-in strategy presets.
- **Custom Strategy & Indicator Library**: Save custom Pine scripts, switch active strategies, inspect code, and delete obsolete user scripts.

### 6. Top 10 LuxAlgo Indicator Suite
Integrated high-probability institutional indicator algorithms:
1. **Smart Money Concepts (SMC)**: Break of Structure (BOS), Change of Character (CHoCH), Order Blocks, and Fair Value Gaps.
2. **Signals & Overlays (S&O)**: Volatility-filtered trend following buy/sell confirmation signals.
3. **HyperTrend**: Adaptive volatility breakout channels.
4. **SuperTrend AI (ST-AI)**: Machine-learning k-nearest neighbor clustering of market volatility regimes.
5. **Trendlines with Breaks (TLB)**: Automated fractal swing highs/lows with breakout detection.
6. **Fair Value Gaps (FVG)**: Imbalance zone identification with dynamic mitigation tracking.
7. **Order Blocks (OB)**: Institutional buying and selling footprint detection.
8. **Liquidity Sweeps**: Detects stop hunts and liquidity pool grab events.
9. **Oscillator Matrix**: Multi-timeframe momentum and overbought/oversold heatmap.
10. **Predictive Ranges**: Statistically projected forward support and resistance envelopes.

### 7. Classic Indicators with Quick Settings
- **Moving Averages (SMA & EMA)**: Custom lengths (9, 21, 50, 200) and custom line colors.
- **Bollinger Bands (BB)**: Configurable period and standard deviation multiplier with filled channel shading.
- **Volume-Weighted Average Price (VWAP)**: Intraday and multi-day volume-weighted benchmark.
- **Relative Strength Index (RSI)**: Dynamic sub-pane oscillator with 70/30 overbought and oversold thresholds.
- **MACD**: Sub-pane histogram, MACD line, and Signal line with zero-line crossovers.

---

## ⌨️ Shortcuts & Navigation

| Action | Shortcut / Gesture |
| :--- | :--- |
| **Pan Chart** | Click & Drag canvas or Scroll horizontally |
| **Zoom In / Out** | Mouse Wheel / Trackpad Pinch / Zoom toolbar buttons |
| **Reset Price Scale (Auto)** | Double-Click the Right Price Axis |
| **Reset View (Fit Candles)** | Double-Click the Bottom Time Axis |
| **Drawing Settings** | Double-Click any drawing or click the Toolbar Gear |
| **Delete Selected Drawing** | `Delete` or `Backspace` key |
| **Cancel Drawing / Tool** | `Escape` key |
| **Lock / Unlock Drawing** | Lock icon on floating toolbar |
| **Duplicate Drawing** | Duplicate icon on floating toolbar |

---

## 🏗️ Architecture & Technology Stack

- **Frontend Framework**: React 19 + TypeScript + Vite.
- **Styling**: Tailwind CSS with dark/light theme switching matching TradingView color standards.
- **Icons**: Lucide React.
- **Canvas Rendering**: 100% native HTML5 2D Canvas rendering for zero DOM overhead, minimal memory footprint, and instantaneous 60 FPS redraws.
- **Backend / Dev Server**: Node.js + Express with Vite middleware and market data proxy for seamless CORS-free live feeds.
- **Local Persistence**: `localStorage` key-value store for user drawings, indicator configs, paper trading positions, and custom Pine Script algorithms.

---

## 🚀 Getting Started

### Prerequisites
- Node.js (version 18 or newer recommended)
- npm or yarn

### Installation
```bash
# Install dependencies
npm install

# Start the development server
npm run dev
```

The application runs at `http://localhost:3000`.

### Building for Production
```bash
# Build the client bundle and compile the server
npm run build

# Start the production server
npm start
```

---

## 📄 License
MIT License. Built for traders, quants, and algorithm developers.
