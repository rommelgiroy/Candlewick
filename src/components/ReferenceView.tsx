import React, { useMemo, useState } from 'react';
import { Copy, Check, Search } from 'lucide-react';
import { PINE_REFERENCE_ITEMS, type PineReferenceItem } from '../data/strategies';

interface ReferenceViewProps {
  onInsertSnippet: (snippet: string) => void;
}

const CATS: Array<'All' | PineReferenceItem['category']> = [
  'All',
  'Pine v6 Features',
  'Arrays & Loops',
  'Strategy',
  'Technical Analysis',
  'Visuals',
  'Inputs',
];

export const ReferenceView: React.FC<ReferenceViewProps> = ({ onInsertSnippet }) => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'All' | PineReferenceItem['category']>('All');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PINE_REFERENCE_ITEMS.filter((item) => {
      if (cat !== 'All' && item.category !== cat) return false;
      if (!q) return true;
      return (
        item.signature.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.snippet.toLowerCase().includes(q)
      );
    });
  }, [query, cat]);

  const handleCopy = (idx: number, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  return (
    <div className="max-w-5xl mx-auto w-full px-6 py-6 flex flex-col gap-6">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Pine Script v6 Reference
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Supported v6 language features, enums, switch expressions, negative-index arrays, technical indicators, and strategy execution calls.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#111927] p-1 rounded-lg overflow-x-auto">
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                cat === c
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
            placeholder="Filter functions..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      <div className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#0f1623]">
        {filtered.map((item, idx) => (
          <div key={item.signature} className="p-4 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  {item.category}
                </div>
                <code className="text-xs sm:text-sm font-mono font-semibold text-sky-700 dark:text-sky-300 break-all">
                  {item.signature}
                </code>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(idx, item.snippet)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copiedIdx === idx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onInsertSnippet(item.snippet)}
                  className="px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 rounded cursor-pointer"
                >
                  Insert
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {item.description}
            </p>

            <pre className="mt-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#0b111c] border border-slate-200/80 dark:border-slate-800/80 rounded-md text-slate-800 dark:text-slate-200 overflow-x-auto">
              {item.snippet}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
};
