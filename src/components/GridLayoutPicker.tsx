import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Columns2,
  Grid2X2,
  Link2,
  Rows2,
  Square,
} from 'lucide-react';
import type { GridLayoutMode, GridSyncOptions } from '../types/trading';

interface GridLayoutPickerProps {
  mode: GridLayoutMode;
  sync: GridSyncOptions;
  onChangeMode: (next: GridLayoutMode) => void;
  onToggleSync: (key: keyof GridSyncOptions) => void;
}

const GRID_OPTIONS: Array<{
  id: GridLayoutMode;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: '1x1', label: 'Single', hint: '1×1', icon: Square },
  { id: '1x2', label: 'Side by Side', hint: '1×2', icon: Columns2 },
  { id: '2x1', label: 'Stacked', hint: '2×1', icon: Rows2 },
  { id: '2x2', label: 'Quad Grid', hint: '2×2', icon: Grid2X2 },
];

export const GridLayoutPicker: React.FC<GridLayoutPickerProps> = ({
  mode,
  sync,
  onChangeMode,
  onToggleSync,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = GRID_OPTIONS.find((g) => g.id === mode) ?? GRID_OPTIONS[0];
  const Icon = current.icon;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Multi-chart split grid"
        aria-label="Select multi-chart grid layout"
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
          mode !== '1x1'
            ? 'bg-[#0fa981]/15 text-[#0fa981]'
            : 'text-[#52525b] dark:text-[#d4d4d8] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
        }`}
      >
        <Icon className="w-3.5 h-3.5" />
        <span className="hidden lg:inline font-mono">{current.hint}</span>
        <ChevronDown className="w-3 h-3 text-[#71717a]" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-56 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1.5">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
            Chart Grid
          </div>
          <div className="grid grid-cols-2 gap-1 px-2 pb-2 border-b border-[#e4e4e7] dark:border-[#262629]">
            {GRID_OPTIONS.map((opt) => {
              const OptIcon = opt.icon;
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMode(opt.id)}
                  className={`px-2 py-1.5 rounded-lg flex items-center gap-1.5 text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0fa981]/18 text-[#0fa981] font-medium'
                      : 'text-[#52525b] dark:text-[#d4d4d8] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
                  }`}
                >
                  <OptIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono text-[11px]">{opt.hint}</span>
                </button>
              );
            })}
          </div>

          <div className="px-3 pt-2 pb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
            <Link2 className="w-3 h-3" />
            <span>Sync Across Panes</span>
          </div>
          {(
            [
              { key: 'crosshair', label: 'Crosshair Time' },
              { key: 'symbol', label: 'Symbol' },
              { key: 'interval', label: 'Timeframe' },
              { key: 'chartType', label: 'Chart Style' },
            ] as const
          ).map(({ key, label }) => {
            const on = sync[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => onToggleSync(key)}
                className="w-full px-3 py-1.5 flex items-center justify-between text-xs text-[#18181b] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a] cursor-pointer"
              >
                <span>{label}</span>
                <span
                  className={`text-[10px] font-medium ${
                    on ? 'text-[#0fa981]' : 'text-[#71717a]'
                  }`}
                >
                  {on ? 'On' : 'Off'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
