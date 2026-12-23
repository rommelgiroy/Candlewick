import React, { useMemo, useState } from 'react';
import { Copy, Download, FilePlus2, Search, Trash2 } from 'lucide-react';
import type { SavedStrategy } from '../types/trading';
import { downloadTextFile, formatPct } from '../utils/storage';

interface StrategiesViewProps {
  strategies: SavedStrategy[];
  activeStrategyId: string;
  onOpenStrategy: (id: string) => void;
  onCreateNew: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

const CATEGORIES = ['All', 'Momentum', 'Mean Reversion', 'Volatility', 'Trend', 'Custom'] as const;

export const StrategiesView: React.FC<StrategiesViewProps> = ({
  strategies,
  activeStrategyId,
  onOpenStrategy,
  onCreateNew,
  onDuplicate,
  onDelete,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return strategies.filter((s) => {
      if (category !== 'All' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
      );
    });
  }, [strategies, query, category]);

  return (
    <div className="max-w-7xl mx-auto w-full px-6 py-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Strategy Library
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Built-in templates and your saved Pine Script v5 strategies stored locally in this browser.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-md cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>New Strategy</span>
        </button>
      </div>

      {/* Filter & Search Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#111927] p-1 rounded-lg overflow-x-auto">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                category === c
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search strategies or code..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {/* Strategy Grid */}
      {filtered.length === 0 ? (
        <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-12 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">No matching strategies found.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('All');
            }}
            className="mt-3 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => {
            const isActive = s.id === activeStrategyId;
            return (
              <div
                key={s.id}
                className={`flex flex-col justify-between p-4 rounded-lg border transition-colors bg-white dark:bg-[#0f1623] ${
                  isActive
                    ? 'border-sky-500/70'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                    <span>
                      {s.category} · {s.builtIn ? 'Built-in' : 'Custom'}
                    </span>
                    {isActive && <span className="text-sky-600 dark:text-sky-400 font-medium">Active</span>}
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {s.name}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {s.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-3">
                  {s.lastSummary && (
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                      <div>
                        <div className="font-sans text-slate-500">Return ({s.lastSummary.symbol})</div>
                        <div
                          className={
                            s.lastSummary.netProfitPct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-rose-600 dark:text-rose-400 font-semibold'
                          }
                        >
                          {formatPct(s.lastSummary.netProfitPct, 1, true)}
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Sharpe</div>
                        <div className="text-slate-800 dark:text-slate-200 font-semibold">
                          {s.lastSummary.sharpeRatio.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Win Rate</div>
                        <div className="text-slate-800 dark:text-slate-200 font-semibold">
                          {formatPct(s.lastSummary.winRatePct, 0)}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenStrategy(s.id)}
                      className="px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 rounded-md transition-colors cursor-pointer"
                    >
                      Open in Studio
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Duplicate strategy"
                        onClick={() => onDuplicate(s.id)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Export .pine file"
                        onClick={() =>
                          downloadTextFile(
                            `${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pine`,
                            s.code
                          )
                        }
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {strategies.length > 1 && (
                        <button
                          type="button"
                          title="Delete strategy"
                          onClick={() => onDelete(s.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
