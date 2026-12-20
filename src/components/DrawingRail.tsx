import React, { useEffect, useRef, useState } from 'react';
import {
  AlignJustify,
  ArrowDownRight,
  ArrowUpRight,
  Brush,
  CalendarRange,
  Circle,
  CornerUpRight,
  Eye,
  EyeOff,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Highlighter,
  Magnet,
  Minus,
  MoveDiagonal,
  MousePointer2,
  MoveRight,
  MoveUpRight,
  MoveVertical,
  Pin,
  Plus,
  Redo2,
  Ruler,
  SeparatorVertical,
  Square,
  Star,
  Tag,
  Trash2,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  Waypoints,
} from 'lucide-react';
import type { DrawingTool } from '../types/trading';

export interface ToolDef {
  id: DrawingTool;
  label: string;
  hint?: string;
  icon: React.FC<{ className?: string }>;
}

export interface ToolGroup {
  id: string;
  label: string;
  tools: ToolDef[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'cursor',
    label: 'Cursors',
    tools: [
      { id: 'crosshair', label: 'Crosshair / Select', hint: 'Esc', icon: MousePointer2 },
    ],
  },
  {
    id: 'lines',
    label: 'Trend Line Tools',
    tools: [
      { id: 'trendline', label: 'Trend Line', icon: TrendingUp },
      { id: 'ray', label: 'Ray', icon: MoveUpRight },
      { id: 'extline', label: 'Extended Line', icon: MoveDiagonal },
      { id: 'hline', label: 'Horizontal Line', icon: Minus },
      { id: 'hray', label: 'Horizontal Ray', icon: MoveRight },
      { id: 'vline', label: 'Vertical Line', icon: SeparatorVertical },
      { id: 'crossline', label: 'Cross Line', icon: Plus },
      { id: 'channel', label: 'Parallel Channel', hint: '3-click', icon: GitCommitHorizontal },
    ],
  },
  {
    id: 'fib',
    label: 'Gann & Fibonacci',
    tools: [
      { id: 'fib', label: 'Fib Retracement', icon: AlignJustify },
      { id: 'fibext', label: 'Trend-Based Fib Ext', hint: '3-click', icon: GitBranch },
      { id: 'pitchfork', label: 'Pitchfork', hint: '3-click', icon: GitFork },
    ],
  },
  {
    id: 'forecast',
    label: 'Projection & Measure',
    tools: [
      { id: 'longpos', label: 'Long Position (R:R)', icon: ArrowUpRight },
      { id: 'shortpos', label: 'Short Position (R:R)', icon: ArrowDownRight },
      { id: 'pricerange', label: 'Price Range', icon: MoveVertical },
      { id: 'daterange', label: 'Date Range', icon: CalendarRange },
      { id: 'measure', label: 'Measure Ruler', icon: Ruler },
    ],
  },
  {
    id: 'shapes',
    label: 'Geometric Shapes',
    tools: [
      { id: 'rect', label: 'Rectangle', icon: Square },
      { id: 'ellipse', label: 'Ellipse', icon: Circle },
      { id: 'triangle', label: 'Triangle', hint: '3-click', icon: Triangle },
      { id: 'path', label: 'Path / Polyline', hint: 'Dbl-click', icon: Waypoints },
    ],
  },
  {
    id: 'annotations',
    label: 'Brushes & Annotations',
    tools: [
      { id: 'brush', label: 'Brush', icon: Brush },
      { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
      { id: 'arrow', label: 'Arrow', icon: CornerUpRight },
      { id: 'text', label: 'Text', icon: Type },
      { id: 'pricelabel', label: 'Price Label', icon: Tag },
    ],
  },
];

export const DEFAULT_FAVORITE_TOOLS: DrawingTool[] = ['rect', 'fib', 'trendline', 'hline'];

export const DRAWING_TOOL_MAP: Record<DrawingTool, ToolDef> = TOOL_GROUPS.reduce(
  (acc, group) => {
    for (const tool of group.tools) {
      acc[tool.id] = tool;
    }
    return acc;
  },
  {} as Record<DrawingTool, ToolDef>
);

interface DrawingRailProps {
  activeTool: DrawingTool;
  onSelectTool: (tool: DrawingTool) => void;
  magnetMode: boolean;
  onToggleMagnet: () => void;
  stayInDrawingMode: boolean;
  onToggleStayInDrawingMode: () => void;
  hideDrawings: boolean;
  onToggleHideDrawings: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  drawingCount: number;
  symbol: string;
  onClearAll: () => void;
  favoriteTools?: DrawingTool[];
  onToggleFavoriteTool?: (tool: DrawingTool) => void;
}

export const DrawingRail: React.FC<DrawingRailProps> = ({
  activeTool,
  onSelectTool,
  magnetMode,
  onToggleMagnet,
  stayInDrawingMode,
  onToggleStayInDrawingMode,
  hideDrawings,
  onToggleHideDrawings,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  drawingCount,
  symbol,
  onClearAll,
  favoriteTools = DEFAULT_FAVORITE_TOOLS,
  onToggleFavoriteTool,
}) => {
  const railRef = useRef<HTMLElement>(null);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [flyoutTop, setFlyoutTop] = useState<number>(8);

  // Remembers the last selected tool for each group (just like TradingView)
  const [groupSelection, setGroupSelection] = useState<Record<string, DrawingTool>>(() => {
    const map: Record<string, DrawingTool> = {};
    for (const g of TOOL_GROUPS) map[g.id] = g.tools[0].id;
    return map;
  });

  // Keep remembered selection in sync if activeTool is set externally
  useEffect(() => {
    const owner = TOOL_GROUPS.find((g) => g.tools.some((t) => t.id === activeTool));
    if (owner) {
      setGroupSelection((prev) =>
        prev[owner.id] === activeTool ? prev : { ...prev, [owner.id]: activeTool }
      );
    }
  }, [activeTool]);

  // Close flyout on outside click or Escape
  useEffect(() => {
    if (!openGroupId) return;
    const onDown = (e: MouseEvent) => {
      if (railRef.current && !railRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenGroupId(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openGroupId]);

  const openGroup = openGroupId ? TOOL_GROUPS.find((g) => g.id === openGroupId) ?? null : null;

  const openFlyout = (groupId: string, anchorEl: HTMLElement | null) => {
    if (railRef.current && anchorEl) {
      const railRect = railRef.current.getBoundingClientRect();
      const btnRect = anchorEl.getBoundingClientRect();
      setFlyoutTop(Math.max(4, Math.min(railRect.height - 260, btnRect.top - railRect.top)));
    }
    setOpenGroupId((prev) => (prev === groupId ? null : groupId));
  };

  const handleGroupClick = (group: ToolGroup, e: React.MouseEvent<HTMLButtonElement>) => {
    const currentTool = groupSelection[group.id] ?? group.tools[0].id;
    const isGroupActive = group.tools.some((t) => t.id === activeTool);
    if (group.tools.length === 1) {
      onSelectTool(currentTool);
      setOpenGroupId(null);
      return;
    }
    // If clicking an already-active group, toggle its flyout; otherwise activate last-used tool
    if (isGroupActive) {
      openFlyout(group.id, e.currentTarget);
    } else {
      onSelectTool(currentTool);
      setOpenGroupId(null);
    }
  };

  return (
    <aside
      ref={railRef}
      className="relative w-[48px] shrink-0 border-r border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-col items-center py-2.5 gap-1.5 select-none z-20"
    >
      {/* Grouped Drawing Tool Icons */}
      {TOOL_GROUPS.map((group) => {
        const selectedToolId = groupSelection[group.id] ?? group.tools[0].id;
        const toolDef = group.tools.find((t) => t.id === selectedToolId) ?? group.tools[0];
        const Icon = toolDef.icon;
        const isGroupActive = group.tools.some((t) => t.id === activeTool);
        const hasMultiple = group.tools.length > 1;
        const isOpen = openGroupId === group.id;
        const isCursorGroup = group.id === 'cursor';

        return (
          <div key={group.id} className="relative group/item flex items-center justify-center w-full">
            <button
              type="button"
              onClick={(e) => handleGroupClick(group, e)}
              onContextMenu={(e) => {
                if (!hasMultiple) return;
                e.preventDefault();
                openFlyout(group.id, e.currentTarget);
              }}
              title={hasMultiple ? `${toolDef.label} (click again for ${group.label})` : toolDef.label}
              aria-label={toolDef.label}
              className={`relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                isCursorGroup && isGroupActive
                  ? 'bg-[#18181b] text-white dark:bg-[#e8e8ec] dark:text-[#121212] shadow-sm'
                  : isGroupActive || isOpen
                    ? 'bg-[#27272a]/10 dark:bg-white/12 text-[#111113] dark:text-white'
                    : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              <Icon className="w-[17px] h-[17px]" />
            </button>

            {/* Tiny TradingView corner chevron to open flyout directly */}
            {hasMultiple && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openFlyout(group.id, e.currentTarget.parentElement);
                }}
                title={`More ${group.label}`}
                aria-label={`Open ${group.label} menu`}
                className={`absolute right-0.5 bottom-0.5 w-3 h-3 flex items-center justify-center rounded-sm cursor-pointer transition-opacity ${
                  isOpen || isGroupActive
                    ? 'opacity-100 text-[#2962ff] dark:text-[#5b8cff]'
                    : 'opacity-45 hover:opacity-100 text-[#787b86] hover:text-[#131722] dark:hover:text-white'
                }`}
              >
                <span className="w-0 h-0 border-l-[3.5px] border-l-transparent border-b-[3.5px] border-b-current" />
              </button>
            )}
          </div>
        );
      })}

      {/* Floating Flyout Menu */}
      {openGroup && (
        <div
          style={{ top: `${flyoutTop}px` }}
          className="absolute left-full ml-2 z-50 w-52 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1.5"
        >
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
            {openGroup.label}
          </div>
          {openGroup.tools.map((tool) => {
            const Icon = tool.icon;
            const selected = activeTool === tool.id;
            const isFav = favoriteTools.includes(tool.id);
            const canFavorite = tool.id !== 'crosshair' && Boolean(onToggleFavoriteTool);
            return (
              <div
                key={tool.id}
                className={`group/item w-full flex items-center justify-between transition-colors ${
                  selected
                    ? 'bg-[#0fa981]/15 text-[#0fa981] font-medium'
                    : 'text-[#18181b] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setGroupSelection((prev) => ({ ...prev, [openGroup.id]: tool.id }));
                    onSelectTool(tool.id);
                    setOpenGroupId(null);
                  }}
                  className="flex-1 min-w-0 pl-3 pr-1.5 py-1.5 flex items-center justify-between gap-2 text-xs text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{tool.label}</span>
                  </span>
                  {tool.hint && (
                    <span className="text-[10px] font-mono text-[#71717a] shrink-0">{tool.hint}</span>
                  )}
                </button>
                {canFavorite && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavoriteTool?.(tool.id);
                    }}
                    title={isFav ? 'Remove from quick toolbar' : 'Add to quick toolbar'}
                    aria-label={isFav ? `Remove ${tool.label} from favorites` : `Add ${tool.label} to favorites`}
                    className={`mr-2 p-1 rounded transition-opacity cursor-pointer shrink-0 ${
                      isFav
                        ? 'opacity-100 text-amber-400 hover:text-amber-300'
                        : 'opacity-0 group-hover/item:opacity-70 hover:!opacity-100 text-[#71717a] hover:text-amber-400'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="w-5 h-px bg-[#e4e4e7] dark:bg-[#262629] my-1.5 shrink-0" />

      {/* Utility Controls: Magnet, Stay-in-Drawing, Hide/Show, Undo, Redo, Clear */}
      <button
        type="button"
        onClick={onToggleMagnet}
        title="Magnet Mode: snap drawings to candle OHLC (or hold Ctrl/Cmd)"
        aria-label="Toggle magnet snap mode"
        className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
          magnetMode
            ? 'bg-[#0fa981]/18 text-[#0fa981]'
            : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
        }`}
      >
        <Magnet className="w-[17px] h-[17px]" />
      </button>

      <button
        type="button"
        onClick={onToggleStayInDrawingMode}
        title="Stay in Drawing Mode"
        aria-label="Toggle stay in drawing mode"
        className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
          stayInDrawingMode
            ? 'bg-[#0fa981]/18 text-[#0fa981]'
            : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
        }`}
      >
        <Pin className="w-[17px] h-[17px]" />
      </button>

      <button
        type="button"
        onClick={onToggleHideDrawings}
        title={hideDrawings ? 'Show all drawings' : 'Hide all drawings'}
        aria-label={hideDrawings ? 'Show drawings' : 'Hide drawings'}
        className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
          hideDrawings
            ? 'bg-amber-500/20 text-amber-500'
            : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
        }`}
      >
        {hideDrawings ? <EyeOff className="w-[17px] h-[17px]" /> : <Eye className="w-[17px] h-[17px]" />}
      </button>

      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo drawing (Cmd/Ctrl+Z)"
        aria-label="Undo drawing"
        className="w-8 h-8 flex items-center justify-center rounded-lg text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
      >
        <Undo2 className="w-[17px] h-[17px]" />
      </button>

      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo drawing (Cmd/Ctrl+Shift+Z)"
        aria-label="Redo drawing"
        className="w-8 h-8 flex items-center justify-center rounded-lg text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
      >
        <Redo2 className="w-[17px] h-[17px]" />
      </button>

      <div className="flex-1" />

      <button
        type="button"
        onClick={onClearAll}
        disabled={drawingCount === 0}
        title={drawingCount > 0 ? `Clear ${drawingCount} drawing(s) on ${symbol}` : 'No drawings to clear'}
        aria-label="Clear drawings"
        className="w-8 h-8 flex items-center justify-center rounded-lg text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#e53945]/12 hover:text-[#e53945] disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
      >
        <Trash2 className="w-[17px] h-[17px]" />
      </button>
    </aside>
  );
};
