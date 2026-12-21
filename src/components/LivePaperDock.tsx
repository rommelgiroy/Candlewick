import React, { useMemo, useState } from 'react';
import { Download, Square, Trash2, X } from 'lucide-react';
import type { CcxtExchangeId, LivePaperAccount } from '../types/trading';
import {
  calcAccountEquity,
  calcPaperStats,
  calcUnrealizedPnl,
  formatPaperPrice,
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
  onCloseAllPositions: () => void;
  onCancelOrder: (orderId: number) => void;
  onUpdatePositionNote: (positionId: number, note: string) => void;
  onUpdateTradeNote: (tradeId: number, note: string) => void;
  onDeleteTrade: (tradeId: number) => void;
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
  onCloseAllPositions,
  onCancelOrder,
  onUpdatePositionNote,
  onUpdateTradeNote,
  onDeleteTrade,
}) => {
  const [tab, setTab] = useState<PaperTab>('positions');

  const summary = useMemo(() => calcAccountEquity(account, getPrice), [account, getPrice]);
  const stats = useMemo(() => calcPaperStats(account.closedTrades), [account.closedTrades]);

  const handleExportCsv = () => {
    if (account.closedTrades.length === 0) return;
    const header = [
      'ID',
      'Symbol',
      'Exchange',
      'Side',
      'Opened',
      'Closed',
      'Entry Price',
      'Exit Price',
      'Size ($)',
      'Qty',
      'Fees ($)',
      'Net PnL ($)',
      'Return (%)',
      'Reason',
      'Note',
    ].join(',');
    const lines = account.closedTrades.map((t) =>
      [
        t.id,
        t.symbol,
        t.exchange,
        t.side,
        `"${new Date(t.openedAt).toISOString()}"`,
        `"${new Date(t.closedAt).toISOString()}"`,
        t.entryPrice,
        t.exitPrice,
        t.sizeUsd.toFixed(2),
        t.qty.toFixed(6),
        t.commission.toFixed(4),
        t.netPnl.toFixed(2),
        t.returnPct.toFixed(2),
        t.reason,
        `"${(t.note || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    downloadTextFile('live_paper_trades.csv', [header, ...lines].join('\n'), 'text/csv;charset=utf-8');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] overflow-hidden">
      {/* Sub-header: Tabs + Compact KPIs */}
      <div className="px-3 py-1.5 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6]/70 dark:bg-[#18181a]/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 text-xs">
          {(
            [
              { id: 'positions', label: `Positions (${account.positions.length})` },
              { id: 'orders', label: `Orders (${account.pendingOrders.length})` },
              { id: 'history', label: `History (${account.closedTrades.length})` },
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
        </div>
      </div>

      {/* Table Body */}
      <div className="flex-1 min-h-0 overflow-auto">
        {tab === 'positions' && (
          account.positions.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#7a7a82] px-4 text-center">
              No open live paper positions. Use the Paper Trade ticket on the right to place Buy / Long or Sell / Short orders on live prices.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead className="sticky top-0 bg-white dark:bg-[#121212] border-b border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] font-sans">
                <tr>
                  <th className="py-1.5 px-3 font-medium">Pair</th>
                  <th className="py-1.5 px-2 font-medium">Side</th>
                  <th className="py-1.5 px-2 font-medium text-right">Size</th>
                  <th className="py-1.5 px-2 font-medium text-right">Entry</th>
                  <th className="py-1.5 px-2 font-medium text-right">Mark</th>
                  <th className="py-1.5 px-2 font-medium text-right">SL / TP</th>
                  <th className="py-1.5 px-2 font-medium text-right">Unrealized P&amp;L</th>
                  <th className="py-1.5 px-2 font-medium">Note</th>
                  <th className="py-1.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                {account.positions.map((pos) => {
                  const mark = getPrice(pos.symbol, pos.exchange) || pos.entryPrice;
                  const uPnl = calcUnrealizedPnl(pos, mark);
                  const uPct = pos.sizeUsd > 0 ? (uPnl / pos.sizeUsd) * 100 : 0;
                  const isActive = pos.symbol === activeSymbol;
                  return (
                    <tr
                      key={pos.id}
                      className={`hover:bg-[#f4f4f6]/70 dark:hover:bg-[#18181a]/70 ${
                        isActive ? 'bg-[#2962ff]/5' : ''
                      }`}
                    >
                      <td className="py-1.5 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectPair(pos.symbol, pos.exchange)}
                          className="font-bold text-[#121212] dark:text-white hover:text-[#2962ff] cursor-pointer"
                        >
                          {pos.symbol}
                        </button>
                        <span className="ml-1.5 text-[10px] text-[#7a7a82] uppercase">
                          {pos.exchange}
                        </span>
                      </td>
                      <td
                        className={`py-1.5 px-2 font-bold uppercase ${
                          pos.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                        }`}
                      >
                        {pos.side}
                      </td>
                      <td className="py-1.5 px-2 text-right">{formatCurrency(pos.sizeUsd)}</td>
                      <td className="py-1.5 px-2 text-right">{formatPaperPrice(pos.entryPrice)}</td>
                      <td className="py-1.5 px-2 text-right">{formatPaperPrice(mark)}</td>
                      <td className="py-1.5 px-2 text-right text-[10px]">
                        <span className="text-[#e53945]">{pos.stopLoss ? formatPaperPrice(pos.stopLoss) : '—'}</span>
                        {' / '}
                        <span className="text-[#0fa981]">{pos.takeProfit ? formatPaperPrice(pos.takeProfit) : '—'}</span>
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right font-semibold ${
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
                          className="w-full min-w-[100px] px-1.5 py-0.5 text-[10px] font-sans bg-transparent border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#262629] focus:border-[#2962ff] rounded focus:outline-none"
                        />
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onClosePosition(pos.id)}
                          className="px-2 py-0.5 text-[10px] font-sans font-semibold rounded border border-[#e4e4e7] dark:border-[#262629] hover:border-[#e53945] hover:text-[#e53945] cursor-pointer"
                        >
                          Close
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        )}

        {tab === 'orders' && (
          account.pendingOrders.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#7a7a82] px-4 text-center">
              No pending limit orders. Switch the order ticket to Limit to place resting entries.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead className="sticky top-0 bg-white dark:bg-[#121212] border-b border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] font-sans">
                <tr>
                  <th className="py-1.5 px-3 font-medium">Pair</th>
                  <th className="py-1.5 px-2 font-medium">Side</th>
                  <th className="py-1.5 px-2 font-medium text-right">Limit</th>
                  <th className="py-1.5 px-2 font-medium text-right">Current</th>
                  <th className="py-1.5 px-2 font-medium text-right">Size</th>
                  <th className="py-1.5 px-2 font-medium text-right">SL / TP</th>
                  <th className="py-1.5 px-2 font-medium">Created</th>
                  <th className="py-1.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                {account.pendingOrders.map((ord) => {
                  const mark = getPrice(ord.symbol, ord.exchange);
                  return (
                    <tr key={ord.id} className="hover:bg-[#f4f4f6]/70 dark:hover:bg-[#18181a]/70">
                      <td className="py-1.5 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectPair(ord.symbol, ord.exchange)}
                          className="font-bold text-[#121212] dark:text-white hover:text-[#2962ff] cursor-pointer"
                        >
                          {ord.symbol}
                        </button>
                      </td>
                      <td
                        className={`py-1.5 px-2 font-bold uppercase ${
                          ord.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                        }`}
                      >
                        {ord.side}
                      </td>
                      <td className="py-1.5 px-2 text-right font-semibold">
                        {formatPaperPrice(ord.limitPrice)}
                      </td>
                      <td className="py-1.5 px-2 text-right text-[#7a7a82]">
                        {mark > 0 ? formatPaperPrice(mark) : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right">{formatCurrency(ord.sizeUsd)}</td>
                      <td className="py-1.5 px-2 text-right text-[10px]">
                        <span className="text-[#e53945]">{ord.stopLoss ? formatPaperPrice(ord.stopLoss) : '—'}</span>
                        {' / '}
                        <span className="text-[#0fa981]">{ord.takeProfit ? formatPaperPrice(ord.takeProfit) : '—'}</span>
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
          )
        )}

        {tab === 'history' && (
          account.closedTrades.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#7a7a82] px-4 text-center">
              Closed paper trades appear here with net P&amp;L, fees, exit reason, and editable notes.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
              <thead className="sticky top-0 bg-white dark:bg-[#121212] border-b border-[#e4e4e7] dark:border-[#262629] text-[#7a7a82] font-sans">
                <tr>
                  <th className="py-1.5 px-3 font-medium">Pair</th>
                  <th className="py-1.5 px-2 font-medium">Side</th>
                  <th className="py-1.5 px-2 font-medium text-right">Entry</th>
                  <th className="py-1.5 px-2 font-medium text-right">Exit</th>
                  <th className="py-1.5 px-2 font-medium text-right">Net P&amp;L</th>
                  <th className="py-1.5 px-2 font-medium">Reason</th>
                  <th className="py-1.5 px-2 font-medium">Closed</th>
                  <th className="py-1.5 px-2 font-medium">Note</th>
                  <th className="py-1.5 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                {account.closedTrades.map((t) => (
                  <tr key={`${t.id}-${t.closedAt}`} className="hover:bg-[#f4f4f6]/70 dark:hover:bg-[#18181a]/70">
                    <td className="py-1.5 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectPair(t.symbol, t.exchange)}
                        className="font-bold text-[#121212] dark:text-white hover:text-[#2962ff] cursor-pointer"
                      >
                        {t.symbol}
                      </button>
                    </td>
                    <td
                      className={`py-1.5 px-2 font-bold uppercase ${
                        t.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                      }`}
                    >
                      {t.side}
                    </td>
                    <td className="py-1.5 px-2 text-right">{formatPaperPrice(t.entryPrice)}</td>
                    <td className="py-1.5 px-2 text-right">{formatPaperPrice(t.exitPrice)}</td>
                    <td
                      className={`py-1.5 px-2 text-right font-semibold ${
                        t.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                      }`}
                    >
                      {formatSignedCurrency(t.netPnl)} ({formatPct(t.returnPct, 2, true)})
                    </td>
                    <td className="py-1.5 px-2 text-[#7a7a82]">{t.reason}</td>
                    <td className="py-1.5 px-2 text-[#7a7a82] whitespace-nowrap">{fmtTime(t.closedAt)}</td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={t.note}
                        onChange={(e) => onUpdateTradeNote(t.id, e.target.value)}
                        placeholder="Add note..."
                        className="w-full min-w-[100px] px-1.5 py-0.5 text-[10px] font-sans bg-transparent border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#262629] focus:border-[#2962ff] rounded focus:outline-none"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteTrade(t.id)}
                        title="Remove from history"
                        className="p-1 text-[#7a7a82] hover:text-[#e53945] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>
    </div>
  );
};
