import React, { useEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2, X, ChevronDown, Bookmark } from 'lucide-react';
import type { ChartDrawing, FibLevelDef } from '../types/trading';
import {
  DEFAULT_FIB_EXT_LEVELS,
  DEFAULT_FIB_LEVELS,
  DRAWING_COLORS,
  getStopPrice,
} from './chartDrawings';
import {
  applyDrawingSettings,
  captureDrawingTemplateSettings,
  getDrawingTemplates,
  saveDrawingTemplate,
  deleteDrawingTemplate,
  saveDrawingDefault,
  getDrawingDefault,
} from '../utils/drawingTemplates';

interface DrawingSettingsModalProps {
  drawing: ChartDrawing;
  onUpdate: (updated: ChartDrawing) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  formatPrice?: (p: number) => string;
}

const DRAWING_TITLES: Record<string, string> = {
  trendline: 'Trend Line',
  ray: 'Ray',
  extline: 'Extended Line',
  hline: 'Horizontal Line',
  hray: 'Horizontal Ray',
  vline: 'Vertical Line',
  crossline: 'Cross Line',
  channel: 'Parallel Channel',
  fib: 'Fib Retracement',
  fibext: 'Trend-Based Fib Extension',
  pitchfork: 'Pitchfork',
  longpos: 'Long position',
  shortpos: 'Short position',
  posforecast: 'Position forecast',
  barspattern: 'Bars pattern',
  ghostfeed: 'Ghost feed',
  sector: 'Sector',
  avwap: 'Anchored VWAP',
  frvp: 'Fixed range volume profile',
  avp: 'Anchored volume profile',
  pricerange: 'Price range',
  daterange: 'Date range',
  datepricerange: 'Date and price range',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  path: 'Path',
  brush: 'Brush',
  highlighter: 'Highlighter',
  arrow: 'Arrow',
  text: 'Text',
  pricelabel: 'Price Label',
};

export const DrawingSettingsModal: React.FC<DrawingSettingsModalProps> = ({
  drawing,
  onUpdate,
  onDelete,
  onClose,
  formatPrice = (p: number) => (Number.isFinite(p) ? p.toFixed(2) : '—'),
}) => {
  const [activeTab, setActiveTab] = useState<'style' | 'coords' | 'inputs'>('style');
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showSaveAsModal, setShowSaveAsModal] = useState(false);
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [templates, setTemplates] = useState(() => getDrawingTemplates(drawing.type));
  const templateMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTemplates(getDrawingTemplates(drawing.type));
    setShowTemplateMenu(false);
  }, [drawing.type]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showSaveAsModal) {
        setShowSaveAsModal(false);
      } else if (showTemplateMenu) {
        setShowTemplateMenu(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, showSaveAsModal, showTemplateMenu]);

  useEffect(() => {
    if (!showTemplateMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
        setShowTemplateMenu(false);
      }
    };
    window.addEventListener('mousedown', handleMouseDown);
    return () => window.removeEventListener('mousedown', handleMouseDown);
  }, [showTemplateMenu]);

  const title = DRAWING_TITLES[drawing.type] ?? 'Drawing';
  const isFib = drawing.type === 'fib' || drawing.type === 'fibext';
  const isPosition = drawing.type === 'longpos' || drawing.type === 'shortpos';

  const fibLevels: FibLevelDef[] =
    drawing.fibLevels && drawing.fibLevels.length > 0
      ? drawing.fibLevels
      : drawing.type === 'fibext'
      ? DEFAULT_FIB_EXT_LEVELS
      : DEFAULT_FIB_LEVELS;

  const handleFibLevelChange = (index: number, patch: Partial<FibLevelDef>) => {
    const next = fibLevels.map((lvl, idx) => (idx === index ? { ...lvl, ...patch } : lvl));
    onUpdate({ ...drawing, fibLevels: next });
  };

  const handleAddFibLevel = () => {
    const next = [...fibLevels, { level: 0.886, color: '#2962ff', enabled: true }];
    onUpdate({ ...drawing, fibLevels: next });
  };

  const handleRemoveFibLevel = (index: number) => {
    const next = fibLevels.filter((_, idx) => idx !== index);
    onUpdate({ ...drawing, fibLevels: next });
  };

  // Position calculations
  const entry = drawing.price1;
  const target = drawing.price2;
  const stop = getStopPrice(drawing);
  const reward = Math.abs(target - entry);
  const risk = Math.abs(entry - stop);
  const rr = risk > 1e-9 ? reward / risk : 0;
  const tgtPct = entry > 0 ? (reward / entry) * 100 : 0;
  const stpPct = entry > 0 ? (risk / entry) * 100 : 0;
  const accountSize = drawing.accountSize ?? 10000;
  const riskPct = drawing.riskPct ?? 1;
  const riskUsd = (accountSize * riskPct) / 100;
  const qty = entry > 0 && risk > 1e-9 ? riskUsd / risk : 0;
  const targetUsd = riskUsd * rr;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: drawing.color }}
            />
            <h2 className="text-sm font-semibold text-[#121212] dark:text-white">
              {title} Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 pt-2 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#141416]">
          <button
            type="button"
            onClick={() => setActiveTab('style')}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'style'
                ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
            }`}
          >
            Style
          </button>
          {isPosition && (
            <button
              type="button"
              onClick={() => setActiveTab('inputs')}
              className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                activeTab === 'inputs'
                  ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                  : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
              }`}
            >
              Risk & Position
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('coords')}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'coords'
                ? 'border-[#2962ff] text-[#2962ff] dark:text-[#5b8cff]'
                : 'border-transparent text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
            }`}
          >
            Coordinates
          </button>
        </div>

        {/* Body */}
        <div className="px-4 py-3.5 max-h-[60vh] overflow-y-auto space-y-4">
          {activeTab === 'style' && (
            <div className="space-y-4">
              {/* Base Color & Line Width (non-Fib tools) */}
              {!isFib && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#121212] dark:text-[#e4e4e7]">
                      Base Color
                    </span>
                    <div className="flex items-center gap-1.5">
                      {DRAWING_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => onUpdate({ ...drawing, color: col })}
                          title={col}
                          className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                            drawing.color === col
                              ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#18181a] scale-110'
                              : 'hover:scale-110'
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                      <input
                        type="color"
                        value={drawing.color}
                        onChange={(e) => onUpdate({ ...drawing, color: e.target.value })}
                        aria-label="Custom color"
                        className="w-5 h-5 p-0 border-0 rounded bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Line width and style */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-[#7a7a82]">Line Width & Style</span>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center gap-0.5 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#323236]">
                        {[1, 2, 3, 4].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onUpdate({ ...drawing, lineWidth: w })}
                            className={`px-2 py-0.5 text-[11px] font-mono rounded cursor-pointer ${
                              (drawing.lineWidth ?? 2) === w
                                ? 'bg-[#2962ff] text-white'
                                : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                            }`}
                          >
                            {w}px
                          </button>
                        ))}
                      </div>
                      <select
                        value={drawing.lineStyle ?? 'solid'}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            lineStyle: e.target.value as 'solid' | 'dashed' | 'dotted',
                          })
                        }
                        className="px-2 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] focus:outline-none focus:border-[#2962ff] cursor-pointer"
                      >
                        <option value="solid">Solid (—)</option>
                        <option value="dashed">Dashed (- -)</option>
                        <option value="dotted">Dotted (···)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* TradingView-style Fib Retracement / Extension Settings */}
              {isFib && (
                <div className="space-y-3 text-xs">
                  {/* Trend line row */}
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer text-[#121212] dark:text-[#e4e4e7]">
                      <input
                        type="checkbox"
                        checked={drawing.showTrendLine !== false}
                        onChange={(e) =>
                          onUpdate({ ...drawing, showTrendLine: e.target.checked })
                        }
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                      />
                      <span>Trend line</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={drawing.trendLineColor ?? '#787b86'}
                        onChange={(e) =>
                          onUpdate({ ...drawing, trendLineColor: e.target.value })
                        }
                        title="Trend line color"
                        className="w-6 h-6 p-0 border border-[#e4e4e7] dark:border-[#323236] rounded bg-transparent cursor-pointer"
                      />
                      <select
                        value={drawing.trendLineWidth ?? 1}
                        onChange={(e) =>
                          onUpdate({ ...drawing, trendLineWidth: parseInt(e.target.value) || 1 })
                        }
                        className="px-1.5 py-1 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        <option value={1}>1px</option>
                        <option value={2}>2px</option>
                        <option value={3}>3px</option>
                        <option value={4}>4px</option>
                      </select>
                      <select
                        value={drawing.trendLineStyle ?? 'dashed'}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            trendLineStyle: e.target.value as 'solid' | 'dashed' | 'dotted',
                          })
                        }
                        className="px-1.5 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                    </div>
                  </div>

                  {/* Levels line row */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#121212] dark:text-[#e4e4e7]">Levels line</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={drawing.lineWidth ?? 1}
                        onChange={(e) =>
                          onUpdate({ ...drawing, lineWidth: parseInt(e.target.value) || 1 })
                        }
                        className="px-1.5 py-1 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        <option value={1}>1px</option>
                        <option value={2}>2px</option>
                        <option value={3}>3px</option>
                        <option value={4}>4px</option>
                      </select>
                      <select
                        value={drawing.lineStyle ?? 'solid'}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            lineStyle: e.target.value as 'solid' | 'dashed' | 'dotted',
                          })
                        }
                        className="px-1.5 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                    </div>
                  </div>

                  {/* Extend lines row */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#121212] dark:text-[#e4e4e7]">Extend lines</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={drawing.extendLeft ?? false}
                          onChange={(e) =>
                            onUpdate({ ...drawing, extendLeft: e.target.checked })
                          }
                          className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                        />
                        <span>Extend left</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={drawing.extendRight ?? false}
                          onChange={(e) =>
                            onUpdate({ ...drawing, extendRight: e.target.checked })
                          }
                          className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                        />
                        <span>Extend right</span>
                      </label>
                    </div>
                  </div>

                  {/* 2-Column TradingView Levels Grid */}
                  <div className="pt-2.5 border-t border-[#e4e4e7] dark:border-[#262629] space-y-2">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {fibLevels.map((lvl, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={lvl.enabled}
                            onChange={(e) =>
                              handleFibLevelChange(idx, { enabled: e.target.checked })
                            }
                            className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer shrink-0"
                          />
                          <input
                            type="number"
                            step="any"
                            value={lvl.level}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              if (Number.isFinite(parsed)) {
                                handleFibLevelChange(idx, { level: parsed });
                              }
                            }}
                            className="w-16 flex-1 min-w-0 px-1.5 py-0.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                          />
                          <input
                            type="color"
                            value={drawing.useOneColor ? drawing.color : (lvl.color ?? drawing.color)}
                            disabled={Boolean(drawing.useOneColor)}
                            onChange={(e) =>
                              handleFibLevelChange(idx, { color: e.target.value })
                            }
                            title="Level color"
                            className="w-6 h-6 p-0 border border-[#e4e4e7] dark:border-[#323236] rounded bg-transparent cursor-pointer disabled:opacity-40 shrink-0"
                          />
                          {fibLevels.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveFibLevel(idx)}
                              title="Delete level"
                              className="p-0.5 rounded text-[#7a7a82] hover:text-[#e53945] cursor-pointer shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddFibLevel}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#2962ff] dark:text-[#5b8cff] hover:bg-[#2962ff]/10 rounded cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add level</span>
                    </button>
                  </div>

                  {/* Use one color */}
                  <div className="pt-2.5 border-t border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer text-[#121212] dark:text-[#e4e4e7]">
                      <input
                        type="checkbox"
                        checked={Boolean(drawing.useOneColor)}
                        onChange={(e) =>
                          onUpdate({ ...drawing, useOneColor: e.target.checked })
                        }
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                      />
                      <span>Use one color</span>
                    </label>
                    <input
                      type="color"
                      value={drawing.color}
                      onChange={(e) => onUpdate({ ...drawing, color: e.target.value })}
                      title="Single level color"
                      className="w-6 h-6 p-0 border border-[#e4e4e7] dark:border-[#323236] rounded bg-transparent cursor-pointer"
                    />
                  </div>

                  {/* Background checkbox + inline opacity slider */}
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 cursor-pointer text-[#121212] dark:text-[#e4e4e7] shrink-0">
                      <input
                        type="checkbox"
                        checked={drawing.backgroundFill !== false}
                        onChange={(e) =>
                          onUpdate({ ...drawing, backgroundFill: e.target.checked })
                        }
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                      />
                      <span>Background</span>
                    </label>
                    <div className="flex items-center gap-2 flex-1 max-w-[200px]">
                      <input
                        type="range"
                        min="0"
                        max="100"
                        disabled={drawing.backgroundFill === false}
                        value={Math.round((drawing.fillOpacity ?? 0.08) * 100)}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            fillOpacity: Math.max(0, Math.min(1, parseInt(e.target.value) / 100)),
                          })
                        }
                        className="flex-1 accent-[#2962ff] cursor-pointer disabled:opacity-40"
                      />
                      <span className="w-8 text-right font-mono text-[11px] text-[#7a7a82]">
                        {Math.round((drawing.fillOpacity ?? 0.08) * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Reverse */}
                  <label className="flex items-center gap-2 cursor-pointer text-[#121212] dark:text-[#e4e4e7]">
                    <input
                      type="checkbox"
                      checked={drawing.reverse ?? false}
                      onChange={(e) => onUpdate({ ...drawing, reverse: e.target.checked })}
                      className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                    />
                    <span>Reverse</span>
                  </label>

                  {/* Prices */}
                  <label className="flex items-center gap-2 cursor-pointer text-[#121212] dark:text-[#e4e4e7]">
                    <input
                      type="checkbox"
                      checked={drawing.showPrices !== false}
                      onChange={(e) => onUpdate({ ...drawing, showPrices: e.target.checked })}
                      className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                    />
                    <span>Prices</span>
                  </label>

                  {/* Levels + Values / Percent dropdown */}
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer text-[#121212] dark:text-[#e4e4e7]">
                      <input
                        type="checkbox"
                        checked={drawing.showLevels !== false}
                        onChange={(e) => onUpdate({ ...drawing, showLevels: e.target.checked })}
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0 cursor-pointer"
                      />
                      <span>Levels</span>
                    </label>
                    <select
                      value={drawing.levelsFormat ?? 'values'}
                      onChange={(e) =>
                        onUpdate({
                          ...drawing,
                          levelsFormat: e.target.value as 'values' | 'percent',
                        })
                      }
                      className="px-2 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                    >
                      <option value="values">Values</option>
                      <option value="percent">Percent</option>
                    </select>
                  </div>

                  {/* Labels alignment & font size */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#121212] dark:text-[#e4e4e7]">Labels</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={drawing.labelsAlignH ?? 'left'}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            labelsAlignH: e.target.value as 'left' | 'center' | 'right',
                          })
                        }
                        className="px-2 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                      <select
                        value={drawing.labelsAlignV ?? 'top'}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            labelsAlignV: e.target.value as 'top' | 'middle' | 'bottom',
                          })
                        }
                        className="px-2 py-1 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        <option value="top">Top</option>
                        <option value="middle">Middle</option>
                        <option value="bottom">Bottom</option>
                      </select>
                      <select
                        value={drawing.fontSize ?? 10}
                        onChange={(e) =>
                          onUpdate({ ...drawing, fontSize: parseInt(e.target.value) || 10 })
                        }
                        className="px-1.5 py-1 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] cursor-pointer"
                      >
                        {[10, 11, 12, 14, 16].map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}px
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Trendline / Ray / Extended Line / Arrow / Channel Extensions & Stats */}
              {(drawing.type === 'trendline' ||
                drawing.type === 'ray' ||
                drawing.type === 'extline' ||
                drawing.type === 'arrow' ||
                drawing.type === 'channel') && (
                <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                    Line Extensions & Stats
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    {(drawing.type === 'trendline' ||
                      drawing.type === 'arrow' ||
                      drawing.type === 'channel') && (
                      <>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={drawing.extendRight ?? false}
                            onChange={(e) =>
                              onUpdate({ ...drawing, extendRight: e.target.checked })
                            }
                            className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0"
                          />
                          <span>Extend Line Right</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={drawing.extendLeft ?? false}
                            onChange={(e) =>
                              onUpdate({ ...drawing, extendLeft: e.target.checked })
                            }
                            className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0"
                          />
                          <span>Extend Line Left</span>
                        </label>
                      </>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={drawing.showStats !== false}
                        onChange={(e) =>
                          onUpdate({ ...drawing, showStats: e.target.checked })
                        }
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0"
                      />
                      <span>Show Range / Delta Stats</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Anchored VWAP Settings */}
              {drawing.type === 'avwap' && (
                <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-2 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                    Anchored VWAP Options
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={drawing.showVwapBands ?? false}
                        onChange={(e) =>
                          onUpdate({ ...drawing, showVwapBands: e.target.checked })
                        }
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0"
                      />
                      <span>Show ±1σ Std Dev Bands</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={drawing.showStats !== false}
                        onChange={(e) =>
                          onUpdate({ ...drawing, showStats: e.target.checked })
                        }
                        className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0"
                      />
                      <span>Show Price Label</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Volume Profile Settings (FRVP / AVP) */}
              {(drawing.type === 'frvp' || drawing.type === 'avp') && (
                <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-3 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                    Volume Profile Options
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[#7a7a82]">Row Count (Bins)</span>
                      <input
                        type="number"
                        min="8"
                        max="60"
                        step="1"
                        value={drawing.profileRows ?? 24}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            profileRows: Math.max(8, Math.min(60, parseInt(e.target.value) || 24)),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#7a7a82]">Value Area (%)</span>
                      <input
                        type="number"
                        min="10"
                        max="95"
                        step="1"
                        value={drawing.valueAreaPct ?? 70}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            valueAreaPct: Math.max(10, Math.min(95, parseInt(e.target.value) || 70)),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={drawing.showValueArea !== false}
                      onChange={(e) =>
                        onUpdate({ ...drawing, showValueArea: e.target.checked })
                      }
                      className="rounded border-[#e4e4e7] text-[#2962ff] focus:ring-0"
                    />
                    <span>Highlight Value Area (VAH / VAL)</span>
                  </label>
                </div>
              )}

              {/* Fill Opacity for shapes & shaded tools (Fib has inline Background opacity above) */}
              {(drawing.type === 'rect' ||
                drawing.type === 'ellipse' ||
                drawing.type === 'triangle' ||
                drawing.type === 'channel' ||
                drawing.type === 'pitchfork' ||
                drawing.type === 'sector' ||
                drawing.type === 'posforecast' ||
                drawing.type === 'pricerange' ||
                drawing.type === 'daterange' ||
                drawing.type === 'datepricerange' ||
                drawing.type === 'highlighter') && (
                <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#7a7a82]">Fill Opacity</span>
                    <span className="font-mono">
                      {Math.round(
                        (drawing.fillOpacity ?? (drawing.type === 'highlighter' ? 0.34 : 0.14)) *
                          100
                      )}
                      %
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(
                      (drawing.fillOpacity ?? (drawing.type === 'highlighter' ? 0.34 : 0.14)) * 100
                    )}
                    onChange={(e) =>
                      onUpdate({
                        ...drawing,
                        fillOpacity: Math.max(0, Math.min(1, parseInt(e.target.value) / 100)),
                      })
                    }
                    className="w-full accent-[#2962ff] cursor-pointer"
                  />
                </div>
              )}

              {/* Text Note */}
              {drawing.type === 'text' && (
                <div className="pt-3 border-t border-[#e4e4e7] dark:border-[#262629] space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#121212] dark:text-[#e4e4e7]">
                      Note Content
                    </label>
                    <textarea
                      rows={3}
                      value={drawing.text ?? ''}
                      onChange={(e) => onUpdate({ ...drawing, text: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                      placeholder="Enter chart note..."
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#7a7a82]">Font Size</span>
                      <input
                        type="number"
                        min="9"
                        max="32"
                        step="1"
                        value={drawing.fontSize ?? 12}
                        onChange={(e) =>
                          onUpdate({
                            ...drawing,
                            fontSize: Math.max(9, Math.min(32, parseInt(e.target.value) || 12)),
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#7a7a82]">Text Color</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={drawing.textColor ?? drawing.color}
                          onChange={(e) => onUpdate({ ...drawing, textColor: e.target.value })}
                          className="w-7 h-7 p-0 border-0 rounded bg-transparent cursor-pointer"
                        />
                        {drawing.textColor && (
                          <button
                            type="button"
                            onClick={() => onUpdate({ ...drawing, textColor: undefined })}
                            className="text-[10px] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer"
                          >
                            Auto
                          </button>
                        )}
                      </div>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#7a7a82]">Background</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={drawing.backgroundColor ?? '#1e222d'}
                          onChange={(e) => onUpdate({ ...drawing, backgroundColor: e.target.value })}
                          className="w-7 h-7 p-0 border-0 rounded bg-transparent cursor-pointer"
                        />
                        {drawing.backgroundColor && (
                          <button
                            type="button"
                            onClick={() => onUpdate({ ...drawing, backgroundColor: undefined })}
                            className="text-[10px] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer"
                          >
                            Auto
                          </button>
                        )}
                      </div>
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'inputs' && isPosition && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#7a7a82]">Account Size ($)</span>
                  <input
                    type="number"
                    min="1"
                    step="100"
                    value={accountSize}
                    onChange={(e) =>
                      onUpdate({ ...drawing, accountSize: parseFloat(e.target.value) || 10000 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#7a7a82]">Risk (%)</span>
                  <input
                    type="number"
                    min="0.1"
                    max="100"
                    step="0.1"
                    value={riskPct}
                    onChange={(e) =>
                      onUpdate({ ...drawing, riskPct: parseFloat(e.target.value) || 1 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                  />
                </label>
              </div>

              {/* Live Position Metrics Card */}
              <div className="p-3 rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#121212] space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                  Calculated Risk / Reward Summary
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <span className="text-[#7a7a82]">R:R Ratio:</span>{' '}
                    <span className="font-bold text-[#2962ff] dark:text-[#5b8cff]">
                      {rr.toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#7a7a82]">Risk ($):</span>{' '}
                    <span className="text-[#e53945]">-${riskUsd.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[#7a7a82]">Target Profit:</span>{' '}
                    <span className="text-[#0fa981]">+${targetUsd.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-[#7a7a82]">Position Size:</span>{' '}
                    <span className="font-semibold text-[#121212] dark:text-white">
                      {qty < 1 ? qty.toFixed(4) : qty.toFixed(2)} units
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'coords' && (
            <div className="space-y-3 text-xs">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                Exact Anchor Coordinates
              </div>
              <div className="space-y-2">
                {(() => {
                  const isOnePoint =
                    drawing.type === 'hline' ||
                    drawing.type === 'hray' ||
                    drawing.type === 'vline' ||
                    drawing.type === 'crossline' ||
                    drawing.type === 'text' ||
                    drawing.type === 'pricelabel' ||
                    drawing.type === 'avwap' ||
                    drawing.type === 'avp';
                  const showP1Price = drawing.type !== 'vline';
                  const showP1Bar = drawing.type !== 'hline';
                  return (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        {showP1Price && (
                          <label className="space-y-1">
                            <span className="text-[#7a7a82]">
                              {isPosition ? 'Entry Price' : isOnePoint ? 'Price' : 'Point 1 Price'}
                            </span>
                            <input
                              type="number"
                              step="any"
                              value={drawing.price1}
                              onChange={(e) =>
                                onUpdate({ ...drawing, price1: parseFloat(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                            />
                          </label>
                        )}
                        {showP1Bar && (
                          <label className="space-y-1">
                            <span className="text-[#7a7a82]">
                              {isOnePoint ? 'Anchor Bar' : 'Point 1 Bar'}
                            </span>
                            <input
                              type="number"
                              value={Math.round(drawing.bar1)}
                              onChange={(e) =>
                                onUpdate({ ...drawing, bar1: parseInt(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                            />
                          </label>
                        )}
                      </div>

                      {!isOnePoint && (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1">
                            <span className="text-[#7a7a82]">
                              {isPosition ? 'Target Price (TP)' : 'Point 2 Price'}
                            </span>
                            <input
                              type="number"
                              step="any"
                              value={drawing.price2}
                              onChange={(e) =>
                                onUpdate({ ...drawing, price2: parseFloat(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[#7a7a82]">Point 2 Bar</span>
                            <input
                              type="number"
                              value={Math.round(drawing.bar2)}
                              onChange={(e) =>
                                onUpdate({ ...drawing, bar2: parseInt(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                            />
                          </label>
                        </div>
                      )}

                      {(typeof drawing.price3 === 'number' || isPosition) && (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1">
                            <span className="text-[#7a7a82]">
                              {isPosition
                                ? 'Stop Loss Price'
                                : drawing.type === 'channel'
                                  ? 'Channel Width (Δ Price)'
                                  : 'Point 3 Price'}
                            </span>
                            <input
                              type="number"
                              step="any"
                              value={isPosition ? stop : drawing.price3 ?? 0}
                              onChange={(e) =>
                                onUpdate({ ...drawing, price3: parseFloat(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                            />
                          </label>
                          {typeof drawing.bar3 === 'number' && (
                            <label className="space-y-1">
                              <span className="text-[#7a7a82]">Point 3 Bar</span>
                              <input
                                type="number"
                                value={Math.round(drawing.bar3)}
                                onChange={(e) =>
                                  onUpdate({ ...drawing, bar3: parseInt(e.target.value) || 0 })
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                              />
                            </label>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="relative flex items-center justify-between px-4 py-3 border-t border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#141416]">
          <div className="flex items-center gap-1.5">
            <div className="relative" ref={templateMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setShowTemplateMenu((prev) => {
                    const next = !prev;
                    if (next) {
                      setTemplates(getDrawingTemplates(drawing.type));
                    }
                    return next;
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#e4e4e7] dark:bg-[#262629] text-[#121212] dark:text-white rounded hover:bg-[#d4d4d8] dark:hover:bg-[#323236] cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#2962ff]" />
                <span>Template</span>
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>
              {showTemplateMenu && (
                <div className="absolute bottom-full left-0 mb-1 w-56 bg-white dark:bg-[#1e1e24] border border-[#e4e4e7] dark:border-[#323236] rounded-lg shadow-xl z-50 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTemplateMenu(false);
                      setShowSaveAsModal(true);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] text-[#121212] dark:text-white cursor-pointer"
                  >
                    Save As...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      saveDrawingDefault(drawing.type, captureDrawingTemplateSettings(drawing));
                      setShowTemplateMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] text-[#121212] dark:text-white cursor-pointer"
                  >
                    Remember as Default
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const def = getDrawingDefault(drawing.type);
                      if (def && Object.keys(def).length > 0) {
                        onUpdate(applyDrawingSettings(drawing, def));
                      }
                      setShowTemplateMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] text-[#121212] dark:text-white cursor-pointer"
                  >
                    Apply Default
                  </button>
                  {templates.length > 0 && (
                    <>
                      <div className="my-1 border-t border-[#e4e4e7] dark:border-[#323236]" />
                      <div className="px-3 py-1 text-[10px] uppercase font-semibold text-[#7a7a82]">Saved Templates</div>
                      {templates.map((t) => (
                        <div key={t.name} className="flex items-center justify-between px-3 py-1.5 hover:bg-[#f4f4f6] dark:hover:bg-[#2a2a30] group">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdate(applyDrawingSettings(drawing, t.settings));
                              setShowTemplateMenu(false);
                            }}
                            className="text-left flex-1 text-[#121212] dark:text-white truncate cursor-pointer"
                          >
                            {t.name}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteDrawingTemplate(drawing.type, t.name);
                              setTemplates(getDrawingTemplates(drawing.type));
                            }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-[#e53945] hover:bg-[#e53945]/10 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdate(applyDrawingSettings(drawing, {}));
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] rounded cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(drawing.id);
                onClose();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#e53945] hover:bg-[#e53945]/10 rounded cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded cursor-pointer"
          >
            Done
          </button>
        </div>

        {/* Save As Template Modal */}
        {showSaveAsModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowSaveAsModal(false)}>
            <div className="w-full max-w-sm bg-white dark:bg-[#18181a] border border-[#e4e4e7] dark:border-[#262629] rounded-lg p-4 shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-sm font-semibold text-[#121212] dark:text-white">Save Drawing Template</h3>
              <input
                type="text"
                placeholder="Template name..."
                value={templateNameInput}
                onChange={(e) => setTemplateNameInput(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-white focus:outline-none focus:border-[#2962ff]"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && templateNameInput.trim()) {
                    saveDrawingTemplate(
                      drawing.type,
                      templateNameInput.trim(),
                      captureDrawingTemplateSettings(drawing)
                    );
                    setTemplates(getDrawingTemplates(drawing.type));
                    setTemplateNameInput('');
                    setShowSaveAsModal(false);
                  }
                }}
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSaveAsModal(false)}
                  className="px-3 py-1.5 text-xs text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!templateNameInput.trim()}
                  onClick={() => {
                    if (templateNameInput.trim()) {
                      saveDrawingTemplate(
                        drawing.type,
                        templateNameInput.trim(),
                        captureDrawingTemplateSettings(drawing)
                      );
                      setTemplates(getDrawingTemplates(drawing.type));
                      setTemplateNameInput('');
                      setShowSaveAsModal(false);
                    }
                  }}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded disabled:opacity-50 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
