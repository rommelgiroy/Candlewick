import { BUILT_IN_STRATEGIES } from '../data/strategies';
import type { SavedStrategy, TradeRecord } from '../types/trading';

const STRATEGIES_KEY = 'pinebench.strategies.v2';
const DELETED_BUILTINS_KEY = 'pinebench.deletedBuiltIns.v1';
const THEME_KEY = 'pinebench.theme.v1';
const ACTIVE_STRATEGY_KEY = 'pinebench.activeStrategyId.v2';

export function loadDeletedBuiltInIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_BUILTINS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function markBuiltInStrategyDeleted(id: string): void {
  try {
    const deleted = loadDeletedBuiltInIds();
    deleted.add(id);
    localStorage.setItem(DELETED_BUILTINS_KEY, JSON.stringify(Array.from(deleted)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearDeletedBuiltInStrategies(): void {
  try {
    localStorage.removeItem(DELETED_BUILTINS_KEY);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function isIndicatorScriptCode(code: string): boolean {
  return /(?:^|\n)\s*indicator\s*\(/.test(code) && !/(?:^|\n)\s*strategy\s*\(/.test(code);
}

export function loadSavedStrategies(): SavedStrategy[] {
  const deletedBuiltIns = loadDeletedBuiltInIds();
  const availableBuiltIns = BUILT_IN_STRATEGIES.filter((b) => !deletedBuiltIns.has(b.id));

  try {
    const raw = localStorage.getItem(STRATEGIES_KEY);
    if (!raw) return availableBuiltIns.length > 0 ? availableBuiltIns : BUILT_IN_STRATEGIES;
    const parsed = JSON.parse(raw) as SavedStrategy[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return availableBuiltIns.length > 0 ? availableBuiltIns : BUILT_IN_STRATEGIES;
    }

    // Merge any new built-in IDs if missing and not explicitly deleted by user
    const byId = new Map<string, SavedStrategy>();
    for (const s of parsed) {
      if (!s || typeof s.id !== 'string' || typeof s.code !== 'string') continue;
      if (s.id === 'builtin-smc-strategy-v6') continue;
      if (s.builtIn && /smart\s*money/i.test(s.name ?? '')) continue;
      if (!s.builtIn && s.category !== 'Indicator' && isIndicatorScriptCode(s.code)) {
        byId.set(s.id, { ...s, category: 'Indicator' });
      } else {
        byId.set(s.id, s);
      }
    }
    for (const b of availableBuiltIns) {
      if (!byId.has(b.id)) {
        byId.set(b.id, b);
      }
    }
    const result = Array.from(byId.values());
    return result.length > 0 ? result : BUILT_IN_STRATEGIES;
  } catch {
    return availableBuiltIns.length > 0 ? availableBuiltIns : BUILT_IN_STRATEGIES;
  }
}

export function saveStrategies(strategies: SavedStrategy[]): void {
  try {
    localStorage.setItem(STRATEGIES_KEY, JSON.stringify(strategies));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadActiveStrategyId(): string {
  try {
    return localStorage.getItem(ACTIVE_STRATEGY_KEY) || BUILT_IN_STRATEGIES[0].id;
  } catch {
    return BUILT_IN_STRATEGIES[0].id;
  }
}

export function saveActiveStrategyId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_STRATEGY_KEY, id);
  } catch {
    // Ignore
  }
}

export function loadTheme(): 'dark' | 'light' {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark') return v;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportTradesCsv(symbol: string, strategyName: string, trades: TradeRecord[]): void {
  const header = [
    'Trade #',
    'Direction',
    'Entry ID',
    'Exit ID',
    'Entry Date',
    'Entry Price',
    'Exit Date',
    'Exit Price',
    'Quantity',
    'Commission',
    'Net PnL ($)',
    'Return (%)',
    'Cum PnL ($)',
    'Bars Held',
    'MFE (%)',
    'MAE (%)',
    'Entry Comment',
    'Exit Comment',
    'Status',
  ].join(',');

  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;

  const rows = trades.map((t) =>
    [
      t.id,
      t.direction,
      escapeCsv(t.entryId),
      escapeCsv(t.exitId),
      t.entryDate,
      t.entryPrice.toFixed(4),
      t.exitDate,
      t.exitPrice.toFixed(4),
      t.qty.toFixed(4),
      t.commission.toFixed(2),
      t.netPnl.toFixed(2),
      t.returnPct.toFixed(2),
      t.cumPnl.toFixed(2),
      t.barsHeld,
      t.mfePct.toFixed(2),
      t.maePct.toFixed(2),
      escapeCsv(t.entryComment),
      escapeCsv(t.exitComment),
      t.isOpen ? 'Open' : 'Closed',
    ].join(',')
  );

  const safeName = strategyName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  downloadTextFile(
    `${safeName}_${symbol.toLowerCase()}_trades.csv`,
    [header, ...rows].join('\n'),
    'text/csv;charset=utf-8'
  );
}

export function formatCurrency(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (compact && abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (compact && abs >= 10_000) {
    return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSignedCurrency(value: number, compact = false): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${formatCurrency(value, compact)}`;
}

export function formatPct(value: number, digits = 2, signed = false): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = signed && value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(digits)}%`;
}
