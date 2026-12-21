import React, { useEffect, useState } from 'react';
import { Moon, RotateCcw, Sun, X } from 'lucide-react';
import type { ChartSettings } from '../types/trading';
import { TIMEZONES, getTimezoneOffsetLabel } from '../utils/timezone';
import { ASSET_FEE_PRESETS } from '../utils/marketSpecs';

const CHART_SETTINGS_KEY = 'pinebench.chart_settings.v1';

export const DEFAULT_CHART_SETTINGS: ChartSettings = {
  bullColor: '#0fa981',
  bearColor: '#e53945',
  showVolume: false,
  showGrid: false,
  showCrosshair: true,
  showTradeMarkers: true,
  showCountdown: true,
  showOhlcLegend: true,
  showSessions: false,
  sessionAsia: true,
  sessionLondon: true,
  sessionNewYork: true,
};

const BULL_SWATCHES = ['#0fa981', '#089981', '#26a69a', '#2962ff', '#22c55e'];
const BEAR_SWATCHES = ['#e53945', '#f23645', '#ef5050', '#ff9800', '#e91e63'];

export function loadChartSettings(): ChartSettings {
  try {
    const raw = window.localStorage.getItem(CHART_SETTINGS_KEY);
    if (!raw) return DEFAULT_CHART_SETTINGS;
    const p = JSON.parse(raw) as Partial<ChartSettings>;
    return {
      bullColor: typeof p.bullColor === 'string' && p.bullColor ? p.bullColor : DEFAULT_CHART_SETTINGS.bullColor,
      bearColor: typeof p.bearColor === 'string' && p.bearColor ? p.bearColor : DEFAULT_CHART_SETTINGS.bearColor,
      showVolume: false,
      showGrid: p.showGrid !== false,
      showCrosshair: p.showCrosshair !== false,
      showTradeMarkers: p.showTradeMarkers !== false,
      showCountdown: p.showCountdown !== false,
      showOhlcLegend: p.showOhlcLegend !== false,
      showSessions: Boolean(p.showSessions),
      sessionAsia: p.sessionAsia !== false,
      sessionLondon: p.sessionLondon !== false,
      sessionNewYork: p.sessionNewYork !== false,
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
  timezone?: string;
  onChangeTimezone?: (tz: string) => void;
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
  timezone = 'UTC',
  onChangeTimezone,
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
    { key: 'showGrid', label: 'Grid Lines', desc: 'Show horizontal and vertical price/time grid lines' },
    { key: 'showCrosshair', label: 'Crosshair Lines', desc: 'Show dashed crosshair lines on hover' },
    { key: 'showTradeMarkers', label: 'Strategy Trade Markers', desc: 'Show entry triangles and exit dots on candles' },
    { key: 'showCountdown', label: 'Bar Close Countdown', desc: 'Show live candle countdown timer on price axis' },
    { key: 'showOhlcLegend', label: 'OHLC Legend', desc: 'Display Open, High, Low, Close values at top left' },
    { key: 'showSessions', label: 'Market Session Bands', desc: 'Shade Asia, London, and New York trading hours on intraday charts' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <h2 className="text-sm font-semibold text-[#121212] dark:text-white">Chart & Studio Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1 rounded text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 pt-2.5 border-b border-[#e4e4e7] dark:border-[#262629]">
          <button
            type="button"
            onClick={() => setTab('chart')}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'chart'
                ? 'border-[#0fa981] text-[#0fa981]'
                : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
            }`}
          >
            Chart & Appearance
          </button>
          <button
            type="button"
            onClick={() => setTab('trading')}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'trading'
                ? 'border-[#0fa981] text-[#0fa981]'
                : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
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
                  <div className="text-xs font-medium text-[#121212] dark:text-[#e4e4e7]">Theme</div>
                  <div className="text-[10px] text-[#7a7a82]">Switch between dark and light interface</div>
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#323236]">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                      theme === 'dark' ? 'bg-[#0fa981] text-white' : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                      theme === 'light' ? 'bg-[#0fa981] text-white' : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    Light
                  </button>
                </div>
              </div>

              {/* Candle Colors */}
              <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                  Candle Colors
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#121212] dark:text-[#e4e4e7]">Bullish (Up)</span>
                  <div className="flex items-center gap-1.5">
                    {BULL_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => onChange({ bullColor: col })}
                        title={col}
                        className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                          settings.bullColor.toLowerCase() === col.toLowerCase()
                            ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#18181a] scale-110'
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
                  <span className="text-xs text-[#121212] dark:text-[#e4e4e7]">Bearish (Down)</span>
                  <div className="flex items-center gap-1.5">
                    {BEAR_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => onChange({ bearColor: col })}
                        title={col}
                        className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                          settings.bearColor.toLowerCase() === col.toLowerCase()
                            ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#18181a] scale-110'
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
              <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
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
                        <div className="text-xs text-[#121212] dark:text-[#e4e4e7]">{row.label}</div>
                        <div className="text-[10px] text-[#7a7a82]">{row.desc}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={active}
                        onClick={() => onChange({ [row.key]: !active })}
                        className={`relative w-8 h-4.5 rounded-full transition-colors shrink-0 cursor-pointer ${
                          active ? 'bg-[#0fa981]' : 'bg-[#cbd5e1] dark:bg-[#323236]'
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

                {settings.showSessions && (
                  <div className="flex flex-wrap items-center gap-2 pl-2 pt-1">
                    {(
                      [
                        { key: 'sessionAsia', label: 'Asia (00–09 UTC)' },
                        { key: 'sessionLondon', label: 'London (07–16 UTC)' },
                        { key: 'sessionNewYork', label: 'New York (12–21 UTC)' },
                      ] as const
                    ).map((sess) => {
                      const on = settings[sess.key] !== false;
                      return (
                        <button
                          key={sess.key}
                          type="button"
                          onClick={() => onChange({ [sess.key]: !on })}
                          className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
                            on
                              ? 'border-[#0fa981]/50 bg-[#0fa981]/12 text-[#0fa981] font-medium'
                              : 'border-[#e4e4e7] dark:border-[#323236] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                          }`}
                        >
                          {sess.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Time Zone Selector */}
                {onChangeTimezone && (
                  <div className="pt-2 border-t border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#121212] dark:text-[#e4e4e7]">
                        Time Zone
                      </div>
                      <div className="text-[10px] text-[#7a7a82]">
                        Adjusts bottom time axis and live clock
                      </div>
                    </div>
                    <select
                      value={timezone}
                      onChange={(e) => onChangeTimezone(e.target.value)}
                      className="max-w-[200px] px-2.5 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff] truncate cursor-pointer font-mono"
                    >
                      {TIMEZONES.map((tz) => (
                        <option key={tz.id} value={tz.id}>
                          {getTimezoneOffsetLabel(tz.id)} - {tz.label.split(' (')[0]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {typeof paperFeePct === 'number' && onChangePaperFeePct ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#121212] dark:text-[#e4e4e7]">
                        Commission Fee (%)
                      </div>
                      <div className="text-[10px] text-[#7a7a82]">
                        Applied on each live paper trade entry and exit
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={2}
                      step={0.005}
                      value={paperFeePct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          onChangePaperFeePct(Math.max(0, Math.min(2, Math.round(val * 1000) / 1000)));
                        }
                      }}
                      className="w-24 px-2.5 py-1.5 text-xs font-mono text-right rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#7a7a82]">Asset Class Fee Presets</div>
                    <div className="flex flex-wrap gap-1.5">
                      {ASSET_FEE_PRESETS.map((preset) => {
                        const active = Math.abs(paperFeePct - preset.feePct) < 0.0001;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onChangePaperFeePct(preset.feePct)}
                            className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
                              active
                                ? 'border-[#0fa981]/60 bg-[#0fa981]/12 text-[#0fa981] font-medium'
                                : 'border-[#e4e4e7] dark:border-[#323236] text-[#52525b] dark:text-[#b4b4ba] hover:border-[#0fa981]/40'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-xs text-[#7a7a82]">
                  Paper trading settings are controlled inside the Paper Trade ticket.
                </div>
              )}
              <div className="text-[11px] text-[#7a7a82] rounded border border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#121212] p-2.5">
                Tip: Drag Stop Loss, Take Profit, and pending Limit lines directly on the chart. Press ? anytime to view trading hotkeys.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#141416]">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] rounded cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-[#0fa981] hover:bg-[#0d9470] rounded cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
