import React, { useEffect, useRef, useState } from 'react';
import {
  AlignJustify,
  ArrowDownRight,
  ArrowUpRight,
  Brush,
  CalendarRange,
  Circle,
  CornerUpRight,
  Crosshair,
  Eye,
  EyeOff,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Highlighter,
  Magnet,
  Minus,
  MoveDiagonal,
  MoveRight,
  MoveUpRight,
  MoveVertical,
  Pin,
  Plus,
  Redo2,
  Ruler,
  SeparatorVertical,
  Square,
  Tag,
  Trash2,
  TrendingUp,
  Triangle,
  Type,
  Undo2,
  Waypoints,
} from 'lucide-react';
import type { DrawingTool } from '../types/trading';

interface ToolDef {
  id: DrawingTool;
  label: string;
  hint?: string;
  icon: React.FC<{ className?: string }>;
}

interface ToolGroup {
  id: string;
  label: string;
  tools: ToolDef[];
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'cursor',
    label: 'Cursors',
    tools: [
      { id: 'crosshair', label: 'Crosshair / Select', hint: 'Esc', icon: Crosshair },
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
      className="relative w-[44px] shrink-0 border-r border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] flex flex-col items-center py-1.5 gap-1 select-none z-20"
    >
      {/* 6 Grouped TradingView Tool Icons */}
      {TOOL_GROUPS.map((group) => {
        const selectedToolId = groupSelection[group.id] ?? group.tools[0].id;
        const toolDef = group.tools.find((t) => t.id === selectedToolId) ?? group.tools[0];
        const Icon = toolDef.icon;
        const isGroupActive = group.tools.some((t) => t.id === activeTool);
        const hasMultiple = group.tools.length > 1;
        const isOpen = openGroupId === group.id;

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
              className={`relative w-8 h-8 flex items-center justify-center rounded transition-colors cursor-pointer ${
                isGroupActive || isOpen
                  ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                  : 'text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
              }`}
            >
              <Icon className="w-4 h-4" />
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
          className="absolute left-full ml-1.5 z-50 w-52 rounded-lg border border-[#e0e3eb] dark:border-[#2a2e39] bg-white dark:bg-[#1e222d] shadow-2xl py-1.5"
        >
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
            {openGroup.label}
          </div>
          {openGroup.tools.map((tool) => {
            const Icon = tool.icon;
            const selected = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  setGroupSelection((prev) => ({ ...prev, [openGroup.id]: tool.id }));
                  onSelectTool(tool.id);
                  setOpenGroupId(null);
                }}
                className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff] font-medium'
                    : 'text-[#131722] dark:text-[#d1d4dc] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tool.label}</span>
                </span>
                {tool.hint && (
                  <span className="text-[10px] font-mono text-[#787b86]">{tool.hint}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="w-5 h-px bg-[#e0e3eb] dark:bg-[#2a2e39] my-1 shrink-0" />

      {/* Utility Controls: Magnet, Stay-in-Drawing, Hide/Show, Undo, Redo, Clear */}
      <button
        type="button"
        onClick={onToggleMagnet}
        title="Magnet Mode: snap drawings to candle OHLC (or hold Ctrl/Cmd)"
        aria-label="Toggle magnet snap mode"
        className={`w-8 h-8 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
          magnetMode
            ? 'bg-[#2962ff]/20 text-[#2962ff] dark:text-[#5b8cff]'
            : 'text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
        }`}
      >
        <Magnet className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToggleStayInDrawingMode}
        title="Stay in Drawing Mode"
        aria-label="Toggle stay in drawing mode"
        className={`w-8 h-8 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
          stayInDrawingMode
            ? 'bg-[#2962ff]/20 text-[#2962ff] dark:text-[#5b8cff]'
            : 'text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
        }`}
      >
        <Pin className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToggleHideDrawings}
        title={hideDrawings ? 'Show all drawings' : 'Hide all drawings'}
        aria-label={hideDrawings ? 'Show drawings' : 'Hide drawings'}
        className={`w-8 h-8 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
          hideDrawings
            ? 'bg-amber-500/20 text-amber-500'
            : 'text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc]'
        }`}
      >
        {hideDrawings ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo drawing (Cmd/Ctrl+Z)"
        aria-label="Undo drawing"
        className="w-8 h-8 flex items-center justify-center rounded text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
      >
        <Undo2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo drawing (Cmd/Ctrl+Shift+Z)"
        aria-label="Redo drawing"
        className="w-8 h-8 flex items-center justify-center rounded text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#131722] dark:hover:text-[#d1d4dc] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
      >
        <Redo2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onClearAll}
        disabled={drawingCount === 0}
        title={drawingCount > 0 ? `Clear ${drawingCount} drawing(s) on ${symbol}` : 'No drawings to clear'}
        aria-label="Clear drawings"
        className="w-8 h-8 flex items-center justify-center rounded text-[#787b86] hover:bg-[#f0f3fa] dark:hover:bg-[#2a2e39] hover:text-[#f23645] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </aside>
  );
};
