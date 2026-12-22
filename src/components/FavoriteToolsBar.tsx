import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, Plus, RotateCcw, Search, Star, X } from 'lucide-react';
import type { DrawingTool } from '../types/trading';
import { DEFAULT_FAVORITE_TOOLS, DRAWING_TOOL_MAP, TOOL_GROUPS } from './DrawingRail';

const POS_STORAGE_KEY = 'pinebench.favoriteBarPos.v1';

interface BarPosition {
  x: number;
  y: number;
}

function loadSavedPosition(): BarPosition | null {
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y };
    }
    return null;
  } catch {
    return null;
  }
}

interface FavoriteToolsBarProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  activeTool: DrawingTool;
  onSelectTool: (tool: DrawingTool) => void;
  favoriteTools: DrawingTool[];
  onToggleFavoriteTool: (tool: DrawingTool) => void;
  onResetFavoriteTools?: () => void;
  defaultPositionClass?: string;
}

export const FavoriteToolsBar: React.FC<FavoriteToolsBarProps> = ({
  containerRef,
  activeTool,
  onSelectTool,
  favoriteTools,
  onToggleFavoriteTool,
  onResetFavoriteTools,
  defaultPositionClass = 'top-3.5 right-24',
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<BarPosition | null>(() => loadSavedPosition());
  const [dragging, setDragging] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [popoverAlign, setPopoverAlign] = useState<{ vertical: 'down' | 'up'; horizontal: 'right' | 'left' }>({
    vertical: 'down',
    horizontal: 'right',
  });

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const clampPosition = useCallback((x: number, y: number): BarPosition => {
    const container = containerRef.current;
    const bar = barRef.current;
    if (!container || !bar) return { x: Math.max(8, x), y: Math.max(8, y) };
    const maxX = Math.max(8, container.clientWidth - bar.offsetWidth - 8);
    const maxY = Math.max(8, container.clientHeight - bar.offsetHeight - 8);
    return {
      x: Math.min(Math.max(8, Math.round(x)), maxX),
      y: Math.min(Math.max(8, Math.round(y)), maxY),
    };
  }, [containerRef]);

  // Keep custom position clamped inside the chart container on resize or tool count change
  useEffect(() => {
    if (!position) return;
    const reclamp = () => {
      setPosition((prev) => {
        if (!prev) return null;
        const next = clampPosition(prev.x, prev.y);
        return next.x === prev.x && next.y === prev.y ? prev : next;
      });
    };
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      reclamp();
      return;
    }
    const ro = new ResizeObserver(reclamp);
    ro.observe(container);
    reclamp();
    return () => ro.disconnect();
  }, [clampPosition, containerRef, favoriteTools.length, position !== null]);

  // Persist position to localStorage
  useEffect(() => {
    try {
      if (position) {
        window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(position));
      } else {
        window.localStorage.removeItem(POS_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [position]);

  // Determine smart popover orientation when opening picker
  useEffect(() => {
    if (!pickerOpen) return;
    const container = containerRef.current;
    const bar = barRef.current;
    if (container && bar) {
      const cRect = container.getBoundingClientRect();
      const bRect = bar.getBoundingClientRect();
      const centerY = bRect.top - cRect.top + bRect.height / 2;
      const centerX = bRect.left - cRect.left + bRect.width / 2;
      setPopoverAlign({
        vertical: centerY > cRect.height * 0.55 ? 'up' : 'down',
        horizontal: centerX < cRect.width * 0.35 ? 'left' : 'right',
      });
    }
  }, [pickerOpen, containerRef, position]);

  // Close picker on outside click or Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPickerOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const container = containerRef.current;
    const bar = barRef.current;
    if (!container || !bar) return;

    const cRect = container.getBoundingClientRect();
    const bRect = bar.getBoundingClientRect();
    const originX = position ? position.x : bRect.left - cRect.left;
    const originY = position ? position.y : bRect.top - cRect.top;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX,
      originY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setPosition(clampPosition(drag.originX + dx, drag.originY + dy));
  };

  const handleGripPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore release failure
    }
    dragStateRef.current = null;
    setDragging(false);
  };

  const handleResetPosition = () => {
    setPosition(null);
  };

  const resolvedTools = useMemo(
    () =>
      favoriteTools
        .map((id) => DRAWING_TOOL_MAP[id])
        .filter((def): def is NonNullable<typeof def> => Boolean(def && def.id !== 'crosshair')),
    [favoriteTools]
  );

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOL_GROUPS.filter((g) => g.id !== 'cursor')
      .map((g) => ({
        ...g,
        tools: q
          ? g.tools.filter(
              (t) =>
                t.label.toLowerCase().includes(q) ||
                g.label.toLowerCase().includes(q) ||
                t.id.toLowerCase().includes(q)
            )
          : g.tools,
      }))
      .filter((g) => g.tools.length > 0);
  }, [searchQuery]);

  const isDefaultList =
    favoriteTools.length === DEFAULT_FAVORITE_TOOLS.length &&
    DEFAULT_FAVORITE_TOOLS.every((id) => favoriteTools.includes(id));

  return (
    <div
      ref={barRef}
      style={
        position
          ? { left: `${position.x}px`, top: `${position.y}px` }
          : undefined
      }
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className={`flex absolute z-30 items-center gap-0.5 px-1.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#18181b]/95 border border-[#e4e4e7] dark:border-[#2a2a2e] shadow-xl backdrop-blur-sm select-none ${
        position ? '' : defaultPositionClass
      } ${dragging ? 'ring-1 ring-[#0fa981]/50 shadow-2xl' : ''}`}
    >
      {/* Drag Handle (double-click to reset position) */}
      <button
        type="button"
        onPointerDown={handleGripPointerDown}
        onPointerMove={handleGripPointerMove}
        onPointerUp={handleGripPointerUp}
        onPointerCancel={handleGripPointerUp}
        onDoubleClick={handleResetPosition}
        title="Drag to move toolbar (double-click to reset position)"
        aria-label="Move favorite drawing toolbar"
        className={`flex items-center justify-center p-1 rounded-md text-[#a1a1aa] dark:text-[#5c5c66] hover:text-[#52525b] dark:hover:text-[#a1a1aa] touch-none transition-colors shrink-0 ${
          dragging ? 'cursor-grabbing text-[#0fa981]' : 'cursor-grab'
        }`}
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>

      <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#2a2a2e] mr-0.5 shrink-0" />

      {/* Pinned Favorite Tool Buttons */}
      <div className="flex items-center gap-0.5">
        {resolvedTools.length === 0 ? (
          <span className="px-2 text-[11px] text-[#71717a] whitespace-nowrap">Add tools</span>
        ) : (
          resolvedTools.map(({ id, label, icon: Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTool(active ? 'crosshair' : id)}
                title={label}
                aria-label={label}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#0fa981]/18 text-[#0fa981]'
                    : 'text-[#52525b] dark:text-[#b4b4ba] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#27272b]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })
        )}
      </div>

      {/* Add / Customize Tools Button */}
      <div className="w-px h-4 bg-[#e4e4e7] dark:bg-[#2a2a2e] ml-0.5 shrink-0" />
      <button
        type="button"
        onClick={() => setPickerOpen((v) => !v)}
        title="Add or remove drawing tools"
        aria-label="Customize favorite drawing tools"
        aria-expanded={pickerOpen}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
          pickerOpen
            ? 'bg-[#0fa981]/18 text-[#0fa981]'
            : 'text-[#71717a] dark:text-[#8e8e94] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#27272b]'
        }`}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>

      {/* Tool Picker Popover */}
      {pickerOpen && (
        <div
          className={`absolute z-30 w-64 rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#1a1a1d] shadow-2xl overflow-hidden ${
            popoverAlign.vertical === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          } ${popoverAlign.horizontal === 'left' ? 'left-0' : 'right-0'}`}
        >
          {/* Header */}
          <div className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#111113] dark:text-white">
              Quick Drawing Tools
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Close tool picker"
              className="p-0.5 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Search */}
          <div className="px-2.5 py-2 border-b border-[#e4e4e7] dark:border-[#262629]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tools..."
                className="w-full pl-7 pr-2 py-1 text-xs rounded-lg bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] placeholder:text-[#71717a] focus:outline-none focus:border-[#0fa981]"
              />
            </div>
          </div>

          {/* Grouped Tools List */}
          <div className="max-h-64 overflow-y-auto py-1.5">
            {filteredGroups.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[#71717a]">
                No matching tools
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.id} className="mb-1.5 last:mb-0">
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                    {group.label}
                  </div>
                  {group.tools.map((tool) => {
                    const Icon = tool.icon;
                    const isPinned = favoriteTools.includes(tool.id);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => onToggleFavoriteTool(tool.id)}
                        className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                          isPinned
                            ? 'bg-[#0fa981]/10 text-[#111113] dark:text-white'
                            : 'text-[#52525b] dark:text-[#b4b4ba] hover:bg-[#f4f4f6] dark:hover:bg-[#26262a] hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{tool.label}</span>
                        </span>
                        <Star
                          className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                            isPinned ? 'text-amber-400' : 'text-[#a1a1aa] dark:text-[#52525b]'
                          }`}
                          fill={isPinned ? 'currentColor' : 'none'}
                        />
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-3 py-2 border-t border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between gap-2 text-[11px] text-[#71717a]">
            <span className="font-mono">{resolvedTools.length} pinned</span>
            <div className="flex items-center gap-2">
              {position && (
                <button
                  type="button"
                  onClick={handleResetPosition}
                  title="Snap toolbar back to top-right"
                  className="inline-flex items-center gap-1 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset pos</span>
                </button>
              )}
              {onResetFavoriteTools && !isDefaultList && (
                <button
                  type="button"
                  onClick={onResetFavoriteTools}
                  title="Restore default 4 tools"
                  className="hover:text-[#0fa981] transition-colors cursor-pointer"
                >
                  Defaults
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
