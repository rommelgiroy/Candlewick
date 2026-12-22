import type {
  JournalDayMeta,
  JournalMetaMap,
  LivePaperClosedTrade,
  LivePaperExitReason,
} from '../types/trading';

const JOURNAL_META_STORAGE_KEY = 'pinebench.journalMeta.v1';

export function loadJournalMetaMap(): JournalMetaMap {
  try {
    const raw = window.localStorage.getItem(JOURNAL_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: JournalMetaMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      const obj = v as Partial<JournalDayMeta>;
      const ratingRaw = Number(obj.rating);
      const rating =
        Number.isFinite(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5
          ? (Math.round(ratingRaw) as 1 | 2 | 3 | 4 | 5)
          : null;
      const bias =
        obj.marketBias === 'bullish' || obj.marketBias === 'bearish' || obj.marketBias === 'neutral'
          ? obj.marketBias
          : '';
      out[k] = {
        date: k,
        rating,
        marketBias: bias,
        dailyNotes: typeof obj.dailyNotes === 'string' ? obj.dailyNotes : '',
        updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveJournalMetaMap(map: JournalMetaMap): void {
  try {
    window.localStorage.setItem(JOURNAL_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function getDateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = dateKeyFormatters.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    }
    dateKeyFormatters.set(timeZone, f);
  }
  return f;
}

/**
 * Returns YYYY-MM-DD formatted in the user's selected chart timezone.
 */
export function getDateKeyInTz(timestampMs: number, timezone = 'UTC'): string {
  const safeTs = Number.isFinite(timestampMs) ? timestampMs : Date.now();
  const d = new Date(safeTs);
  try {
    const parts = getDateKeyFormatter(timezone).formatToParts(d);
    const year = parts.find((p) => p.type === 'year')?.value ?? String(d.getUTCFullYear());
    const month = parts.find((p) => p.type === 'month')?.value ?? String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = parts.find((p) => p.type === 'day')?.value ?? String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function getMonthKey(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
}

export interface JournalDayBucket {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  trades: LivePaperClosedTrade[];
  tradeCount: number;
  wins: number;
  losses: number;
  netPnl: number;
  avgR: number | null;
  volumeUsd: number;
}

export interface JournalWeekRow {
  weekIndex: number;
  days: JournalDayBucket[];
  netPnl: number;
  tradeCount: number;
  activeDays: number;
}

export function buildJournalMonthWeeks(
  year: number,
  monthIndex0: number,
  tradesByDate: Map<string, LivePaperClosedTrade[]>,
  todayKey: string
): JournalWeekRow[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex0, 1));
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const cursor = new Date(Date.UTC(year, monthIndex0, 1 - startOffset));
  const lastOfMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0));
  const totalDaysInMonth = lastOfMonth.getUTCDate();
  const totalCells = Math.ceil((startOffset + totalDaysInMonth) / 7) * 7;

  const weeks: JournalWeekRow[] = [];
  for (let i = 0; i < totalCells; i += 7) {
    const days: JournalDayBucket[] = [];
    let weekPnl = 0;
    let weekTrades = 0;
    let activeDays = 0;

    for (let d = 0; d < 7; d++) {
      const y = cursor.getUTCFullYear();
      const m = cursor.getUTCMonth();
      const dom = cursor.getUTCDate();
      const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(dom).padStart(2, '0')}`;
      const dayTrades = tradesByDate.get(dateKey) ?? [];
      let netPnl = 0;
      let wins = 0;
      let losses = 0;
      let rSum = 0;
      let rCount = 0;
      let volumeUsd = 0;

      for (const tr of dayTrades) {
        netPnl += tr.netPnl;
        volumeUsd += tr.sizeUsd;
        if (tr.netPnl > 0) wins += 1;
        else if (tr.netPnl < 0) losses += 1;
        if (typeof tr.rMultiple === 'number' && Number.isFinite(tr.rMultiple)) {
          rSum += tr.rMultiple;
          rCount += 1;
        }
      }

      if (m === monthIndex0 && dayTrades.length > 0) {
        weekPnl += netPnl;
        weekTrades += dayTrades.length;
        activeDays += 1;
      }

      days.push({
        dateKey,
        dayOfMonth: dom,
        inCurrentMonth: m === monthIndex0,
        isToday: dateKey === todayKey,
        trades: dayTrades,
        tradeCount: dayTrades.length,
        wins,
        losses,
        netPnl,
        avgR: rCount > 0 ? rSum / rCount : null,
        volumeUsd,
      });

      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    weeks.push({
      weekIndex: i / 7,
      days,
      netPnl: weekPnl,
      tradeCount: weekTrades,
      activeDays,
    });
  }

  return weeks;
}

export interface JournalSummaryStats {
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  avgR: number | null;
  expectancyUsd: number;
  greenDays: number;
  redDays: number;
  flatDays: number;
  maxDailyGain: number;
  maxDailyLoss: number;
  bestStreak: number;
  worstStreak: number;
}

export function calcJournalSummary(
  trades: LivePaperClosedTrade[],
  timezone = 'UTC'
): JournalSummaryStats {
  let wins = 0;
  let losses = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let netPnl = 0;
  let rSum = 0;
  let rCount = 0;
  let curW = 0;
  let curL = 0;
  let bestStreak = 0;
  let worstStreak = 0;

  const dayTotals = new Map<string, number>();
  const chronological = [...trades].sort((a, b) => a.closedAt - b.closedAt);

  for (const t of chronological) {
    netPnl += t.netPnl;
    if (t.netPnl > 0) {
      wins += 1;
      grossProfit += t.netPnl;
      curW += 1;
      curL = 0;
      if (curW > bestStreak) bestStreak = curW;
    } else if (t.netPnl < 0) {
      losses += 1;
      grossLoss += Math.abs(t.netPnl);
      curL += 1;
      curW = 0;
      if (curL > worstStreak) worstStreak = curL;
    }
    if (typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple)) {
      rSum += t.rMultiple;
      rCount += 1;
    }
    const key = getDateKeyInTz(t.closedAt, timezone);
    dayTotals.set(key, (dayTotals.get(key) ?? 0) + t.netPnl);
  }

  let greenDays = 0;
  let redDays = 0;
  let flatDays = 0;
  let maxDailyGain = 0;
  let maxDailyLoss = 0;
  for (const pnl of dayTotals.values()) {
    if (pnl > 0.0001) greenDays += 1;
    else if (pnl < -0.0001) redDays += 1;
    else flatDays += 1;
    if (pnl > maxDailyGain) maxDailyGain = pnl;
    if (pnl < maxDailyLoss) maxDailyLoss = pnl;
  }

  const totalTrades = trades.length;
  return {
    totalTrades,
    wins,
    losses,
    winRate: totalTrades > 0 ? (wins / totalTrades) * 100 : 0,
    netPnl,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    avgR: rCount > 0 ? rSum / rCount : null,
    expectancyUsd: totalTrades > 0 ? netPnl / totalTrades : 0,
    greenDays,
    redDays,
    flatDays,
    maxDailyGain,
    maxDailyLoss,
    bestStreak,
    worstStreak,
  };
}

export interface AttributionRow {
  key: string;
  label: string;
  trades: number;
  wins: number;
  winRate: number;
  netPnl: number;
  avgR: number | null;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function buildJournalAttributions(
  trades: LivePaperClosedTrade[],
  timezone = 'UTC'
): {
  byTag: AttributionRow[];
  byReason: AttributionRow[];
  bySide: AttributionRow[];
  byWeekday: AttributionRow[];
} {
  type Accum = { label: string; trades: number; wins: number; netPnl: number; rSum: number; rCount: number };
  const addTo = (map: Map<string, Accum>, key: string, label: string, t: LivePaperClosedTrade) => {
    const cur = map.get(key) ?? { label, trades: 0, wins: 0, netPnl: 0, rSum: 0, rCount: 0 };
    cur.trades += 1;
    if (t.netPnl > 0) cur.wins += 1;
    cur.netPnl += t.netPnl;
    if (typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple)) {
      cur.rSum += t.rMultiple;
      cur.rCount += 1;
    }
    map.set(key, cur);
  };

  const toRows = (map: Map<string, Accum>, sortByPnl = true): AttributionRow[] => {
    const rows = Array.from(map.entries()).map(([key, v]) => ({
      key,
      label: v.label,
      trades: v.trades,
      wins: v.wins,
      winRate: v.trades > 0 ? (v.wins / v.trades) * 100 : 0,
      netPnl: v.netPnl,
      avgR: v.rCount > 0 ? v.rSum / v.rCount : null,
    }));
    return sortByPnl ? rows.sort((a, b) => b.netPnl - a.netPnl) : rows;
  };

  const tagMap = new Map<string, Accum>();
  const reasonMap = new Map<LivePaperExitReason, Accum>();
  const sideMap = new Map<string, Accum>();
  const weekdayMap = new Map<string, Accum>();
  WEEKDAY_LABELS.forEach((lbl, idx) => {
    weekdayMap.set(String(idx), { label: lbl, trades: 0, wins: 0, netPnl: 0, rSum: 0, rCount: 0 });
  });

  for (const t of trades) {
    const tags = t.setupTags && t.setupTags.length > 0 ? t.setupTags : ['Untagged'];
    for (const raw of tags) {
      const clean = raw.trim() || 'Untagged';
      addTo(tagMap, clean, clean, t);
    }
    addTo(reasonMap, t.reason, t.reason, t);
    addTo(sideMap, t.side, t.side === 'long' ? 'Long' : 'Short', t);

    const key = getDateKeyInTz(t.closedAt, timezone);
    const [yy, mm, dd] = key.split('-').map(Number);
    if (yy && mm && dd) {
      const d = new Date(Date.UTC(yy, mm - 1, dd));
      const monIdx = (d.getUTCDay() + 6) % 7;
      addTo(weekdayMap, String(monIdx), WEEKDAY_LABELS[monIdx], t);
    }
  }

  return {
    byTag: toRows(tagMap, true),
    byReason: toRows(reasonMap as Map<string, Accum>, true),
    bySide: toRows(sideMap, false),
    byWeekday: toRows(weekdayMap, false),
  };
}
