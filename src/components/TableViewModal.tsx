import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Table2, X } from 'lucide-react';
import type { OHLCVBar, PlotSeries, Timeframe } from '../types/trading';
import { formatAssetPrice, getDisplaySymbol } from '../utils/marketSpecs';
import { formatBarDateInTz } from '../utils/timezone';

interface TableViewModalProps {
  symbol: string;
  timeframe: Timeframe;
  timezone: string;
  bars: OHLCVBar[];
  plots: PlotSeries[];
  onClose: () => void;
}

export const TableViewModal: React.FC<TableViewModalProps> = ({
  symbol,
  timeframe,
  timezone,
  bars,
  plots,
  onClose,
}) => {
  const [newestFirst, setNewestFirst] = useState(true);
  const [rowLimit, setRowLimit] = useState<number>(200);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const visiblePlots = useMemo(
    () => plots.filter((p) => p.values && p.values.length > 0).slice(0, 8),
    [plots]
  );

  const rows = useMemo(() => {
    const total = bars.length;
    const startIdx = Math.max(0, total - rowLimit);
    const slice: Array<{ bar: OHLCVBar; idx: number }> = [];
    for (let i = startIdx; i < total; i++) {
      slice.push({ bar: bars[i], idx: i });
    }
    if (newestFirst) slice.reverse();
    return slice;
  }, [bars, newestFirst, rowLimit]);

  const handleExportCsv = () => {
    const headers = [
      'Time',
      'Open',
      'High',
      'Low',
      'Close',
      'Volume',
      ...visiblePlots.map((p) => p.title),
    ];
    const lines = [headers.join(',')];
    for (const { bar, idx } of rows) {
      const timeStr = formatBarDateInTz(bar.time, timeframe, timezone).replace(/,/g, '');
      const vals = [
        timeStr,
        bar.open,
        bar.high,
        bar.low,
        bar.close,
        bar.volume,
        ...visiblePlots.map((p) => {
          const v = p.values[idx];
          return v !== null && v !== undefined && Number.isFinite(v) ? v : '';
        }),
      ];
      lines.push(vals.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getDisplaySymbol(symbol)}_${timeframe}_table.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[82vh] flex flex-col rounded-xl border border-[#e4e4e7] dark:border-[#2a2a2e] bg-white dark:bg-[#161618] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-[#2962ff]" />
            <h2 className="text-sm font-semibold text-[#111113] dark:text-white">
              Table View · {getDisplaySymbol(symbol)} ({timeframe})
            </h2>
            <span className="text-[11px] font-mono text-[#71717a]">
              {bars.length} bars
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={rowLimit}
              onChange={(e) => setRowLimit(Number(e.target.value))}
              aria-label="Rows to display"
              className="px-2 py-1 text-xs rounded-md bg-[#f4f4f6] dark:bg-[#222226] border border-[#e4e4e7] dark:border-[#2c2c30] text-[#111113] dark:text-[#e4e4e7]"
            >
              <option value={100}>Last 100 bars</option>
              <option value={200}>Last 200 bars</option>
              <option value={500}>Last 500 bars</option>
              <option value={bars.length}>All ({bars.length})</option>
            </select>
            <button
              type="button"
              onClick={() => setNewestFirst((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-[#f4f4f6] dark:bg-[#222226] hover:bg-[#e4e4e7] dark:hover:bg-[#2c2c30] text-[#111113] dark:text-[#e4e4e7] cursor-pointer"
            >
              {newestFirst ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
              <span>{newestFirst ? 'Newest first' : 'Oldest first'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[#2962ff]/12 text-[#2962ff] dark:text-[#5b8cff] hover:bg-[#2962ff]/20 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close table view"
              className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead className="sticky top-0 z-10 bg-[#f8f8f9] dark:bg-[#1c1c20] border-b border-[#e4e4e7] dark:border-[#2a2a2e] text-[11px] font-sans font-semibold text-[#71717a]">
              <tr>
                <th className="px-3 py-2 whitespace-nowrap">Time</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Open</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">High</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Low</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Close</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Change %</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Volume</th>
                {visiblePlots.map((p) => (
                  <th key={p.id} className="px-3 py-2 text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="w-2 h-2 rounded-full inline-block"
                        style={{ backgroundColor: p.color }}
                      />
                      <span>{p.title}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f0f3] dark:divide-[#222226]">
              {rows.map(({ bar, idx }) => {
                const chgPct = bar.open > 0 ? ((bar.close - bar.open) / bar.open) * 100 : 0;
                const up = bar.close >= bar.open;
                return (
                  <tr
                    key={`${bar.time}-${idx}`}
                    className="hover:bg-[#f4f4f6]/70 dark:hover:bg-[#202024]"
                  >
                    <td className="px-3 py-1.5 text-[#52525b] dark:text-[#a1a1aa] whitespace-nowrap">
                      {formatBarDateInTz(bar.time, timeframe, timezone)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[#111113] dark:text-[#e4e4e7]">
                      {formatAssetPrice(bar.open, symbol)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[#111113] dark:text-[#e4e4e7]">
                      {formatAssetPrice(bar.high, symbol)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[#111113] dark:text-[#e4e4e7]">
                      {formatAssetPrice(bar.low, symbol)}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-semibold ${
                        up ? 'text-[#0fa981]' : 'text-[#e53945]'
                      }`}
                    >
                      {formatAssetPrice(bar.close, symbol)}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right ${
                        up ? 'text-[#0fa981]' : 'text-[#e53945]'
                      }`}
                    >
                      {chgPct >= 0 ? '+' : ''}
                      {chgPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-1.5 text-right text-[#71717a]">
                      {bar.volume >= 1_000_000
                        ? `${(bar.volume / 1_000_000).toFixed(2)}M`
                        : bar.volume >= 1_000
                          ? `${(bar.volume / 1_000).toFixed(1)}K`
                          : bar.volume.toFixed(2)}
                    </td>
                    {visiblePlots.map((p) => {
                      const v = p.values[idx];
                      return (
                        <td
                          key={p.id}
                          className="px-3 py-1.5 text-right text-[#52525b] dark:text-[#d4d4d8]"
                        >
                          {v !== null && v !== undefined && Number.isFinite(v)
                            ? formatAssetPrice(v, symbol)
                            : '—'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
