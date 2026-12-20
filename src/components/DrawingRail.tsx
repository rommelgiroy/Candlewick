import React, { useEffect, useRef, useState } from 'react';
import {
  AlignJustify,
  Brush,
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

const TvIcon: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {children}
  </svg>
);

const IconLongPos: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M5 7h18M5 14h18M5 21h18" />
    <circle cx="5" cy="7" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="5" cy="21" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <path d="M12.5 9.5v4h3" strokeWidth="1.4" />
  </TvIcon>
);

const IconShortPos: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M5 7h18M5 14h18M5 21h18" />
    <circle cx="5" cy="7" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="5" cy="21" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <path d="M15.4 16.5c0-.8-.7-1.1-1.4-1.1s-1.4.3-1.4 1c0 1.4 2.8.8 2.8 2.2 0 .7-.6 1.1-1.4 1.1s-1.4-.3-1.4-1" strokeWidth="1.3" />
  </TvIcon>
);

const IconPosForecast: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M7 7v14M14 6v16M21 7v8" />
    <rect x="5.2" y="10" width="3.6" height="7" rx="0.6" />
    <rect x="12.2" y="9" width="3.6" height="8" rx="0.6" />
    <path d="M19 14l2 2.5 2-2.5" />
    <circle cx="21" cy="20" r="1.2" fill="currentColor" />
  </TvIcon>
);

const IconBarsPattern: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M6 9v11M11 6v16M16 9v11M21 7v12" />
    <rect x="4.5" y="12" width="3" height="5" rx="0.5" />
    <rect x="9.5" y="10" width="3" height="7" rx="0.5" />
    <rect x="14.5" y="12" width="3" height="5" rx="0.5" />
    <rect x="19.5" y="10" width="3" height="6" rx="0.5" />
  </TvIcon>
);

const IconGhostFeed: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <circle cx="5" cy="19" r="1.8" />
    <circle cx="23" cy="9" r="1.8" />
    <path d="M6.5 18L21.5 10" strokeWidth="1.2" strokeDasharray="2 2" />
    <path d="M9 12v8M14 9v10M19 7v9" />
    <rect x="7.6" y="14" width="2.8" height="4" rx="0.4" />
    <rect x="12.6" y="11" width="2.8" height="5" rx="0.4" />
    <rect x="17.6" y="9" width="2.8" height="4.5" rx="0.4" />
  </TvIcon>
);

const IconSector: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M7 21V7a14 14 0 0 1 14 14H7z" />
    <circle cx="7" cy="7" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="7" cy="21" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="21" cy="21" r="1.8" fill="currentColor" fillOpacity="0.15" />
  </TvIcon>
);

const IconAvwap: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M9 6v16M15 8v12M20 5v15" />
    <rect x="7.2" y="10" width="3.6" height="7" rx="0.5" />
    <rect x="13.2" y="11" width="3.6" height="5.5" rx="0.5" />
    <path d="M4.5 21C9 17 15 13 23.5 9" strokeWidth="1.6" />
    <circle cx="4.5" cy="21" r="1.6" fill="currentColor" fillOpacity="0.2" />
  </TvIcon>
);

const IconFrvp: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M7 5v18M22 6v17" />
    <circle cx="7" cy="22" r="1.6" fill="currentColor" fillOpacity="0.15" />
    <circle cx="22" cy="6" r="1.6" fill="currentColor" fillOpacity="0.15" />
    <path d="M7 9h6v3H7zM7 12h9v3H7zM7 15h4v3H7z" />
  </TvIcon>
);

const IconAvp: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M22 5v18" />
    <path d="M16 9h6v3h-6zM13 12h9v3h-9zM17 15h5v3h-5z" />
    <path d="M7 14h6" />
    <circle cx="6" cy="14" r="1.8" fill="currentColor" fillOpacity="0.15" />
  </TvIcon>
);

const IconPriceRange: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M6 7h15M6 21h15M13.5 20V8.5" />
    <path d="M10.5 11.5l3-3 3 3" />
    <circle cx="21" cy="7" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="6" cy="21" r="1.8" fill="currentColor" fillOpacity="0.15" />
  </TvIcon>
);

const IconDateRange: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <path d="M6 6v15M22 6v15M7 14h13.5" />
    <path d="M17.5 11l3 3-3 3" />
    <circle cx="6" cy="21" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="22" cy="7" r="1.8" fill="currentColor" fillOpacity="0.15" />
  </TvIcon>
);

const IconDatePriceRange: React.FC<{ className?: string }> = ({ className }) => (
  <TvIcon className={className}>
    <rect x="6" y="7" width="15" height="15" rx="0.8" />
    <path d="M13.5 21V9M11 11.5l2.5-2.5 2.5 2.5" />
    <path d="M7 14.5h12.5M17 12l2.5 2.5L17 17" />
    <circle cx="21" cy="7" r="1.8" fill="currentColor" fillOpacity="0.15" />
    <circle cx="6" cy="22" r="1.8" fill="currentColor" fillOpacity="0.15" />
  </TvIcon>
);

export interface ToolDef {
  id: DrawingTool;
  label: string;
  hint?: string;
  section?: string;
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
    label: 'Forecasting & Measurement',
    tools: [
      { id: 'longpos', label: 'Long position', section: 'FORECASTING', icon: IconLongPos },
      { id: 'shortpos', label: 'Short position', section: 'FORECASTING', icon: IconShortPos },
      { id: 'posforecast', label: 'Position forecast', section: 'FORECASTING', icon: IconPosForecast },
      { id: 'barspattern', label: 'Bars pattern', section: 'FORECASTING', icon: IconBarsPattern },
      { id: 'ghostfeed', label: 'Ghost feed', section: 'FORECASTING', icon: IconGhostFeed },
      { id: 'sector', label: 'Sector', hint: '3-click', section: 'FORECASTING', icon: IconSector },
      { id: 'avwap', label: 'Anchored VWAP', section: 'VOLUME-BASED', icon: IconAvwap },
      { id: 'frvp', label: 'Fixed range volume profile', section: 'VOLUME-BASED', icon: IconFrvp },
      { id: 'avp', label: 'Anchored volume profile', section: 'VOLUME-BASED', icon: IconAvp },
      { id: 'pricerange', label: 'Price range', section: 'MEASURERS', icon: IconPriceRange },
      { id: 'daterange', label: 'Date range', section: 'MEASURERS', icon: IconDateRange },
      { id: 'datepricerange', label: 'Date and price range', section: 'MEASURERS', icon: IconDatePriceRange },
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
  {
    id: 'measure',
    label: 'Measure',
    tools: [
      { id: 'measure', label: 'Measure Ruler', icon: Ruler },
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
  showFavoriteBar?: boolean;
  onToggleShowFavoriteBar?: () => void;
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
  showFavoriteBar = true,
  onToggleShowFavoriteBar,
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
      const group = TOOL_GROUPS.find((g) => g.id === groupId);
      const sectionCount = group
        ? new Set(group.tools.map((t) => t.section).filter(Boolean)).size
        : 0;
      const estimatedHeight = Math.min(
        window.innerHeight - 100,
        (group?.tools.length ?? 4) * 34 + Math.max(1, sectionCount) * 28 + 24
      );
      setFlyoutTop(
        Math.max(4, Math.min(Math.max(4, railRect.height - estimatedHeight), btnRect.top - railRect.top))
      );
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
          className="absolute left-full ml-2 z-50 w-60 max-h-[calc(100vh-96px)] overflow-y-auto rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl py-1.5"
        >
          {!openGroup.tools.some((t) => t.section) && (
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
              {openGroup.label}
            </div>
          )}
          {openGroup.tools.map((tool, idx) => {
            const Icon = tool.icon;
            const selected = activeTool === tool.id;
            const isFav = favoriteTools.includes(tool.id);
            const canFavorite = tool.id !== 'crosshair' && Boolean(onToggleFavoriteTool);
            const prevSection = idx > 0 ? openGroup.tools[idx - 1].section : undefined;
            const showSectionHeader = Boolean(tool.section && tool.section !== prevSection);
            return (
              <React.Fragment key={tool.id}>
                {showSectionHeader && (
                  <>
                    {idx > 0 && (
                      <div className="my-1.5 mx-2.5 h-px bg-[#e4e4e7] dark:bg-[#2c2c30]" />
                    )}
                    <div className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                      {tool.section}
                    </div>
                  </>
                )}
                <div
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
                      <Icon className="w-[18px] h-[18px] shrink-0" />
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
              </React.Fragment>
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

      {onToggleShowFavoriteBar && (
        <>
          <div className="w-5 h-px bg-[#e4e4e7] dark:bg-[#262629] my-0.5 shrink-0" />
          <button
            type="button"
            onClick={onToggleShowFavoriteBar}
            title={
              showFavoriteBar
                ? 'Hide Favorite Drawing Tools Toolbar'
                : 'Show Favorite Drawing Tools Toolbar'
            }
            aria-label={
              showFavoriteBar
                ? 'Hide Favorite Drawing Tools Toolbar'
                : 'Show Favorite Drawing Tools Toolbar'
            }
            aria-pressed={showFavoriteBar}
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
              showFavoriteBar
                ? 'text-amber-500 hover:bg-amber-500/12'
                : 'text-[#71717a] dark:text-[#9a9aa0] hover:bg-[#f4f4f6] dark:hover:bg-[#222226] hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            <Star
              className="w-[17px] h-[17px]"
              fill={showFavoriteBar ? 'currentColor' : 'none'}
            />
          </button>
        </>
      )}
    </aside>
  );
};
