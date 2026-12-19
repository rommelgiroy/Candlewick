import type {
  BacktestMetrics,
  EquityPoint,
  MonthlyReturnCell,
  OHLCVBar,
  SideBreakdown,
  Timeframe,
  TradeRecord,
} from '../types/trading';

function calcSideBreakdown(trades: TradeRecord[], initialCapital: number): SideBreakdown {
  const closed = trades.filter((t) => !t.isOpen);
  const totalTrades = closed.length;

  let winningTrades = 0;
  let losingTrades = 0;
  let evenTrades = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let netProfit = 0;
  let totalCommission = 0;
  let winPctSum = 0;
  let lossPctSum = 0;
  let allPctSum = 0;
  let largestWin = 0;
  let largestLoss = 0;
  let barsSum = 0;
  let winBarsSum = 0;
  let lossBarsSum = 0;
  let consecWins = 0;
  let consecLosses = 0;
  let maxConsecWins = 0;
  let maxConsecLosses = 0;

  for (const t of closed) {
    netProfit += t.netPnl;
    totalCommission += t.commission;
    allPctSum += t.returnPct;
    barsSum += t.barsHeld;

    if (t.netPnl > 0.0001) {
      winningTrades += 1;
      grossProfit += t.netPnl;
      winPctSum += t.returnPct;
      winBarsSum += t.barsHeld;
      if (t.netPnl > largestWin) largestWin = t.netPnl;
      consecWins += 1;
      consecLosses = 0;
      if (consecWins > maxConsecWins) maxConsecWins = consecWins;
    } else if (t.netPnl < -0.0001) {
      losingTrades += 1;
      grossLoss += Math.abs(t.netPnl);
      lossPctSum += t.returnPct;
      lossBarsSum += t.barsHeld;
      if (t.netPnl < largestLoss) largestLoss = t.netPnl;
      consecLosses += 1;
      consecWins = 0;
      if (consecLosses > maxConsecLosses) maxConsecLosses = consecLosses;
    } else {
      evenTrades += 1;
      consecWins = 0;
      consecLosses = 0;
    }
  }

  const winRatePct = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
  const netProfitPct = initialCapital > 0 ? (netProfit / initialCapital) * 100 : 0;
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99.99 : 0;
  const avgTrade = totalTrades > 0 ? netProfit / totalTrades : 0;
  const avgTradePct = totalTrades > 0 ? allPctSum / totalTrades : 0;
  const avgWin = winningTrades > 0 ? grossProfit / winningTrades : 0;
  const avgWinPct = winningTrades > 0 ? winPctSum / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? -grossLoss / losingTrades : 0;
  const avgLossPct = losingTrades > 0 ? lossPctSum / losingTrades : 0;
  const payoffRatio =
    avgLoss < 0 ? avgWin / Math.abs(avgLoss) : avgWin > 0 ? 99.99 : 0;
  const expectancy = avgTrade;

  return {
    totalTrades,
    winningTrades,
    losingTrades,
    evenTrades,
    winRatePct,
    netProfit,
    netProfitPct,
    grossProfit,
    grossLoss,
    profitFactor,
    avgTrade,
    avgTradePct,
    avgWin,
    avgWinPct,
    avgLoss,
    avgLossPct,
    largestWin,
    largestLoss,
    payoffRatio,
    expectancy,
    avgBarsInTrade: totalTrades > 0 ? barsSum / totalTrades : 0,
    avgBarsWinning: winningTrades > 0 ? winBarsSum / winningTrades : 0,
    avgBarsLosing: losingTrades > 0 ? lossBarsSum / losingTrades : 0,
    maxConsecWins,
    maxConsecLosses,
    totalCommission,
  };
}

function getPeriodsPerYear(interval: Timeframe): number {
  switch (interval) {
    case '1m':
      return 365 * 24 * 60;
    case '3m':
      return 365 * 24 * 20;
    case '5m':
      return 365 * 24 * 12;
    case '15m':
      return 365 * 24 * 4;
    case '30m':
      return 365 * 24 * 2;
    case '1h':
      return 365 * 24;
    case '2h':
      return 365 * 12;
    case '4h':
      return 365 * 6;
    case '6h':
      return 365 * 4;
    case '12h':
      return 365 * 2;
    case '1d':
      return 365;
    case '3d':
      return 121.67;
    case '1w':
      return 52;
    case '1M':
      return 12;
    default:
      return 252;
  }
}

export function computeBacktestMetrics(
  bars: OHLCVBar[],
  equityCurve: EquityPoint[],
  trades: TradeRecord[],
  initialCapital: number,
  interval: Timeframe,
  openPositionPnl: number
): BacktestMetrics {
  const n = equityCurve.length;
  const finalEquity = n > 0 ? equityCurve[n - 1].equity : initialCapital;
  const netProfit = finalEquity - initialCapital;
  const netProfitPct = initialCapital > 0 ? (netProfit / initialCapital) * 100 : 0;

  const firstClose = bars.length > 0 ? bars[0].close : 1;
  const lastClose = bars.length > 0 ? bars[bars.length - 1].close : firstClose;
  const buyHoldReturnPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const buyHoldProfit = (buyHoldReturnPct / 100) * initialCapital;
  const alphaPct = netProfitPct - buyHoldReturnPct;

  // Peak/trough drawdown and max run-up
  let peakEq = initialCapital;
  let peakDate = equityCurve[0]?.date ?? '';
  let maxDrawdownAbs = 0;
  let maxDrawdownPct = 0;
  let maxDrawdownStart = peakDate;
  let maxDrawdownEnd = peakDate;

  let troughEq = initialCapital;
  let maxRunupAbs = 0;
  let maxRunupPct = 0;
  let barsInMarket = 0;

  const barReturns: number[] = [];

  for (let i = 0; i < n; i++) {
    const pt = equityCurve[i];
    if (pt.positionQty !== 0) barsInMarket += 1;

    if (pt.equity > peakEq) {
      peakEq = pt.equity;
      peakDate = pt.date;
    }
    const ddAbs = peakEq - pt.equity;
    const ddPct = peakEq > 0 ? (ddAbs / peakEq) * 100 : 0;
    if (ddPct > maxDrawdownPct) {
      maxDrawdownPct = ddPct;
      maxDrawdownAbs = ddAbs;
      maxDrawdownStart = peakDate;
      maxDrawdownEnd = pt.date;
    }

    if (pt.equity < troughEq) {
      troughEq = pt.equity;
    }
    const runupAbs = pt.equity - troughEq;
    const runupPct = troughEq > 0 ? (runupAbs / troughEq) * 100 : 0;
    if (runupPct > maxRunupPct) {
      maxRunupPct = runupPct;
      maxRunupAbs = runupAbs;
    }

    if (i > 0) {
      const prev = equityCurve[i - 1].equity;
      barReturns.push(prev > 0 ? (pt.equity - prev) / prev : 0);
    }
  }

  // Elapsed years for CAGR
  let years = 1;
  if (bars.length >= 2) {
    const spanSec = bars[bars.length - 1].time - bars[0].time;
    years = Math.max(spanSec / (365.25 * 24 * 3600), 1 / 52);
  }
  const ratio = initialCapital > 0 ? Math.max(finalEquity, 0.01) / initialCapital : 1;
  const cagrPct = (Math.pow(ratio, 1 / years) - 1) * 100;

  // Risk-adjusted ratios (Sharpe, Sortino, Calmar) using 0% excess benchmark baseline
  const ppy = getPeriodsPerYear(interval);
  let meanR = 0;
  for (let i = 0; i < barReturns.length; i++) meanR += barReturns[i];
  meanR = barReturns.length > 0 ? meanR / barReturns.length : 0;

  let varSum = 0;
  let downSum = 0;
  for (let i = 0; i < barReturns.length; i++) {
    const d = barReturns[i] - meanR;
    varSum += d * d;
    if (barReturns[i] < 0) downSum += barReturns[i] * barReturns[i];
  }
  const stdR = barReturns.length > 1 ? Math.sqrt(varSum / (barReturns.length - 1)) : 0;
  const downDev = barReturns.length > 1 ? Math.sqrt(downSum / barReturns.length) : 0;

  const annualizedVolPct = stdR * Math.sqrt(ppy) * 100;
  const sharpeRatio = stdR > 1e-10 ? (meanR / stdR) * Math.sqrt(ppy) : 0;
  const sortinoRatio = downDev > 1e-10 ? (meanR / downDev) * Math.sqrt(ppy) : 0;
  const calmarRatio = maxDrawdownPct > 0.01 ? cagrPct / maxDrawdownPct : 0;
  const timeInMarketPct = n > 0 ? (barsInMarket / n) * 100 : 0;

  // Monthly returns breakdown
  const monthlyReturns: MonthlyReturnCell[] = [];
  if (equityCurve.length > 0) {
    let curKey = '';
    let curYear = 0;
    let curMonth = 0;
    let monthStartEq = initialCapital;
    let monthEndEq = equityCurve[0].equity;

    for (let i = 0; i < equityCurve.length; i++) {
      const pt = equityCurve[i];
      const d = new Date(pt.time * 1000);
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const key = `${y}-${m}`;

      if (curKey === '') {
        curKey = key;
        curYear = y;
        curMonth = m;
        monthStartEq = i > 0 ? equityCurve[i - 1].equity : initialCapital;
        monthEndEq = pt.equity;
      } else if (key !== curKey) {
        const ret = monthStartEq > 0 ? ((monthEndEq - monthStartEq) / monthStartEq) * 100 : 0;
        monthlyReturns.push({ year: curYear, month: curMonth, returnPct: ret });
        curKey = key;
        curYear = y;
        curMonth = m;
        monthStartEq = monthEndEq;
        monthEndEq = pt.equity;
      } else {
        monthEndEq = pt.equity;
      }
    }

    const lastRet = monthStartEq > 0 ? ((monthEndEq - monthStartEq) / monthStartEq) * 100 : 0;
    monthlyReturns.push({ year: curYear, month: curMonth, returnPct: lastRet });
  }

  return {
    initialCapital,
    finalEquity,
    netProfit,
    netProfitPct,
    buyHoldProfit,
    buyHoldReturnPct,
    alphaPct,
    cagrPct,
    annualizedVolPct,
    maxDrawdownAbs,
    maxDrawdownPct,
    maxDrawdownStart,
    maxDrawdownEnd,
    maxRunupAbs,
    maxRunupPct,
    sharpeRatio,
    sortinoRatio,
    calmarRatio,
    timeInMarketPct,
    openPositionPnl,
    all: calcSideBreakdown(trades, initialCapital),
    long: calcSideBreakdown(trades.filter((t) => t.direction === 'long'), initialCapital),
    short: calcSideBreakdown(trades.filter((t) => t.direction === 'short'), initialCapital),
    monthlyReturns,
  };
}
