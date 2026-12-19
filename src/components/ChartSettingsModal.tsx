import React, { useEffect, useState } from 'react';
import { Moon, RotateCcw, Sun, X } from 'lucide-react';
import type { ChartSettings } from '../types/trading';

const CHART_SETTINGS_KEY = 'pinebench.chart_settings.v1';

export const DEFAULT_CHART_SETTINGS: ChartSettings = {
  bullColor: '#089981',
  bearColor: '#f23645',
  showVolume: true,
  showGrid: true,
  showCrosshair: true,
  showTradeMarkers: true,
  showCountdown: true,
  showOhlcLegend: true,
};

const BULL_SWATCHES = ['#089981', '#26a69a', '#2962ff', '#22c55e', '#00bcd4'];
const BEAR_SWATCHES = ['#f23645', '#ef5350', '#ff9800', '#e91e63', '#ab47bc'];

export function loadChartSettings(): ChartSettings {
  try {
    const raw = window.localStorage.getItem(CHART_SETTINGS_KEY);
    if (!raw) return DEFAULT_CHART_SETTINGS;
    const p = JSON.parse(raw) as Partial<ChartSettings>;
    return {
      bullColor: typeof p.bullColor === 'string' && p.bullColor ? p.bullColor : DEFAULT_CHART_SETTINGS.bullColor,
      bearColor: typeof p.bearColor === 'string' && p.bearColor ? p.bearColor : DEFAULT_CHART_SETTINGS.bearColor,
      showVolume: p.showVolume !== false,
      showGrid: p.showGrid !== false,
      showCrosshair: p.showCrosshair !== false,
      showTradeMarkers: p.showTradeMarkers !== false,
      showCountdown: p.showCountdown !== false,
      showOhlcLegend: p.showOhlcLegend !== false,
    };
  } catch {
    return DEFAULT_CHART_SETTINGS;
  }
}

export function saveChartSettings(settings: ChartSettings): void {
  try {
    window.localStorage.setItem(CHART_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

interface ChartSettingsModalProps {
  settings: ChartSettings;
  theme: 'dark' | 'light';
  paperFeePct?: number;
  onChange: (patch: Partial<ChartSettings>) => void;
  onReset: () => void;
  onChangeTheme: (theme: 'dark' | 'light') => void;
  onChangePaperFeePct?: (feePct: number) => void;
  onClose: () => void;
}

export const ChartSettingsModal: React.FC<ChartSettingsModalProps> = ({
  settings,
  theme,
  paperFeePct,
  onChange,
  onReset,
  onChangeTheme,
  onChangePaperFeePct,
  onClose,
}) => {
  const [tab, setTab] = useState<'chart' | 'trading'>('chart');

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const toggleRows: Array<{ key: keyof ChartSettings; label: string; desc: string }> = [
    { key: 'showVolume', label: 'Volume Histogram', desc: 'Display volume bars along the bottom of the chart' },
    { key: 'showGrid', label: 'Grid Lines', desc: 'Show horizontal and vertical price/time grid lines' },
    { key: 'showCrosshair', label: 'Crosshair Lines', desc: 'Show dashed crosshair lines on hover' },
    { key: 'showTradeMarkers', label: 'Strategy Trade Markers', desc: 'Show entry triangles and exit dots on candles' },
    { key: 'showCountdown', label: 'Bar Close Countdown', desc: 'Show live candle countdown timer on price axis' },
    { key: 'showOhlcLegend', label: 'OHLC Legend', desc: 'Display Open, High, Low, Close values at top left' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e0e3eb] dark:border-[#2a2e39]">
          <h2 className="text-sm font-semibold text-[#131722] dark:text-white">Chart & Studio Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1 rounded text-[#787b86] hover:text-[#131722] dark:hover:text-white hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 pt-2.5 border-b border-[#e0e3eb] dark:border-[#2a2e39]">
          <button
            type="button"
            onClick={() => setTab('chart')}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'chart'
                ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                : 'border-transparent text-[#787b86] hover:text-[#131722] dark:hover:text-white'
            }`}
          >
            Chart & Appearance
          </button>
          <button
            type="button"
            onClick={() => setTab('trading')}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'trading'
                ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                : 'border-transparent text-[#787b86] hover:text-[#131722] dark:hover:text-white'
            }`}
          >
            Paper Trading
          </button>
        </div>

        {/* Body */}
        <div className="px-4 py-3.5 max-h-[65vh] overflow-y-auto space-y-4">
          {tab === 'chart' ? (
            <>
              {/* Theme Switch */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#131722] dark:text-[#d1d4dc]">Theme</div>
                  <div className="text-[10px] text-[#787b86]">Switch between dark and light interface</div>
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#f0f3fa] dark:bg-[#131722] border border-[#e0e3eb] dark:border-[#363a45]">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                      theme === 'dark' ? 'bg-[#2962ff] text-white' : 'text-[#787b86] hover:text-[#131722] dark:hover:text-white'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                      theme === 'light' ? 'bg-[#2962ff] text-white' : 'text-[#787b86] hover:text-[#131722] dark:hover:text-white'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    Light
                  </button>
                </div>
              </div>

              {/* Candle Colors */}
              <div className="pt-3 border-t border-[#e0e3eb] dark:border-[#2a2e39] space-y-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
                  Candle Colors
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#131722] dark:text-[#d1d4dc]">Bullish (Up)</span>
                  <div className="flex items-center gap-1.5">
                    {BULL_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => onChange({ bullColor: col })}
                        title={col}
                        className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                          settings.bullColor.toLowerCase() === col.toLowerCase()
                            ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#1e222d] scale-110'
                            : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                    <input
                      type="color"
                      value={settings.bullColor}
                      onChange={(e) => onChange({ bullColor: e.target.value })}
                      aria-label="Custom bullish candle color"
                      className="w-5 h-5 p-0 border-0 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#131722] dark:text-[#d1d4dc]">Bearish (Down)</span>
                  <div className="flex items-center gap-1.5">
                    {BEAR_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => onChange({ bearColor: col })}
                        title={col}
                        className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                          settings.bearColor.toLowerCase() === col.toLowerCase()
                            ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#1e222d] scale-110'
                            : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                    <input
                      type="color"
                      value={settings.bearColor}
                      onChange={(e) => onChange({ bearColor: e.target.value })}
                      aria-label="Custom bearish candle color"
                      className="w-5 h-5 p-0 border-0 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Display Toggles */}
              <div className="pt-3 border-t border-[#e0e3eb] dark:border-[#2a2e39] space-y-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
                  Display
                </div>
                {toggleRows.map((row) => {
                  const active = Boolean(settings[row.key]);
                  return (
                    <label
                      key={row.key}
                      className="flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-[#131722] dark:text-[#d1d4dc]">{row.label}</div>
                        <div className="text-[10px] text-[#787b86]">{row.desc}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={active}
                        onClick={() => onChange({ [row.key]: !active })}
                        className={`relative w-8 h-4.5 rounded-full transition-colors shrink-0 cursor-pointer ${
                          active ? 'bg-[#2962ff]' : 'bg-[#cbd5e1] dark:bg-[#363a45]'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                            active ? 'left-4' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </label>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {typeof paperFeePct === 'number' && onChangePaperFeePct ? (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[#131722] dark:text-[#d1d4dc]">
                      Commission Fee (%)
                    </div>
                    <div className="text-[10px] text-[#787b86]">
                      Applied on each live paper trade entry and exit
                    </div>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={2}
                    step={0.01}
                    value={paperFeePct}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onChangePaperFeePct(Math.max(0, Math.min(2, Math.round(val * 1000) / 1000)));
                      }
                    }}
                    className="w-24 px-2.5 py-1.5 text-xs font-mono text-right rounded border border-[#e0e3eb] dark:border-[#363a45] bg-[#f0f3fa] dark:bg-[#131722] text-[#131722] dark:text-[#d1d4dc] focus:outline-none focus:border-[#2962ff]"
                  />
                </div>
              ) : (
                <div className="text-xs text-[#787b86]">
                  Paper trading settings are controlled inside the Paper Trade ticket.
                </div>
              )}
              <div className="text-[11px] text-[#787b86] rounded border border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f8fafd] dark:bg-[#131722] p-2.5">
                Tip: Drag Stop Loss and Take Profit lines directly on the chart while a paper position is open. Indicator parameters can be adjusted from the gear icon on any chart indicator chip.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[#e0e3eb] dark:border-[#2a2e39] bg-[#f8fafd] dark:bg-[#181b25]">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#787b86] hover:text-[#131722] dark:hover:text-white hover:bg-[#e0e3eb]/60 dark:hover:bg-[#2a2e39] rounded cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
