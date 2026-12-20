import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CandlestickChart,
  ChevronDown,
  LineChart,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import type { ChartType, RenkoBrickMode } from '../types/trading';
import { CHART_TYPE_OPTIONS } from '../utils/chartTransforms';

interface ChartTypePickerProps {
  value: ChartType;
  renkoBrickMode: RenkoBrickMode;
  renkoBrickSize: number;
  effectiveBrickSize?: number;
  onChangeType: (next: ChartType) => void;
  onChangeRenko: (mode: RenkoBrickMode, size: number) => void;
}

export const ChartTypePicker: React.FC<ChartTypePickerProps> = ({
  value,
  renkoBrickMode,
  renkoBrickSize,
  effectiveBrickSize,
  onChangeType,
  onChangeRenko,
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

  const current = CHART_TYPE_OPTIONS.find((o) => o.id === value) ?? CHART_TYPE_OPTIONS[0];
  const TriggerIcon =
    value === 'line' || value === 'area'
      ? LineChart
      : value === 'bars'
        ? Activity
        : value === 'renko'
          ? SlidersHorizontal
          : value === 'heikin_ashi'
            ? TrendingUp
            : CandlestickChart;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`Chart style: ${current.label}`}
        aria-label="Select chart style"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#52525b] dark:text-[#d4d4d8] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] transition-colors cursor-pointer whitespace-nowrap"
      >
        <TriggerIcon className="w-3.5 h-3.5" />
        <span className="hidden md:inline">{current.shortLabel}</span>
        <ChevronDown className="w-3 h-3 text-[#71717a]" />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-50 w-60 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1.5">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
            Chart Style
          </div>
          {CHART_TYPE_OPTIONS.map((opt) => {
            const active = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onChangeType(opt.id);
                  if (opt.id !== 'renko') setOpen(false);
                }}
                className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0fa981]/15 text-[#0fa981]'
                    : 'text-[#18181b] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium">{opt.label}</div>
                  <div className={`text-[10px] truncate ${active ? 'text-[#0fa981]/80' : 'text-[#71717a]'}`}>
                    {opt.description}
                  </div>
                </div>
                {active && <span className="text-[10px] font-semibold shrink-0">Active</span>}
              </button>
            );
          })}

          {value === 'renko' && (
            <div className="mt-1.5 mx-2 p-2 rounded-lg bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] space-y-2">
              <div className="text-[10px] font-semibold text-[#52525b] dark:text-[#b4b4ba]">
                Renko Brick Size
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onChangeRenko('atr', renkoBrickSize)}
                  className={`py-1 text-[11px] font-medium rounded cursor-pointer ${
                    renkoBrickMode === 'atr'
                      ? 'bg-[#0fa981] text-white'
                      : 'bg-white dark:bg-[#1a1a1d] text-[#71717a] border border-[#e4e4e7] dark:border-[#262629]'
                  }`}
                >
                  Auto ATR
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeRenko(
                      'fixed',
                      renkoBrickSize > 0 ? renkoBrickSize : effectiveBrickSize ?? 100
                    )
                  }
                  className={`py-1 text-[11px] font-medium rounded cursor-pointer ${
                    renkoBrickMode === 'fixed'
                      ? 'bg-[#0fa981] text-white'
                      : 'bg-white dark:bg-[#1a1a1d] text-[#71717a] border border-[#e4e4e7] dark:border-[#262629]'
                  }`}
                >
                  Fixed
                </button>
              </div>
              {renkoBrickMode === 'fixed' ? (
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={renkoBrickSize || ''}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onChangeRenko('fixed', Number.isFinite(val) && val > 0 ? val : 0);
                  }}
                  placeholder={effectiveBrickSize ? String(effectiveBrickSize) : 'Brick size'}
                  className="w-full px-2 py-1 text-xs font-mono tabular-nums rounded bg-white dark:bg-[#1a1a1d] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-white focus:outline-none focus:border-[#0fa981]"
                />
              ) : (
                <div className="text-[10px] font-mono tabular-nums text-[#71717a]">
                  Current ATR(14): {effectiveBrickSize !== undefined ? effectiveBrickSize : '—'}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
