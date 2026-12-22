import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CcxtExchangeId,
  JournalDayMeta,
  JournalMarketBias,
  JournalMetaMap,
  LivePaperAccount,
  LivePaperClosedTrade,
  LivePaperExitReason,
} from '../types/trading';
import {
  buildJournalAttributions,
  buildJournalMonthWeeks,
  calcJournalSummary,
  getDateKeyInTz,
  type AttributionRow,
} from '../utils/journal';
import { getDisplaySymbol } from '../utils/marketSpecs';
import { DEFAULT_SETUP_TAGS, formatPaperPrice } from '../utils/paperTrading';
import {
  downloadTextFile,
  formatCurrency,
  formatPct,
  formatSignedCurrency,
} from '../utils/storage';
import { formatTimezoneShort, getTimezoneOffsetLabel } from '../utils/timezone';

type JournalTab = 'calendar' | 'analytics';

interface TradeJournalViewProps {
  account: LivePaperAccount;
  journalMeta: JournalMetaMap;
  timezone: string;
  onSaveDayMeta: (dateKey: string, patch: Partial<Omit<JournalDayMeta, 'date' | 'updatedAt'>>) => void;
  onUpdateTradeNote: (tradeId: number, note: string) => void;
  onUpdateTradeTags: (tradeId: number, tags: string[]) => void;
  onDeleteTrade: (tradeId: number) => void;
  onReplayTrade: (trade: LivePaperClosedTrade) => void;
  onSelectPair: (symbol: string, exchange: CcxtExchangeId) => void;
  onOpenPaperTicket: () => void;
  onClose: () => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatDateHeading(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getHeatBgClass(pnl: number, maxAbs: number, inMonth: boolean): string {
  if (!inMonth) return 'bg-[#f8f8fa]/60 dark:bg-[#101012]/60';
  if (Math.abs(pnl) < 0.0001 || maxAbs <= 0) return 'bg-white dark:bg-[#141416]';
  const ratio = Math.min(1, Math.abs(pnl) / maxAbs);
  if (pnl > 0) {
    if (ratio > 0.65) return 'bg-[#0fa981]/22 dark:bg-[#0fa981]/24';
    if (ratio > 0.3) return 'bg-[#0fa981]/14 dark:bg-[#0fa981]/16';
    return 'bg-[#0fa981]/7 dark:bg-[#0fa981]/9';
  }
  if (ratio > 0.65) return 'bg-[#e53945]/22 dark:bg-[#e53945]/24';
  if (ratio > 0.3) return 'bg-[#e53945]/14 dark:bg-[#e53945]/16';
  return 'bg-[#e53945]/7 dark:bg-[#e53945]/9';
}

const AttributionTable: React.FC<{ title: string; rows: AttributionRow[] }> = ({ title, rows }) => {
  const maxAbs = useMemo(
    () => rows.reduce((m, r) => Math.max(m, Math.abs(r.netPnl)), 0),
    [rows]
  );

  return (
    <div className="border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#141416] rounded-md overflow-hidden">
      <div className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717a] dark:text-[#9a9aa0]">
          {title}
        </h3>
        <span className="text-[10px] text-[#71717a] font-mono">{rows.length} groups</span>
      </div>
      {rows.length === 0 ? (
        <div className="px-3 py-6 text-center text-[11px] text-[#71717a]">No data for current filter.</div>
      ) : (
        <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
          <thead className="border-b border-[#e4e4e7]/70 dark:border-[#262629]/70 text-[#71717a] font-sans text-[10px]">
            <tr>
              <th className="py-1.5 px-3 font-medium">Group</th>
              <th className="py-1.5 px-2 font-medium text-right">Trades</th>
              <th className="py-1.5 px-2 font-medium text-right">Win %</th>
              <th className="py-1.5 px-2 font-medium text-right">Avg R</th>
              <th className="py-1.5 px-3 font-medium text-right">Net P&amp;L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
            {rows.map((r) => {
              const barPct = maxAbs > 0 ? Math.min(100, (Math.abs(r.netPnl) / maxAbs) * 100) : 0;
              return (
                <tr key={r.key} className="relative h-8 hover:bg-[#f4f4f6]/60 dark:hover:bg-[#1a1a1e]/60">
                  <td className="py-1 px-3 font-sans font-medium text-[#111113] dark:text-[#e4e4e7] whitespace-nowrap">
                    {r.label}
                  </td>
                  <td className="py-1 px-2 text-right text-[#71717a]">{r.trades}</td>
                  <td className="py-1 px-2 text-right text-[#111113] dark:text-[#e4e4e7]">
                    {r.trades > 0 ? `${r.winRate.toFixed(0)}%` : '—'}
                  </td>
                  <td
                    className={`py-1 px-2 text-right ${
                      r.avgR === null
                        ? 'text-[#71717a]'
                        : r.avgR >= 0
                          ? 'text-[#0fa981]'
                          : 'text-[#e53945]'
                    }`}
                  >
                    {r.avgR !== null ? `${r.avgR >= 0 ? '+' : ''}${r.avgR.toFixed(2)}R` : '—'}
                  </td>
                  <td className="py-1 px-3 text-right relative">
                    <span
                      className={`inline-block w-full max-w-[110px] text-right font-semibold ${
                        r.trades === 0
                          ? 'text-[#71717a]'
                          : r.netPnl >= 0
                            ? 'text-[#0fa981]'
                            : 'text-[#e53945]'
                      }`}
                    >
                      {r.trades === 0 ? '—' : formatSignedCurrency(r.netPnl)}
                    </span>
                    {r.trades > 0 && barPct > 0 && (
                      <div className="mt-0.5 ml-auto w-full max-w-[72px] h-0.5 bg-[#f4f4f6] dark:bg-[#222226] overflow-hidden">
                        <div
                          className={r.netPnl >= 0 ? 'h-full bg-[#0fa981]' : 'h-full bg-[#e53945]'}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};

export const TradeJournalView: React.FC<TradeJournalViewProps> = ({
  account,
  journalMeta,
  timezone,
  onSaveDayMeta,
  onUpdateTradeNote,
  onUpdateTradeTags,
  onDeleteTrade,
  onReplayTrade,
  onSelectPair,
  onOpenPaperTicket,
  onClose,
}) => {
  const todayKey = useMemo(() => getDateKeyInTz(Date.now(), timezone), [timezone]);
  const [viewYear, setViewYear] = useState<number>(() => {
    const [y] = todayKey.split('-').map(Number);
    return y || new Date().getUTCFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    const [, m] = todayKey.split('-').map(Number);
    return (m || new Date().getUTCMonth() + 1) - 1;
  });
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [activeTab, setActiveTab] = useState<JournalTab>('calendar');
  const [expandedTradeId, setExpandedTradeId] = useState<number | null>(null);
  const [customTagInput, setCustomTagInput] = useState('');
  const [savedNoticeAt, setSavedNoticeAt] = useState<number | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | 'long' | 'short'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'win' | 'loss'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [reasonFilter, setReasonFilter] = useState<'all' | LivePaperExitReason>('all');

  useEffect(() => {
    if (!savedNoticeAt) return;
    const t = window.setTimeout(() => setSavedNoticeAt(null), 1600);
    return () => window.clearTimeout(t);
  }, [savedNoticeAt]);

  const allAvailableTags = useMemo(() => {
    const set = new Set<string>(DEFAULT_SETUP_TAGS);
    for (const tr of account.closedTrades) {
      for (const tg of tr.setupTags ?? []) {
        const clean = tg.trim();
        if (clean) set.add(clean);
      }
    }
    return Array.from(set);
  }, [account.closedTrades]);

  const filteredTrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return account.closedTrades
      .filter((t) => {
        if (sideFilter !== 'all' && t.side !== sideFilter) return false;
        if (outcomeFilter === 'win' && t.netPnl <= 0) return false;
        if (outcomeFilter === 'loss' && t.netPnl >= 0) return false;
        if (reasonFilter !== 'all' && t.reason !== reasonFilter) return false;
        if (tagFilter !== 'all') {
          const tags = t.setupTags && t.setupTags.length > 0 ? t.setupTags : ['Untagged'];
          if (!tags.includes(tagFilter)) return false;
        }
        if (q) {
          const hay = `${t.symbol} ${t.note} ${t.reason} ${(t.setupTags ?? []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.closedAt - a.closedAt);
  }, [account.closedTrades, searchQuery, sideFilter, outcomeFilter, tagFilter, reasonFilter]);

  const hasFilters =
    searchQuery.trim() !== '' ||
    sideFilter !== 'all' ||
    outcomeFilter !== 'all' ||
    tagFilter !== 'all' ||
    reasonFilter !== 'all';

  const tradesByDate = useMemo(() => {
    const map = new Map<string, LivePaperClosedTrade[]>();
    for (const t of filteredTrades) {
      const key = getDateKeyInTz(t.closedAt, timezone);
      const list = map.get(key);
      if (list) list.push(t);
      else map.set(key, [t]);
    }
    return map;
  }, [filteredTrades, timezone]);

  const monthWeeks = useMemo(
    () => buildJournalMonthWeeks(viewYear, viewMonth, tradesByDate, todayKey),
    [viewYear, viewMonth, tradesByDate, todayKey]
  );

  const monthMaxAbsDailyPnl = useMemo(() => {
    let maxAbs = 0;
    for (const wk of monthWeeks) {
      for (const day of wk.days) {
        if (day.inCurrentMonth && day.tradeCount > 0) {
          maxAbs = Math.max(maxAbs, Math.abs(day.netPnl));
        }
      }
    }
    return maxAbs;
  }, [monthWeeks]);

  const visibleMonthTrades = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    return filteredTrades.filter((t) => getDateKeyInTz(t.closedAt, timezone).startsWith(prefix));
  }, [filteredTrades, viewYear, viewMonth, timezone]);

  const summary = useMemo(
    () => calcJournalSummary(activeTab === 'calendar' ? visibleMonthTrades : filteredTrades, timezone),
    [activeTab, visibleMonthTrades, filteredTrades, timezone]
  );

  const attributions = useMemo(
    () => buildJournalAttributions(filteredTrades, timezone),
    [filteredTrades, timezone]
  );

  const selectedDayTrades = useMemo(
    () => tradesByDate.get(selectedDateKey) ?? [],
    [tradesByDate, selectedDateKey]
  );

  const selectedDayStats = useMemo(
    () => calcJournalSummary(selectedDayTrades, timezone),
    [selectedDayTrades, timezone]
  );

  const selectedMeta: JournalDayMeta = journalMeta[selectedDateKey] ?? {
    date: selectedDateKey,
    rating: null,
    marketBias: '',
    dailyNotes: '',
    updatedAt: 0,
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const [y, m] = todayKey.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
    setSelectedDateKey(todayKey);
  };

  const handleMetaChange = (patch: Partial<Omit<JournalDayMeta, 'date' | 'updatedAt'>>) => {
    onSaveDayMeta(selectedDateKey, patch);
    setSavedNoticeAt(Date.now());
  };

  const toggleTradeTag = (trade: LivePaperClosedTrade, tag: string) => {
    const current = trade.setupTags ?? [];
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];
    onUpdateTradeTags(trade.id, next);
  };

  const handleAddCustomTag = (trade: LivePaperClosedTrade) => {
    const clean = customTagInput.trim();
    if (!clean) return;
    const current = trade.setupTags ?? [];
    if (!current.includes(clean)) {
      onUpdateTradeTags(trade.id, [...current, clean]);
    }
    setCustomTagInput('');
  };

  const handleExportCsv = () => {
    if (filteredTrades.length === 0) return;
    const header = [
      'Date',
      'ID',
      'Symbol',
      'Exchange',
      'Side',
      'Leverage',
      'Entry',
      'Exit',
      'Notional ($)',
      'Fees ($)',
      'Net PnL ($)',
      'Return (%)',
      'R-Multiple',
      'Reason',
      'Setup Tags',
      'Note',
    ].join(',');
    const lines = filteredTrades.map((t) =>
      [
        getDateKeyInTz(t.closedAt, timezone),
        t.id,
        t.symbol,
        t.exchange,
        t.side,
        t.leverage ?? 1,
        t.entryPrice,
        t.exitPrice,
        t.sizeUsd.toFixed(2),
        t.commission.toFixed(4),
        t.netPnl.toFixed(2),
        t.returnPct.toFixed(2),
        typeof t.rMultiple === 'number' ? t.rMultiple.toFixed(2) : '',
        t.reason,
        `"${(t.setupTags ?? []).join('; ')}"`,
        `"${(t.note || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    downloadTextFile('trade_journal_export.csv', [header, ...lines].join('\n'), 'text/csv;charset=utf-8');
  };

  const tzLabel = getTimezoneOffsetLabel(timezone);
  const netReturnPct =
    account.startingBalance > 0 ? (summary.netPnl / account.startingBalance) * 100 : 0;

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#f4f4f6] dark:bg-[#121212] text-[#111113] dark:text-[#e4e4e7] overflow-hidden">
      {/* Top Bar */}
      <div className="px-4 py-2.5 border-b border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#2962ff] shrink-0" />
            <span className="text-[11px] text-[#71717a] dark:text-[#8c8c94] hidden sm:inline">
              Workspace /
            </span>
            <h1 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white whitespace-nowrap">
              Trade Journal &amp; P&amp;L Calendar
            </h1>
          </div>
          <span className="text-[11px] text-[#71717a] font-mono hidden md:inline">
            · {tzLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded border border-[#e4e4e7] dark:border-[#2a2a2e] overflow-hidden text-[11px]">
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className={`px-3 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'calendar'
                  ? 'bg-[#2962ff] text-white'
                  : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
              }`}
            >
              Calendar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`px-3 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'bg-[#2962ff] text-white'
                  : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
              }`}
            >
              Analytics &amp; Ledger
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTrades.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#18181b] hover:border-[#2962ff] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade journal"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#e4e4e7] dark:border-[#2a2a2e] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </div>

      {/* Empty State when account has 0 closed trades */}
      {account.closedTrades.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-4">
          <div className="w-12 h-12 rounded-lg border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#18181b] flex items-center justify-center">
            <Calendar className="w-5 h-5 text-[#2962ff]" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="text-[16px] font-semibold text-[#111113] dark:text-white">
              Your Trade Journal Is Ready
            </h2>
            <p className="text-[12px] leading-relaxed text-[#71717a] dark:text-[#9a9aa0]">
              Closed paper positions automatically populate this monthly P&amp;L calendar with R-multiples, win rates, setup attribution, and chart replays. You can still select any date later to log daily notes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPaperTicket();
              }}
              className="px-4 py-2 text-[12px] font-semibold rounded bg-[#2962ff] text-white hover:bg-[#1e50d8] transition-colors cursor-pointer"
            >
              Open Paper Order Ticket
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* KPI Strip (Single-elevation flat divider grid) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-b border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] divide-x divide-y lg:divide-y-0 divide-[#e4e4e7] dark:divide-[#242427] shrink-0">
            <div className="px-4 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#71717a]">
                {activeTab === 'calendar' ? 'Month Net P&L' : 'Filtered Net P&L'}
              </div>
              <div
                className={`mt-0.5 text-[16px] font-mono font-semibold tabular-nums ${
                  summary.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                }`}
              >
                {formatSignedCurrency(summary.netPnl)}
              </div>
              <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                {formatPct(netReturnPct, 2, true)} · {summary.totalTrades} trades
              </div>
            </div>

            <div className="px-4 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Win Rate</div>
              <div className="mt-0.5 text-[16px] font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                {summary.winRate.toFixed(1)}%
              </div>
              <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                {summary.wins}W · {summary.losses}L
              </div>
            </div>

            <div className="px-4 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Profit Factor</div>
              <div className="mt-0.5 text-[16px] font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                {Number.isFinite(summary.profitFactor) ? summary.profitFactor.toFixed(2) : '∞'}
              </div>
              <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                {formatCurrency(summary.grossProfit)} / {formatCurrency(summary.grossLoss)}
              </div>
            </div>

            <div className="px-4 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Avg R-Multiple</div>
              <div
                className={`mt-0.5 text-[16px] font-mono font-semibold tabular-nums ${
                  summary.avgR === null
                    ? 'text-[#71717a]'
                    : summary.avgR >= 0
                      ? 'text-[#0fa981]'
                      : 'text-[#e53945]'
                }`}
              >
                {summary.avgR !== null
                  ? `${summary.avgR >= 0 ? '+' : ''}${summary.avgR.toFixed(2)}R`
                  : '—'}
              </div>
              <div className="text-[10px] text-[#71717a]">Initial SL risk basis</div>
            </div>

            <div className="px-4 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Expectancy</div>
              <div
                className={`mt-0.5 text-[16px] font-mono font-semibold tabular-nums ${
                  summary.expectancyUsd >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                }`}
              >
                {formatSignedCurrency(summary.expectancyUsd)}
              </div>
              <div className="text-[10px] text-[#71717a]">Per closed trade</div>
            </div>

            <div className="px-4 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Trading Days</div>
              <div className="mt-0.5 text-[16px] font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                <span className="text-[#0fa981]">{summary.greenDays}G</span>
                <span className="text-[#71717a] mx-1">/</span>
                <span className="text-[#e53945]">{summary.redDays}R</span>
              </div>
              <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                Streak {summary.bestStreak}W · {summary.worstStreak}L
              </div>
            </div>
          </div>

          {/* Shared Filter Bar */}
          <div className="px-4 py-2 border-b border-[#e4e4e7] dark:border-[#242427] bg-[#f8f8fa] dark:bg-[#161618] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search symbol, tag, note..."
                  className="pl-7 pr-2.5 py-1 w-48 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded text-[11px] focus:outline-none focus:border-[#2962ff]"
                />
              </div>

              <select
                value={sideFilter}
                onChange={(e) => setSideFilter(e.target.value as 'all' | 'long' | 'short')}
                aria-label="Filter by side"
                className="px-2 py-1 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded text-[11px] focus:outline-none focus:border-[#2962ff] cursor-pointer"
              >
                <option value="all">All Sides</option>
                <option value="long">Long</option>
                <option value="short">Short</option>
              </select>

              <select
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value as 'all' | 'win' | 'loss')}
                aria-label="Filter by outcome"
                className="px-2 py-1 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded text-[11px] focus:outline-none focus:border-[#2962ff] cursor-pointer"
              >
                <option value="all">All Outcomes</option>
                <option value="win">Winners</option>
                <option value="loss">Losers</option>
              </select>

              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                aria-label="Filter by setup tag"
                className="px-2 py-1 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded text-[11px] focus:outline-none focus:border-[#2962ff] cursor-pointer"
              >
                <option value="all">All Tags</option>
                <option value="Untagged">Untagged</option>
                {allAvailableTags.map((tg) => (
                  <option key={tg} value={tg}>
                    {tg}
                  </option>
                ))}
              </select>

              <select
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value as 'all' | LivePaperExitReason)}
                aria-label="Filter by exit reason"
                className="px-2 py-1 bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded text-[11px] focus:outline-none focus:border-[#2962ff] cursor-pointer"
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

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSideFilter('all');
                    setOutcomeFilter('all');
                    setTagFilter('all');
                    setReasonFilter('all');
                  }}
                  className="text-[#2962ff] dark:text-[#5b8cff] hover:underline font-medium cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="text-[11px] text-[#71717a] font-mono tabular-nums">
              {filteredTrades.length} of {account.closedTrades.length} trades shown
            </div>
          </div>

          {/* Main Content Body */}
          {activeTab === 'calendar' ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* Calendar Grid Pane */}
              <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-auto p-4 gap-3">
                {/* Month Navigation */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePrevMonth}
                      aria-label="Previous month"
                      className="p-1.5 rounded border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#18181b] hover:border-[#2962ff] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <h2 className="text-[17px] font-semibold tracking-tight min-w-[165px] text-center text-[#111113] dark:text-white">
                      {MONTH_NAMES[viewMonth]} {viewYear}
                    </h2>
                    <button
                      type="button"
                      onClick={handleNextMonth}
                      aria-label="Next month"
                      className="p-1.5 rounded border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#18181b] hover:border-[#2962ff] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleJumpToday}
                      className="ml-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#18181b] hover:border-[#2962ff] cursor-pointer"
                    >
                      Today
                    </button>
                  </div>

                  <div className="text-[11px] font-mono tabular-nums text-[#71717a]">
                    Max Day:{' '}
                    <span className="text-[#0fa981]">
                      {summary.maxDailyGain > 0 ? formatSignedCurrency(summary.maxDailyGain) : '$0.00'}
                    </span>
                    {' · '}
                    <span className="text-[#e53945]">
                      {summary.maxDailyLoss < 0 ? formatSignedCurrency(summary.maxDailyLoss) : '$0.00'}
                    </span>
                  </div>
                </div>

                {/* Calendar Matrix */}
                <div className="border border-[#e4e4e7] dark:border-[#262629] rounded-md overflow-hidden bg-[#e4e4e7] dark:bg-[#262629]">
                  {/* Weekday Headers */}
                  <div className="grid grid-cols-8 gap-px bg-[#e4e4e7] dark:bg-[#262629]">
                    {WEEKDAY_HEADERS.map((wd) => (
                      <div
                        key={wd}
                        className="px-2 py-1.5 bg-[#f8f8fa] dark:bg-[#18181b] text-[10px] font-semibold uppercase tracking-wider text-[#71717a] text-center"
                      >
                        {wd}
                      </div>
                    ))}
                    <div className="px-2 py-1.5 bg-[#f8f8fa] dark:bg-[#18181b] text-[10px] font-semibold uppercase tracking-wider text-[#2962ff] text-center">
                      Week
                    </div>
                  </div>

                  {/* Week Rows */}
                  <div className="flex flex-col gap-px mt-px">
                    {monthWeeks.map((week) => (
                      <div key={week.weekIndex} className="grid grid-cols-8 gap-px">
                        {week.days.map((day) => {
                          const isSelected = day.dateKey === selectedDateKey;
                          const hasNote = Boolean(
                            journalMeta[day.dateKey]?.dailyNotes?.trim() ||
                              journalMeta[day.dateKey]?.rating
                          );
                          return (
                            <button
                              key={day.dateKey}
                              type="button"
                              onClick={() => {
                                setSelectedDateKey(day.dateKey);
                                if (!day.inCurrentMonth) {
                                  const [y, m] = day.dateKey.split('-').map(Number);
                                  if (y && m) {
                                    setViewYear(y);
                                    setViewMonth(m - 1);
                                  }
                                }
                              }}
                              className={`min-h-[88px] p-2 flex flex-col justify-between text-left transition-colors cursor-pointer relative ${getHeatBgClass(
                                day.netPnl,
                                monthMaxAbsDailyPnl,
                                day.inCurrentMonth
                              )} ${
                                isSelected
                                  ? 'ring-2 ring-inset ring-[#2962ff] z-10'
                                  : 'hover:brightness-95 dark:hover:brightness-110'
                              }`}
                            >
                              <div className="w-full flex items-center justify-between gap-1">
                                <span
                                  className={`text-[11px] font-mono tabular-nums ${
                                    day.isToday
                                      ? 'font-bold text-[#2962ff]'
                                      : day.inCurrentMonth
                                        ? 'font-medium text-[#111113] dark:text-[#e4e4e7]'
                                        : 'text-[#a1a1aa] dark:text-[#52525b]'
                                  }`}
                                >
                                  {day.dayOfMonth}
                                </span>
                                {hasNote && (
                                  <FileText
                                    className="w-3 h-3 text-[#2962ff] opacity-80"
                                    aria-label="Has daily journal note"
                                  />
                                )}
                              </div>

                              {day.tradeCount > 0 ? (
                                <div className="space-y-0.5 mt-1">
                                  <div
                                    className={`text-[12px] sm:text-[13px] font-mono font-semibold tabular-nums truncate ${
                                      day.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                                    }`}
                                  >
                                    {formatSignedCurrency(day.netPnl)}
                                  </div>
                                  <div className="text-[10px] font-mono text-[#71717a] dark:text-[#a1a1aa] tabular-nums truncate">
                                    {day.tradeCount} {day.tradeCount === 1 ? 'trade' : 'trades'}
                                    {day.avgR !== null
                                      ? ` · ${day.avgR >= 0 ? '+' : ''}${day.avgR.toFixed(1)}R`
                                      : ''}
                                  </div>
                                </div>
                              ) : (
                                <div className="text-[10px] text-transparent select-none">—</div>
                              )}
                            </button>
                          );
                        })}

                        {/* Weekly Summary Cell */}
                        <div className="min-h-[88px] p-2 bg-[#f8f8fa] dark:bg-[#17171a] flex flex-col justify-between text-right">
                          <div className="text-[10px] font-sans uppercase tracking-wider text-[#71717a]">
                            W{week.weekIndex + 1}
                          </div>
                          {week.tradeCount > 0 ? (
                            <div className="space-y-0.5">
                              <div
                                className={`text-[12px] sm:text-[13px] font-mono font-semibold tabular-nums ${
                                  week.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                                }`}
                              >
                                {formatSignedCurrency(week.netPnl)}
                              </div>
                              <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                                {week.activeDays}d · {week.tradeCount}t
                              </div>
                            </div>
                          ) : (
                            <div className="text-[10px] font-mono text-[#a1a1aa] dark:text-[#52525b]">
                              —
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Day Inspector & Daily Reflection */}
              <aside className="w-full lg:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-col min-h-0 overflow-y-auto">
                {/* Selected Date Header */}
                <div className="px-4 py-3 border-b border-[#e4e4e7] dark:border-[#242427] flex items-center justify-between gap-2 shrink-0">
                  <div>
                    <div className="text-[13px] font-semibold text-[#111113] dark:text-white">
                      {formatDateHeading(selectedDateKey)}
                    </div>
                    <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                      {selectedDayStats.totalTrades} closed ·{' '}
                      {selectedDayStats.totalTrades > 0
                        ? `${selectedDayStats.winRate.toFixed(0)}% WR`
                        : 'No executions'}
                    </div>
                  </div>
                  <div
                    className={`text-[15px] font-mono font-semibold tabular-nums ${
                      selectedDayStats.totalTrades === 0
                        ? 'text-[#71717a]'
                        : selectedDayStats.netPnl >= 0
                          ? 'text-[#0fa981]'
                          : 'text-[#e53945]'
                    }`}
                  >
                    {selectedDayStats.totalTrades > 0
                      ? formatSignedCurrency(selectedDayStats.netPnl)
                      : '$0.00'}
                  </div>
                </div>

                {/* Daily Reflection Form */}
                <div className="px-4 py-3 border-b border-[#e4e4e7] dark:border-[#242427] space-y-2.5 shrink-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717a]">
                      Daily Reflection
                    </h3>
                    {savedNoticeAt && (
                      <span className="text-[10px] text-[#0fa981] font-medium">Saved</span>
                    )}
                  </div>

                  {/* Bias & Execution Rating */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex rounded border border-[#e4e4e7] dark:border-[#2a2a2e] overflow-hidden text-[10px]">
                      {(
                        [
                          { id: 'bullish', label: 'Bull' },
                          { id: 'neutral', label: 'Neutral' },
                          { id: 'bearish', label: 'Bear' },
                        ] as Array<{ id: JournalMarketBias; label: string }>
                      ).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            handleMetaChange({
                              marketBias: selectedMeta.marketBias === b.id ? '' : b.id,
                            })
                          }
                          className={`px-2 py-1 font-medium cursor-pointer transition-colors ${
                            selectedMeta.marketBias === b.id
                              ? b.id === 'bullish'
                                ? 'bg-[#0fa981] text-white'
                                : b.id === 'bearish'
                                  ? 'bg-[#e53945] text-white'
                                  : 'bg-[#2962ff] text-white'
                              : 'text-[#71717a] hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-0.5" aria-label="Execution rating">
                      {([1, 2, 3, 4, 5] as const).map((starVal) => {
                        const active = (selectedMeta.rating ?? 0) >= starVal;
                        return (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() =>
                              handleMetaChange({
                                rating: selectedMeta.rating === starVal ? null : starVal,
                              })
                            }
                            title={`Execution rating ${starVal}/5`}
                            className="p-0.5 cursor-pointer"
                          >
                            <Star
                              className={`w-3.5 h-3.5 transition-colors ${
                                active
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-[#d4d4d8] dark:text-[#3f3f46]'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <textarea
                    value={selectedMeta.dailyNotes}
                    onChange={(e) => handleMetaChange({ dailyNotes: e.target.value })}
                    rows={3}
                    placeholder="Market conditions, execution discipline, key takeaway for today..."
                    className="w-full px-2.5 py-2 text-[11px] bg-[#f8f8fa] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded focus:outline-none focus:border-[#2962ff] resize-y"
                  />
                </div>

                {/* Day Trades List */}
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="px-4 py-2 border-b border-[#e4e4e7]/70 dark:border-[#242427]/70 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                    Executions ({selectedDayTrades.length})
                  </div>

                  {selectedDayTrades.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[11px] text-[#71717a]">
                      No closed trades recorded on this date.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#e4e4e7] dark:divide-[#242427]">
                      {selectedDayTrades.map((t) => {
                        const isExpanded = expandedTradeId === t.id;
                        const tags = t.setupTags ?? [];
                        return (
                          <div key={`${t.id}-${t.closedAt}`} className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => setExpandedTradeId(isExpanded ? null : t.id)}
                              className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-[12px]">
                                  <span className="font-semibold text-[#111113] dark:text-white">
                                    {getDisplaySymbol(t.symbol)}
                                  </span>
                                  <span
                                    className={`text-[10px] font-mono font-bold uppercase ${
                                      t.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                                    }`}
                                  >
                                    {t.side}
                                  </span>
                                  {(t.leverage ?? 1) > 1 && (
                                    <span className="text-[10px] font-mono text-[#71717a]">
                                      {t.leverage}x
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-[#71717a] tabular-nums">
                                  {formatTimezoneShort(new Date(t.closedAt), timezone)} · {t.reason}
                                  {tags.length > 0 ? ` · ${tags.join(', ')}` : ''}
                                </div>
                              </div>

                              <div className="text-right shrink-0 font-mono tabular-nums">
                                <div
                                  className={`text-[12px] font-semibold ${
                                    t.netPnl >= 0 ? 'text-[#0fa981]' : 'text-[#e53945]'
                                  }`}
                                >
                                  {formatSignedCurrency(t.netPnl)}
                                </div>
                                <div className="text-[10px] text-[#71717a]">
                                  {typeof t.rMultiple === 'number'
                                    ? `${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R`
                                    : formatPct(t.returnPct, 2, true)}
                                </div>
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="mt-2.5 pt-2.5 border-t border-[#e4e4e7]/70 dark:border-[#242427]/70 space-y-2.5">
                                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono tabular-nums text-[#71717a]">
                                  <div>
                                    Entry{' '}
                                    <span className="text-[#111113] dark:text-[#e4e4e7]">
                                      {formatPaperPrice(t.entryPrice, t.symbol)}
                                    </span>
                                  </div>
                                  <div>
                                    Exit{' '}
                                    <span className="text-[#111113] dark:text-[#e4e4e7]">
                                      {formatPaperPrice(t.exitPrice, t.symbol)}
                                    </span>
                                  </div>
                                  <div>
                                    Size{' '}
                                    <span className="text-[#111113] dark:text-[#e4e4e7]">
                                      {formatCurrency(t.sizeUsd)}
                                    </span>
                                  </div>
                                  <div>
                                    Fee{' '}
                                    <span className="text-[#111113] dark:text-[#e4e4e7]">
                                      {formatCurrency(t.commission)}
                                    </span>
                                  </div>
                                </div>

                                {/* Setup Tags Editor */}
                                <div className="space-y-1">
                                  <div className="text-[10px] text-[#71717a] font-medium">
                                    Setup Tags
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {allAvailableTags.map((tg) => {
                                      const active = tags.includes(tg);
                                      return (
                                        <button
                                          key={tg}
                                          type="button"
                                          onClick={() => toggleTradeTag(t, tg)}
                                          className={`px-1.5 py-0.5 text-[10px] rounded-sm border transition-colors cursor-pointer ${
                                            active
                                              ? 'border-[#2962ff] bg-[#2962ff]/12 text-[#2962ff] dark:text-[#7da3ff] font-medium'
                                              : 'border-[#e4e4e7] dark:border-[#2a2a2e] text-[#71717a] hover:border-[#71717a]'
                                          }`}
                                        >
                                          {tg}
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <div className="flex items-center gap-1 pt-0.5">
                                    <input
                                      type="text"
                                      value={customTagInput}
                                      onChange={(e) => setCustomTagInput(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleAddCustomTag(t);
                                        }
                                      }}
                                      placeholder="Add custom tag..."
                                      className="flex-1 min-w-0 px-2 py-0.5 text-[10px] bg-[#f8f8fa] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded focus:outline-none focus:border-[#2962ff]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleAddCustomTag(t)}
                                      className="p-1 rounded border border-[#e4e4e7] dark:border-[#2a2a2e] hover:border-[#2962ff] cursor-pointer"
                                      aria-label="Add tag"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>

                                {/* Trade Note */}
                                <input
                                  type="text"
                                  value={t.note}
                                  onChange={(e) => onUpdateTradeNote(t.id, e.target.value)}
                                  placeholder="Post-trade note..."
                                  className="w-full px-2 py-1 text-[11px] bg-[#f8f8fa] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] rounded focus:outline-none focus:border-[#2962ff]"
                                />

                                {/* Actions */}
                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onReplayTrade(t);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded border border-[#0fa981]/40 bg-[#0fa981]/10 text-[#0fa981] hover:bg-[#0fa981]/18 cursor-pointer"
                                    >
                                      <Play className="w-2.5 h-2.5" />
                                      <span>Replay on Chart</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onSelectPair(t.symbol, t.exchange);
                                      }}
                                      className="px-2 py-1 text-[10px] font-medium rounded border border-[#e4e4e7] dark:border-[#2a2a2e] hover:border-[#2962ff] cursor-pointer"
                                    >
                                      Open Pair
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTrade(t.id)}
                                    title="Delete trade"
                                    className="p-1 text-[#71717a] hover:text-[#e53945] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          ) : (
            /* Analytics & Full Ledger Tab */
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <AttributionTable title="By Setup Tag" rows={attributions.byTag} />
                <AttributionTable title="By Exit Reason" rows={attributions.byReason} />
                <AttributionTable title="By Direction" rows={attributions.bySide} />
                <AttributionTable title="By Day of Week" rows={attributions.byWeekday} />
              </div>

              <div className="border border-[#e4e4e7] dark:border-[#262629] rounded-md bg-white dark:bg-[#141416] overflow-hidden">
                <div className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717a]">
                    Full Closed Trade Ledger
                  </h3>
                  <span className="text-[10px] font-mono text-[#71717a]">
                    {filteredTrades.length} rows
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                    <thead className="border-b border-[#e4e4e7] dark:border-[#262629] text-[#71717a] font-sans text-[10px] bg-[#f8f8fa] dark:bg-[#18181b]">
                      <tr>
                        <th className="py-2 px-3 font-medium">Date</th>
                        <th className="py-2 px-2 font-medium">Pair</th>
                        <th className="py-2 px-2 font-medium">Side</th>
                        <th className="py-2 px-2 font-medium text-right">Entry / Exit</th>
                        <th className="py-2 px-2 font-medium text-right">R</th>
                        <th className="py-2 px-2 font-medium text-right">Net P&amp;L</th>
                        <th className="py-2 px-2 font-medium">Reason</th>
                        <th className="py-2 px-2 font-medium">Tags</th>
                        <th className="py-2 px-2 font-medium">Note</th>
                        <th className="py-2 px-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
                      {filteredTrades.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-8 text-center font-sans text-[12px] text-[#71717a]">
                            No trades match the active filters.
                          </td>
                        </tr>
                      ) : (
                        filteredTrades.map((t) => (
                          <tr
                            key={`${t.id}-${t.closedAt}`}
                            className="h-10 hover:bg-[#f4f4f6]/60 dark:hover:bg-[#1a1a1e]/60"
                          >
                            <td className="py-1.5 px-3 text-[#71717a] whitespace-nowrap">
                              {getDateKeyInTz(t.closedAt, timezone)}
                            </td>
                            <td className="py-1.5 px-2 whitespace-nowrap font-semibold">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onSelectPair(t.symbol, t.exchange);
                                }}
                                className="hover:text-[#2962ff] cursor-pointer"
                              >
                                {getDisplaySymbol(t.symbol)}
                              </button>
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
                              <div className="text-[10px] text-[#71717a]">
                                {formatPaperPrice(t.exitPrice, t.symbol)}
                              </div>
                            </td>
                            <td
                              className={`py-1.5 px-2 text-right ${
                                typeof t.rMultiple === 'number'
                                  ? t.rMultiple >= 0
                                    ? 'text-[#0fa981]'
                                    : 'text-[#e53945]'
                                  : 'text-[#71717a]'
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
                              {formatSignedCurrency(t.netPnl)}
                            </td>
                            <td className="py-1.5 px-2 text-[#71717a] whitespace-nowrap">
                              {t.reason}
                            </td>
                            <td className="py-1.5 px-2 font-sans text-[10px] text-[#71717a] whitespace-nowrap">
                              {(t.setupTags ?? []).length > 0 ? (t.setupTags ?? []).join(' · ') : '—'}
                            </td>
                            <td className="py-1.5 px-2 font-sans min-w-[140px]">
                              <input
                                type="text"
                                value={t.note}
                                onChange={(e) => onUpdateTradeNote(t.id, e.target.value)}
                                placeholder="Add note..."
                                className="w-full px-1.5 py-0.5 text-[11px] bg-transparent border border-transparent hover:border-[#e4e4e7] dark:hover:border-[#2a2a2e] focus:border-[#2962ff] rounded focus:outline-none"
                              />
                            </td>
                            <td className="py-1.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onReplayTrade(t);
                                  }}
                                  title="Replay trade on chart"
                                  className="p-1 text-[#71717a] hover:text-[#0fa981] cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteTrade(t.id)}
                                  title="Delete trade"
                                  className="p-1 text-[#71717a] hover:text-[#e53945] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
