import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Search,
  Settings,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { ChartDrawing, LivePaperPosition } from '../types/trading';
import type { QuickIndicatorChip } from './PriceChart';
import { DRAWING_TOOL_MAP } from './DrawingRail';
import { getDrawingDisplayName } from '../utils/alertEngine';

interface ObjectTreePanelProps {
  symbol: string;
  drawings: ChartDrawing[];
  indicatorChips: QuickIndicatorChip[];
  strategyTitle?: string;
  strategyOnChart: boolean;
  strategyVisible: boolean;
  activePosition: LivePaperPosition | null;
  onFocusDrawing: (id: string) => void;
  onUpdateDrawing: (drawing: ChartDrawing) => void;
  onDeleteDrawing: (id: string) => void;
  onDuplicateDrawing: (drawing: ChartDrawing) => void;
  onReorderDrawing: (id: string, direction: 'up' | 'down') => void;
  onEditDrawingSettings: (drawing: ChartDrawing) => void;
  onBulkUpdateDrawings: (mode: 'show_all' | 'hide_all' | 'lock_all' | 'unlock_all' | 'clear_unlocked') => void;
  onToggleIndicatorVisible: (id: string) => void;
  onOpenIndicatorSettings: (id: string) => void;
  onRemoveIndicator: (id: string) => void;
  onToggleStrategyVisible: () => void;
  onRemoveStrategy: () => void;
  onClosePosition?: (id: number) => void;
  onClose: () => void;
}

export const ObjectTreePanel: React.FC<ObjectTreePanelProps> = ({
  symbol,
  drawings,
  indicatorChips,
  strategyTitle,
  strategyOnChart,
  strategyVisible,
  activePosition,
  onFocusDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onReorderDrawing,
  onEditDrawingSettings,
  onBulkUpdateDrawings,
  onToggleIndicatorVisible,
  onOpenIndicatorSettings,
  onRemoveIndicator,
  onToggleStrategyVisible,
  onRemoveStrategy,
  onClosePosition,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [openDrawings, setOpenDrawings] = useState(true);
  const [openIndicators, setOpenIndicators] = useState(true);
  const [openPositions, setOpenPositions] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const q = search.trim().toLowerCase();

  // Render drawings top-most layer first (last array index = top layer)
  const visibleDrawings = useMemo(() => {
    const reversed = drawings
      .map((d, idx) => ({ drawing: d, idx, displayName: getDrawingDisplayName(d, idx) }))
      .reverse();
    if (!q) return reversed;
    return reversed.filter(
      (item) =>
        item.displayName.toLowerCase().includes(q) ||
        item.drawing.type.toLowerCase().includes(q)
    );
  }, [drawings, q]);

  const filteredIndicators = useMemo(() => {
    if (!q) return indicatorChips;
    return indicatorChips.filter((c) => c.label.toLowerCase().includes(q));
  }, [indicatorChips, q]);

  const showStrategy =
    strategyOnChart &&
    Boolean(strategyTitle) &&
    (!q || strategyTitle!.toLowerCase().includes(q) || 'strategy'.includes(q));

  const showPosition =
    Boolean(activePosition) &&
    (!q ||
      'position'.includes(q) ||
      activePosition!.side.toLowerCase().includes(q) ||
      activePosition!.symbol.toLowerCase().includes(q));

  const anyHidden = drawings.some((d) => d.visible === false);
  const anyUnlocked = drawings.some((d) => !d.locked);

  const commitRename = (drawing: ChartDrawing) => {
    const trimmed = renameDraft.trim();
    onUpdateDrawing({ ...drawing, name: trimmed || undefined });
    setRenamingId(null);
  };

  return (
    <aside className="w-64 shrink-0 border-l border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-col min-h-0 select-none">
      {/* Header */}
      <div className="h-10 px-3 border-b border-[#e4e4e7] dark:border-[#242427] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-[#111113] dark:text-white truncate">
            Object Tree
          </span>
          <span className="text-[11px] font-mono text-[#71717a] shrink-0">
            · {symbol}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Object Tree"
          className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Search */}
      <div className="px-2.5 py-2 border-b border-[#e4e4e7] dark:border-[#242427] shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter layers..."
            className="w-full pl-7 pr-2 py-1 text-xs rounded-lg bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] placeholder:text-[#71717a] focus:outline-none focus:border-[#0fa981]"
          />
        </div>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {/* Drawings Section */}
        <div className="border-b border-[#e4e4e7] dark:border-[#242427]">
          <div className="px-2.5 py-2 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setOpenDrawings((v) => !v)}
              className="flex items-center gap-1 text-[11px] font-semibold text-[#52525b] dark:text-[#b4b4ba] hover:text-[#111113] dark:hover:text-white cursor-pointer"
            >
              {openDrawings ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              <span>Drawings</span>
              <span className="font-mono text-[#71717a] ml-0.5">{drawings.length}</span>
            </button>
            {drawings.length > 0 && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onBulkUpdateDrawings(anyHidden ? 'show_all' : 'hide_all')}
                  title={anyHidden ? 'Show all drawings' : 'Hide all drawings'}
                  className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] cursor-pointer"
                >
                  {anyHidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onBulkUpdateDrawings(anyUnlocked ? 'lock_all' : 'unlock_all')}
                  title={anyUnlocked ? 'Lock all drawings' : 'Unlock all drawings'}
                  className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] cursor-pointer"
                >
                  {anyUnlocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onBulkUpdateDrawings('clear_unlocked')}
                  title="Delete unlocked drawings"
                  className="p-1 rounded text-[#71717a] hover:text-[#e53945] hover:bg-[#e53945]/10 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {openDrawings && (
            <div className="pb-1">
              {visibleDrawings.length === 0 ? (
                <div className="px-3 py-3 text-[11px] text-[#71717a]">
                  {drawings.length === 0 ? 'No drawings on this chart yet.' : 'No drawings match your filter.'}
                </div>
              ) : (
                visibleDrawings.map(({ drawing, idx, displayName }) => {
                  const ToolIcon = DRAWING_TOOL_MAP[drawing.type]?.icon;
                  const isHidden = drawing.visible === false;
                  const isRenaming = renamingId === drawing.id;
                  const isTop = idx === drawings.length - 1;
                  const isBottom = idx === 0;

                  return (
                    <div
                      key={drawing.id}
                      className={`group px-2.5 h-9 flex items-center gap-1.5 hover:bg-[#f4f4f6] dark:hover:bg-[#1e1e22] transition-colors ${
                        isHidden ? 'opacity-50' : ''
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: drawing.color }}
                        aria-hidden="true"
                      />
                      {ToolIcon && <ToolIcon className="w-3.5 h-3.5 text-[#71717a] shrink-0" />}

                      {isRenaming ? (
                        <input
                          type="text"
                          value={renameDraft}
                          autoFocus
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => commitRename(drawing)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(drawing);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-[#121212] border border-[#0fa981] text-[#111113] dark:text-white focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onFocusDrawing(drawing.id)}
                          onDoubleClick={() => {
                            setRenamingId(drawing.id);
                            setRenameDraft(displayName);
                          }}
                          title="Click to jump · Double-click to rename"
                          className="flex-1 min-w-0 text-left text-xs text-[#111113] dark:text-[#e4e4e7] truncate cursor-pointer"
                        >
                          {displayName}
                        </button>
                      )}

                      {!isRenaming && (
                        <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => onReorderDrawing(drawing.id, 'up')}
                            disabled={isTop}
                            title="Bring forward"
                            className="hidden group-hover:inline-flex p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onReorderDrawing(drawing.id, 'down')}
                            disabled={isBottom}
                            title="Send backward"
                            className="hidden group-hover:inline-flex p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(drawing.id);
                              setRenameDraft(displayName);
                            }}
                            title="Rename"
                            className="hidden group-hover:inline-flex p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateDrawing(drawing)}
                            title="Duplicate"
                            className="hidden group-hover:inline-flex p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditDrawingSettings(drawing)}
                            title="Settings"
                            className="hidden group-hover:inline-flex p-0.5 rounded text-[#71717a] hover:text-[#0fa981] cursor-pointer"
                          >
                            <Settings className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDrawing({ ...drawing, visible: isHidden ? true : false })
                            }
                            title={isHidden ? 'Show drawing' : 'Hide drawing'}
                            className="p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                          >
                            {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateDrawing({ ...drawing, locked: !drawing.locked })}
                            title={drawing.locked ? 'Unlock' : 'Lock'}
                            className={`p-0.5 rounded cursor-pointer ${
                              drawing.locked
                                ? 'text-amber-500'
                                : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {drawing.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!drawing.locked) onDeleteDrawing(drawing.id);
                            }}
                            disabled={drawing.locked}
                            title="Delete"
                            className="p-0.5 rounded text-[#71717a] hover:text-[#e53945] disabled:opacity-25 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Indicators & Strategy Section */}
        <div className="border-b border-[#e4e4e7] dark:border-[#242427]">
          <button
            type="button"
            onClick={() => setOpenIndicators((v) => !v)}
            className="w-full px-2.5 py-2 flex items-center gap-1 text-[11px] font-semibold text-[#52525b] dark:text-[#b4b4ba] hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            {openIndicators ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>Indicators &amp; Strategy</span>
            <span className="font-mono text-[#71717a] ml-0.5">
              {indicatorChips.length + (strategyOnChart && strategyTitle ? 1 : 0)}
            </span>
          </button>

          {openIndicators && (
            <div className="pb-1">
              {!showStrategy && filteredIndicators.length === 0 ? (
                <div className="px-3 py-3 text-[11px] text-[#71717a]">
                  No active indicators or strategy overlays.
                </div>
              ) : (
                <>
                  {showStrategy && (
                    <div
                      className={`group px-2.5 h-9 flex items-center gap-1.5 hover:bg-[#f4f4f6] dark:hover:bg-[#1e1e22] ${
                        strategyVisible ? '' : 'opacity-50'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-[#0fa981] shrink-0" aria-hidden="true" />
                      <span className="flex-1 min-w-0 text-xs text-[#111113] dark:text-[#e4e4e7] truncate">
                        {strategyTitle}
                      </span>
                      <button
                        type="button"
                        onClick={onToggleStrategyVisible}
                        title={strategyVisible ? 'Hide strategy' : 'Show strategy'}
                        className="p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                      >
                        {strategyVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={onRemoveStrategy}
                        title="Remove strategy from chart"
                        className="p-0.5 rounded text-[#71717a] hover:text-[#e53945] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {filteredIndicators.map((chip) => (
                    <div
                      key={chip.id}
                      className={`group px-2.5 h-9 flex items-center gap-1.5 hover:bg-[#f4f4f6] dark:hover:bg-[#1e1e22] ${
                        chip.visible ? '' : 'opacity-50'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: chip.color }}
                        aria-hidden="true"
                      />
                      <span className="flex-1 min-w-0 text-xs text-[#111113] dark:text-[#e4e4e7] truncate">
                        {chip.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenIndicatorSettings(chip.id)}
                        title="Indicator settings"
                        className="p-0.5 rounded text-[#71717a] hover:text-[#0fa981] cursor-pointer"
                      >
                        <Settings className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleIndicatorVisible(chip.id)}
                        title={chip.visible ? 'Hide indicator' : 'Show indicator'}
                        className="p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                      >
                        {chip.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveIndicator(chip.id)}
                        title="Remove indicator"
                        className="p-0.5 rounded text-[#71717a] hover:text-[#e53945] cursor-pointer"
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

        {/* Positions Section */}
        <div>
          <button
            type="button"
            onClick={() => setOpenPositions((v) => !v)}
            className="w-full px-2.5 py-2 flex items-center gap-1 text-[11px] font-semibold text-[#52525b] dark:text-[#b4b4ba] hover:text-[#111113] dark:hover:text-white cursor-pointer"
          >
            {openPositions ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>Open Position</span>
            <span className="font-mono text-[#71717a] ml-0.5">{activePosition ? 1 : 0}</span>
          </button>

          {openPositions && (
            <div className="pb-2">
              {!showPosition || !activePosition ? (
                <div className="px-3 py-2 text-[11px] text-[#71717a]">
                  No open paper position on {symbol}.
                </div>
              ) : (
                <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#f4f4f6] dark:hover:bg-[#1e1e22]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-semibold ${
                          activePosition.side === 'long' ? 'text-[#0fa981]' : 'text-[#e53945]'
                        }`}
                      >
                        {activePosition.side.toUpperCase()}
                      </span>
                      <span className="font-mono tabular-nums text-[#111113] dark:text-[#e4e4e7]">
                        {activePosition.entryPrice.toFixed(activePosition.entryPrice >= 100 ? 2 : 4)}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#71717a]">
                      ${activePosition.sizeUsd.toFixed(0)}
                      {activePosition.stopLoss ? ` · SL ${activePosition.stopLoss.toFixed(2)}` : ''}
                      {activePosition.takeProfit ? ` · TP ${activePosition.takeProfit.toFixed(2)}` : ''}
                    </div>
                  </div>
                  {onClosePosition && (
                    <button
                      type="button"
                      onClick={() => onClosePosition(activePosition.id)}
                      title="Close position"
                      className="p-1 rounded text-[#71717a] hover:text-[#e53945] hover:bg-[#e53945]/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
