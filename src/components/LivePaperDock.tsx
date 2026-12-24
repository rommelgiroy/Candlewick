import React, { useMemo, useState } from 'react';
import { Calendar, Download, Play, Search, ShieldCheck, Square, Trash2, X } from 'lucide-react';
import type { CcxtExchangeId, LivePaperAccount, LivePaperClosedTrade, LivePaperExitReason } from '../types/trading';
import { getDisplaySymbol } from '../utils/marketSpecs';
import {
  calcAccountEquity,
  calcPaperAnalytics,
  calcPaperStats,
  calcUnrealizedPnl,
  formatPaperPrice,
  getPositionLeverage,
  getPositionMarginUsed,
} from '../utils/paperTrading';
import {
  downloadTextFile,
  formatCurrency,
  formatPct,
  formatSignedCurrency,
} from '../utils/storage';

type PaperTab = 'positions' | 'orders' | 'history';

interface LivePaperDockProps {
  account: LivePaperAccount;
  activeSymbol: string;
  getPrice: (symbol: string, exchange: CcxtExchangeId) => number;
  onSelectPair: (symbol: string, exchange: CcxtExchangeId) => void;
  onClosePosition: (positionId: number) => void;
  onPartialClosePosition: (positionId: number, fraction: number) => void;
  onSetPositionBreakeven: (positionId: number) => void;
  onCloseAllPositions: () => void;
  onCancelOrder: (orderId: number) => void;
  onUpdatePositionNote: (positionId: number, note: string) => void;
  onUpdateTradeNote: (tradeId: number, note: string) => void;
  onDeleteTrade: (tradeId: number) => void;
  onReplayTrade?: (trade: LivePaperClosedTrade) => void;
  onOpenJournal?: () => void;
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

export const LivePaperDock: React.FC<LivePaperDockProps> = ({
  account,
  activeSymbol,
  getPrice,
  onSelectPair,
  onClosePosition,
  onPartialClosePosition,
  onSetPositionBreakeven,
  onCloseAllPositions,
  onCancelOrder,
  onUpdatePositionNote,
  onUpdateTradeNote,
  onDeleteTrade,
  onReplayTrade,
  onOpenJournal,
}) => {
  const [tab, setTab] = useState<PaperTab>('positions');
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | 'long' | 'short'>('all');
  const [reasonFilter, setReasonFilter] = useState<'all' | LivePaperExitReason>('all');

  const summary = useMemo(() => calcAccountEquity(account, getPrice), [account, getPrice]);
  const stats = useMemo(() => calcPaperStats(account.closedTrades), [account.closedTrades]);
  const analytics = useMemo(() => calcPaperAnalytics(account), [account]);

  const filteredTrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return account.closedTrades.filter((t) => {
      if (sideFilter !== 'all' && t.side !== sideFilter) return false;
      if (reasonFilter !== 'all' && t.reason !== reasonFilter) return false;
      if (q) {
        const hay = `${t.symbol} ${t.note} ${t.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [account.closedTrades, searchQuery, sideFilter, reasonFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || sideFilter !== 'all' || reasonFilter !== 'all';

  const handleExportCsv = () => {
    if (account.closedTrades.length === 0) return;
    const header = [
      'ID',
      'Symbol',
      'Exchange',
      'Side',
      'Leverage',
      'Is Partial',
      'Parent ID',
      'Opened',
      'Closed',
      'Entry Price',
      'Exit Price',
      'Notional ($)',
      'Qty',
      'Fees ($)',
      'Net PnL ($)',
      'Return (%)',
      'R-Multiple',
      'Reason',
      'Note',
    ].join(',');
    const lines = account.closedTrades.map((t) =>
      [
        t.id,
        t.symbol,
        t.exchange,
        t.side,
        t.leverage ?? 1,
        t.isPartial ? 'yes' : 'no',
        t.parentPositionId ?? '',
        `"${new Date(t.openedAt).toISOString()}"`,
        `"${new Date(t.closedAt).toISOString()}"`,
        t.entryPrice,
        t.exitPrice,
        t.sizeUsd.toFixed(2),
        t.qty.toFixed(6),
        t.commission.toFixed(4),
        t.netPnl.toFixed(2),
        t.returnPct.toFixed(2),
        typeof t.rMultiple === 'number' ? t.rMultiple.toFixed(2) : '',
        t.reason,
        `"${(t.note || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    downloadTextFile('live_paper_journal.csv', [header, ...lines].join('\n'), 'text/csv;charset=utf-8');
  };

  // Build mini SVG equity & drawdown path
  const equityChart = useMemo(() => {
    const pts = analytics.equitySeries;
    if (pts.length < 2) return null;
    const W = 440;
    const H = 64;
    const values = pts.map((p) => p.equity);
    const minV = Math.min(...values, account.startingBalance);
    const maxV = Math.max(...values, account.startingBalance);
    const span = Math.max(1, maxV - minV);
    const xAt = (i: number) => (i / Math.max(1, pts.length - 1)) * W;
    const yAt = (v: number) => H - 6 - ((v - minV) / span) * (H - 12);
    const baseLineY = yAt(account.startingBalance);
    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.equity).toFixed(1)}`)
      .join(' ');
    const lastEq = pts[pts.length - 1].equity;
    const isUp = lastEq >= account.startingBalance;
    const areaPath = `${linePath} L${W},${H} L0,${H} Z`;
    return { W, H, baseLineY, linePath, areaPath, isUp, lastEq };
  }, [analytics.equitySeries, account.startingBalance]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] overflow-hidden">
      {/* Sub-header: Tabs + Compact Exact KPIs */}
      <div className="px-3 py-1.5 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6]/70 dark:bg-[#18181a]/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 text-xs">
          {(
            [
              { id: 'positions', label: `Positions (${account.positions.length})` },
              { id: 'orders', label: `Orders (${account.pendingOrders.length})` },
              { id: 'history', label: `Journal (${account.closedTrades.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`pb-0.5 font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                  : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
          <span>
            <span className="text-[#7a7a82] font-sans mr-1">Eq</span>
            <strong>{formatCurrency(summary.equity)}</strong>
          </span>
          <span className="hidden sm:inline">
            <span className="text-[#7a7a82] font-sans mr-1">Bal</span>
            <strong>{formatCurrency(account.cashBalance)}</strong>
          </span>
          <span>
            <span className="text-[#7a7a82] font-sans mr-1">uPnL</span>
            <strong className={summary.unrealizedPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}>
              {formatSignedCurrency(summary.unrealizedPnl)}
            </strong>
          </span>
          <span className="hidden md:inline">
            <span className="text-[#7a7a82] font-sans mr-1">rPnL</span>
            <strong className={summary.realizedPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}>
              {formatSignedCurrency(summary.realizedPnl)}
            </strong>
          </span>
          <span className="hidden lg:inline text-[#7a7a82]">
            WR {stats.winRate.toFixed(0)}% · PF {Number.isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : '∞'}
          </span>

          {tab === 'positions' && account.positions.length > 0 && (
            <button
              type="button"
              onClick={onCloseAllPositions}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-sans font-semibold rounded border border-[#e53945]/50 text-[#e53945] hover:bg-[#e53945]/10 cursor-pointer"
            >
              <Square className="w-2.5 h-2.5" />
              <span>Close All</span>
            </button>
          )}

          {account.closedTrades.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-sans font-medium rounded border border-[#e4e4e7] dark:border-[#262629] hover:border-[#2962ff] cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
          )}

          {onOpenJournal && (
            <button
              type="button"
              onClick={onOpenJournal}
              title="Open full Trade Journal & P&L Calendar"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-sans font-semibold rounded border border-[#2962ff]/40 text-[#2962ff] dark:text-[#7da3ff] hover:bg-[#2962ff]/10 cursor-pointer whitespace-nowrap"
            >
              <Calendar className="w-3 h-3" />
              <span>Calendar</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-auto">
        {tab === 'positions' &&
          (account.positions.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#7a7a82] px-4 text-center">
              No open live paper positions. Use the Paper Trade ticket on the right to size trades by Risk %, leverage, and SL/TP.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead className="sticky top-0 bg-white dark:bg-[#121212] border-b border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] font-sans">
                <tr>
                  <th className="py-1.5 px-3 font-medium">Pair</th>
                  <th className="py-1.5 px-2 font-medium">Side</th>
                  <th className="py-1.5 px-2 font-medium text-right">Size / Mgn</th>
                  <th className="py-1.5 px-2 font-medium text-right">Entry</th>
                  <th className="py-1.5 px-2 font-medium text-right">Mark</th>
                  <th className="py-1.5 px-2 font-medium text-right">Liq</th>
                  <th className="py-1.5 px-2 font-medium text-right">SL / TP</th>
                  <th className="py-1.5 px-2 font-medium text-right">uPnL</th>
                  <th className="py-1.5 px-2 font-medium">Note</th>
                  <th className="py-1.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                {account.positions.map((pos) => {
                  const mark = getPrice(pos.symbol, pos.exchange) || pos.entryPrice;
                  const uPnl = calcUnrealizedPnl(pos, mark);
                  const margin = getPositionMarginUsed(pos);
                  const lev = getPositionLeverage(pos);
                  const uPct = margin > 0 ? (uPnl / margin) * 100 : 0;
                  const isActive = pos.symbol === activeSymbol;
                  const isTrailing = Boolean(pos.trailingStop?.active);
                  return (
                    <tr
                      key={pos.id}
                      className={`h-9 hover:bg-[#f4f4f6]/70 dark:hover:bg-[#18181a]/70 ${
                        isActive ? 'bg-[#2962ff]/5' : ''
                      }`}
                    >
                      <td className="py-1.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectPair(pos.symbol, pos.exchange)}
                          className="font-bold text-[#121212] dark:text-white hover:text-[#0fa981] cursor-pointer"
                        >
                          {getDisplaySymbol(pos.symbol)}
                        </button>
                        <span className="ml-1.5 text-[10px] text-[#7a7a82]">
                          {lev}x · {pos.exchange.toUpperCase()}
                        </span>
                      </td>
                      <td
                        className={`py-1.5 px-2 font-bold uppercase ${
                          pos.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                        }`}
                      >
                        {pos.side}
                      </td>
                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        <div>{formatCurrency(pos.sizeUsd)}</div>
                        <div className="text-[10px] text-[#7a7a82]">{formatCurrency(margin)}</div>
                      </td>
                      <td className="py-1.5 px-2 text-right">{formatPaperPrice(pos.entryPrice, pos.symbol)}</td>
                      <td className="py-1.5 px-2 text-right">{formatPaperPrice(mark, pos.symbol)}</td>
                      <td className="py-1.5 px-2 text-right text-[#e53945]">
                        {pos.liquidationPrice ? formatPaperPrice(pos.liquidationPrice, pos.symbol) : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right text-[10px] whitespace-nowrap">
                        <span className={isTrailing ? 'text-[#d97706] font-semibold' : 'text-[#e53945]'}>
                          {isTrailing ? 'T ' : ''}
                          {pos.stopLoss ? formatPaperPrice(pos.stopLoss, pos.symbol) : '—'}
                        </span>
                        {' / '}
                        <span className="text-[#0fa981]">
                          {pos.takeProfit ? formatPaperPrice(pos.takeProfit, pos.symbol) : '—'}
                        </span>
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right font-semibold whitespace-nowrap ${
                          uPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                        }`}
                      >
                        {formatSignedCurrency(uPnl)} ({formatPct(uPct, 2, true)})
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={pos.note}
                          onChange={(e) => onUpdatePositionNote(pos.id, e.target.value)}
                          placeholder="Add note..."
                          className="w-full min-w-[90px] px-1.5 py-0.5 text-[10px] font-sans bg-transparent border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#262629] focus:border-[#2962ff] rounded focus:outline-none"
                        />
                      </td>
                      <td className="py-1.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSetPositionBreakeven(pos.id)}
                            title="Move SL to fee-offset breakeven"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-sans rounded border border-[#e4e4e7] dark:border-[#262629] hover:border-[#2962ff] hover:text-[#2962ff] cursor-pointer"
                          >
                            <ShieldCheck className="w-2.5 h-2.5" />
                            <span>BE</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPartialClosePosition(pos.id, 0.5)}
                            title="Scale out 50% at market"
                            className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-[#0fa981]/50 text-[#0fa981] hover:bg-[#0fa981]/10 cursor-pointer"
                          >
                            50%
                          </button>
                          <button
                            type="button"
                            onClick={() => onClosePosition(pos.id)}
                            className="px-2 py-0.5 text-[10px] font-sans font-semibold rounded border border-[#e4e4e7] dark:border-[#262629] hover:border-[#e53945] hover:text-[#e53945] cursor-pointer"
                          >
                            Close
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}

        {tab === 'orders' &&
          (account.pendingOrders.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#7a7a82] px-4 text-center">
              No pending limit orders. Switch the order ticket to Limit to place resting entries you can drag directly on the chart.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead className="sticky top-0 bg-white dark:bg-[#121212] border-b border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] font-sans">
                <tr>
                  <th className="py-1.5 px-3 font-medium">Pair</th>
                  <th className="py-1.5 px-2 font-medium">Side</th>
                  <th className="py-1.5 px-2 font-medium text-right">Limit</th>
                  <th className="py-1.5 px-2 font-medium text-right">Current</th>
                  <th className="py-1.5 px-2 font-medium text-right">Dist %</th>
                  <th className="py-1.5 px-2 font-medium text-right">Size</th>
                  <th className="py-1.5 px-2 font-medium text-right">SL / TP</th>
                  <th className="py-1.5 px-2 font-medium">Created</th>
                  <th className="py-1.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                {account.pendingOrders.map((ord) => {
                  const mark = getPrice(ord.symbol, ord.exchange);
                  const distPct = mark > 0 ? ((ord.limitPrice - mark) / mark) * 100 : null;
                  return (
                    <tr key={ord.id} className="h-9 hover:bg-[#f4f4f6]/70 dark:hover:bg-[#18181a]/70">
                      <td className="py-1.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectPair(ord.symbol, ord.exchange)}
                          className="font-bold text-[#121212] dark:text-white hover:text-[#2962ff] cursor-pointer"
                        >
                          {getDisplaySymbol(ord.symbol)}
                        </button>
                        <span className="ml-1.5 text-[10px] text-[#7a7a82]">
                          {ord.leverage ?? 1}x{ord.triggerKind === 'stop' ? ' · STOP' : ''}{ord.ocoGroupId ? ' · OCO' : ''}
                        </span>
                      </td>
                      <td
                        className={`py-1.5 px-2 font-bold uppercase ${
                          ord.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                        }`}
                      >
                        {ord.side}
                      </td>
                      <td className="py-1.5 px-2 text-right font-semibold text-[#2962ff] dark:text-[#5b8cff]">
                        {formatPaperPrice(ord.limitPrice, ord.symbol)}
                      </td>
                      <td className="py-1.5 px-2 text-right text-[#7a7a82]">
                        {mark > 0 ? formatPaperPrice(mark, ord.symbol) : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right text-[#7a7a82]">
                        {distPct !== null ? formatPct(distPct, 2, true) : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right">{formatCurrency(ord.sizeUsd)}</td>
                      <td className="py-1.5 px-2 text-right text-[10px] whitespace-nowrap">
                        <span className="text-[#e53945]">{ord.stopLoss ? formatPaperPrice(ord.stopLoss, ord.symbol) : '—'}</span>
                        {' / '}
                        <span className="text-[#0fa981]">{ord.takeProfit ? formatPaperPrice(ord.takeProfit, ord.symbol) : '—'}</span>
                      </td>
                      <td className="py-1.5 px-2 text-[#7a7a82]">{fmtTime(ord.createdAt)}</td>
                      <td className="py-1.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onCancelOrder(ord.id)}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-sans rounded border border-[#e4e4e7] dark:border-[#262629] hover:border-[#e53945] hover:text-[#e53945] cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                          <span>Cancel</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}

        {tab === 'history' &&
          (account.closedTrades.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#7a7a82] px-4 text-center">
              Your realized equity curve, R-multiples, setup-tag stats, and closed paper trades appear here.
            </div>
          ) : (
            <div className="flex flex-col min-h-full">
              {/* Analytics Strip + Mini Realized Equity Curve */}
              <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6]/40 dark:bg-[#18181a]/40 shrink-0">
                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#e4e4e7]/80 dark:divide-[#262629] text-[10px] font-mono tabular-nums">
                  <div className="px-3 py-2">
                    <div className="font-sans text-[#7a7a82]">Expectancy</div>
                    <div className={`text-xs font-bold mt-0.5 ${stats.expectancy >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
                      {formatSignedCurrency(stats.expectancy)}
                    </div>
                    <div className="text-[#7a7a82] mt-0.5">
                      Avg R {stats.avgR !== null ? `${stats.avgR >= 0 ? '+' : ''}${stats.avgR.toFixed(2)}R` : '—'}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="font-sans text-[#7a7a82]">Profit Factor</div>
                    <div className="text-xs font-bold mt-0.5">
                      {Number.isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : '∞'}
                    </div>
                    <div className="text-[#7a7a82] mt-0.5">
                      Fees {formatCurrency(stats.totalFees)}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="font-sans text-[#7a7a82]">Max Drawdown</div>
                    <div className="text-xs font-bold text-[#e53945] mt-0.5">
                      -{analytics.maxDrawdownPct.toFixed(2)}%
                    </div>
                    <div className="text-[#7a7a82] mt-0.5">
                      {formatCurrency(-analytics.maxDrawdownAbs)}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="font-sans text-[#7a7a82]">Avg Win / Loss</div>
                    <div className="text-xs font-bold mt-0.5 truncate">
                      <span className="text-[#0fa981]">{formatCurrency(stats.avgWin)}</span>
                      <span className="text-[#7a7a82]"> / </span>
                      <span className="text-[#e53945]">{formatCurrency(stats.avgLoss)}</span>
                    </div>
                    <div className="text-[#7a7a82] mt-0.5">
                      Streak {analytics.maxConsecWins}W · {analytics.maxConsecLosses}L
                    </div>
                  </div>
                </div>

                {/* Realized Equity Curve SVG */}
                <div className="lg:col-span-5 px-3 py-1.5 border-t lg:border-t-0 lg:border-l border-[#e4e4e7]/80 dark:border-[#262629] flex flex-col justify-center">
                  <div className="flex items-center justify-between text-[10px] mb-0.5">
                    <span className="text-[#7a7a82]">Realized Equity Curve</span>
                    <span className={`font-mono tabular-nums font-semibold ${equityChart?.isUp ? 'text-[#0fa981]' : 'text-[#e53945]'}`}>
                      {formatCurrency(account.cashBalance)}
                    </span>
                  </div>
                  {equityChart ? (
                    <svg
                      viewBox={`0 0 ${equityChart.W} ${equityChart.H}`}
                      preserveAspectRatio="none"
                      className="w-full h-[46px] overflow-visible"
                      aria-label="Realized equity curve"
                    >
                      <line
                        x1={0}
                        x2={equityChart.W}
                        y1={equityChart.baseLineY}
                        y2={equityChart.baseLineY}
                        stroke="currentColor"
                        strokeOpacity="0.2"
                        strokeDasharray="3 3"
                      />
                      <path
                        d={equityChart.areaPath}
                        fill={equityChart.isUp ? 'rgba(15,169,129,0.14)' : 'rgba(229,57,69,0.14)'}
                      />
                      <path
                        d={equityChart.linePath}
                        fill="none"
                        stroke={equityChart.isUp ? '#0fa981' : '#e53945'}
                        strokeWidth="1.8"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  ) : (
                    <div className="text-[10px] text-[#7a7a82]">Close 1+ trades to plot equity.</div>
                  )}
                </div>
              </div>

              {/* Filter & Tag Breakdown Bar */}
              <div className="px-3 py-1.5 border-b border-[#e4e4e7] dark:border-[#262629] flex flex-wrap items-center justify-between gap-2 text-[10px] shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="relative">
                    <Search className="w-3 h-3 text-[#7a7a82] absolute left-1.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter symbol or note..."
                      className="pl-5 pr-2 py-0.5 w-36 bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none focus:border-[#2962ff]"
                    />
                  </div>
                  <select
                    value={sideFilter}
                    onChange={(e) => setSideFilter(e.target.value as 'all' | 'long' | 'short')}
                    aria-label="Filter by side"
                    className="px-1.5 py-0.5 bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none cursor-pointer"
                  >
                    <option value="all">All Sides</option>
                    <option value="long">Long</option>
                    <option value="short">Short</option>
                  </select>
                  <select
                    value={reasonFilter}
                    onChange={(e) => setReasonFilter(e.target.value as 'all' | LivePaperExitReason)}
                    aria-label="Filter by exit reason"
                    className="px-1.5 py-0.5 bg-[#f4f4f6] dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded focus:outline-none cursor-pointer"
                  >
                    <option value="all">All Exits</option>
                    <option value="TP">TP</option>
                    <option value="Partial TP">Partial TP</option>
                    <option value="SL">SL</option>
                    <option value="Trail">Trail</option>
                    <option value="Liq">Liq</option>
                    <option value="Manual">Manual</option>
                    <option value="Reverse">Reverse</option>
                  </select>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSideFilter('all');
                        setReasonFilter('all');
                      }}
                      className="text-[#2962ff] dark:text-[#5b8cff] hover:underline cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </div>

              {/* Filtered Closed Trades Table */}
              {filteredTrades.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#7a7a82]">
                  No closed trades match the current filters.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                  <thead className="sticky top-0 bg-white dark:bg-[#121212] border-b border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] font-sans">
                    <tr>
                      <th className="py-1.5 px-3 font-medium">Pair</th>
                      <th className="py-1.5 px-2 font-medium">Side</th>
                      <th className="py-1.5 px-2 font-medium text-right">Entry / Exit</th>
                      <th className="py-1.5 px-2 font-medium text-right">R</th>
                      <th className="py-1.5 px-2 font-medium text-right">Net P&amp;L</th>
                      <th className="py-1.5 px-2 font-medium">Reason</th>
                      <th className="py-1.5 px-2 font-medium">Closed</th>
                      <th className="py-1.5 px-2 font-medium">Note</th>
                      <th className="py-1.5 px-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                    {filteredTrades.map((t) => (
                      <tr key={`${t.id}-${t.closedAt}`} className="h-9 hover:bg-[#f4f4f6]/70 dark:hover:bg-[#18181a]/70">
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectPair(t.symbol, t.exchange)}
                            className="font-bold text-[#121212] dark:text-white hover:text-[#0fa981] cursor-pointer"
                          >
                            {getDisplaySymbol(t.symbol)}
                          </button>
                          {(t.leverage ?? 1) > 1 && (
                            <span className="ml-1 text-[10px] text-[#7a7a82]">{t.leverage}x</span>
                          )}
                        </td>
                        <td
                          className={`py-1.5 px-2 font-bold uppercase ${
                            t.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                          }`}
                        >
                          {t.side}
                        </td>
                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          <div>{formatPaperPrice(t.entryPrice, t.symbol)}</div>
                          <div className="text-[10px] text-[#7a7a82]">{formatPaperPrice(t.exitPrice, t.symbol)}</div>
                        </td>
                        <td
                          className={`py-1.5 px-2 text-right ${
                            typeof t.rMultiple === 'number'
                              ? t.rMultiple >= 0
                                ? 'text-[#0fa981]'
                                : 'text-[#e53945]'
                              : 'text-[#7a7a82]'
                          }`}
                        >
                          {typeof t.rMultiple === 'number'
                            ? `${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R`
                            : '—'}
                        </td>
                        <td
                          className={`py-1.5 px-2 text-right font-semibold whitespace-nowrap ${
                            t.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                          }`}
                        >
                          {formatSignedCurrency(t.netPnl)} ({formatPct(t.returnPct, 2, true)})
                        </td>
                        <td
                          className={`py-1.5 px-2 whitespace-nowrap ${
                            t.reason === 'TP' || t.reason === 'Partial TP'
                              ? 'text-[#0fa981]'
                              : t.reason === 'Trail'
                                ? 'text-[#d97706]'
                                : t.reason === 'SL' || t.reason === 'Liq'
                                  ? 'text-[#e53945]'
                                  : 'text-[#7a7a82]'
                          }`}
                        >
                          {t.reason}
                        </td>
                        <td className="py-1.5 px-2 text-[#7a7a82] whitespace-nowrap">{fmtTime(t.closedAt)}</td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={t.note}
                            onChange={(e) => onUpdateTradeNote(t.id, e.target.value)}
                            placeholder="Add note..."
                            className="w-full min-w-[90px] px-1.5 py-0.5 text-[10px] font-sans bg-transparent border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#262629] focus:border-[#2962ff] rounded focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            {onReplayTrade && (
                              <button
                                type="button"
                                onClick={() => onReplayTrade(t)}
                                title="Replay this trade on chart"
                                aria-label="Replay trade on chart"
                                className="p-1 text-[#7a7a82] hover:text-[#0fa981] cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteTrade(t.id)}
                              title="Remove from history"
                              className="p-1 text-[#7a7a82] hover:text-[#e53945] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
      </div>
    </div>
  );
};
