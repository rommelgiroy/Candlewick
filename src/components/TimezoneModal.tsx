import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Globe, Search, X } from 'lucide-react';
import {
  TIMEZONES,
  formatTimezoneShort,
  getTimezoneOffsetLabel,
  type TimezoneItem,
} from '../utils/timezone';

interface TimezoneModalProps {
  activeTimezone: string;
  onSelectTimezone: (timezoneId: string) => void;
  onClose: () => void;
}

export const TimezoneModal: React.FC<TimezoneModalProps> = ({
  activeTimezone,
  onSelectTimezone,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [now, setNow] = useState<Date>(() => new Date());

  // Keep live time previews up to date
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Detected browser local timezone
  const localTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const enrichedTimezones = useMemo(() => {
    return TIMEZONES.map((tz) => ({
      ...tz,
      offset: getTimezoneOffsetLabel(tz.id, now),
      timePreview: formatTimezoneShort(now, tz.id),
    }));
  }, [now]);

  const filteredTimezones = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrichedTimezones;
    return enrichedTimezones.filter(
      (tz) =>
        tz.label.toLowerCase().includes(q) ||
        tz.id.toLowerCase().includes(q) ||
        tz.region.toLowerCase().includes(q) ||
        tz.offset.toLowerCase().includes(q)
    );
  }, [enrichedTimezones, search]);

  const groupedTimezones = useMemo(() => {
    const groups: Record<string, typeof filteredTimezones> = {};
    for (const item of filteredTimezones) {
      if (!groups[item.region]) {
        groups[item.region] = [];
      }
      groups[item.region].push(item);
    }
    return groups;
  }, [filteredTimezones]);

  const handleSelect = (tzId: string) => {
    onSelectTimezone(tzId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[#e4e4e7] dark:border-[#2c2c30] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0fa981]" />
            <h2 className="text-sm font-semibold text-[#111113] dark:text-white">
              Chart Time Zone
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-2.5 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#71717a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city, region, or offset (e.g. New York, Tokyo, UTC+8)..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#2a2a2e] text-[#111113] dark:text-[#e4e4e7] placeholder:text-[#71717a] focus:outline-none focus:border-[#0fa981]"
            />
          </div>

          {/* Quick presets */}
          <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar text-[11px]">
            <button
              type="button"
              onClick={() => handleSelect('UTC')}
              className={`px-2 py-0.5 rounded-md font-mono transition-colors cursor-pointer shrink-0 ${
                activeTimezone === 'UTC'
                  ? 'bg-[#0fa981] text-white font-semibold'
                  : 'bg-[#f4f4f6] dark:bg-[#222226] text-[#71717a] hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              UTC (Default)
            </button>
            {localTz !== 'UTC' && (
              <button
                type="button"
                onClick={() => handleSelect(localTz)}
                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                  activeTimezone === localTz
                    ? 'bg-[#0fa981] text-white font-semibold'
                    : 'bg-[#f4f4f6] dark:bg-[#222226] text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                My Local Time ({localTz.split('/').pop()?.replace(/_/g, ' ')})
              </button>
            )}
            {['America/New_York', 'Europe/London', 'Asia/Tokyo', 'Asia/Singapore'].map((id) => {
              const item = TIMEZONES.find((t) => t.id === id);
              if (!item) return null;
              const shortName = item.label.split(' ')[0];
              const isSel = activeTimezone === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelect(id)}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                    isSel
                      ? 'bg-[#0fa981] text-white font-semibold'
                      : 'bg-[#f4f4f6] dark:bg-[#222226] text-[#71717a] hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {shortName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable List */}
        <div className="flex-1 overflow-y-auto px-2 py-2 divide-y divide-[#e4e4e7]/60 dark:divide-[#262629]/60">
          {Object.keys(groupedTimezones).length === 0 ? (
            <div className="py-12 text-center text-xs text-[#71717a]">
              No time zones matching &ldquo;{search}&rdquo;
            </div>
          ) : (
            Object.entries(groupedTimezones).map(([region, items]) => (
              <div key={region} className="py-1.5 first:pt-0 last:pb-0">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717a]">
                  {region}
                </div>
                <div className="space-y-0.5">
                  {items.map((tz) => {
                    const isSelected = activeTimezone === tz.id;
                    return (
                      <button
                        key={tz.id}
                        type="button"
                        onClick={() => handleSelect(tz.id)}
                        className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-xs text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0fa981]/15 text-[#0fa981] font-medium'
                            : 'text-[#111113] dark:text-[#e4e4e7] hover:bg-[#f4f4f6] dark:hover:bg-[#222226]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                              isSelected ? 'text-[#0fa981]' : 'text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                          <span className="truncate">{tz.label}</span>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px]">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] ${
                              isSelected
                                ? 'bg-[#0fa981]/25 text-[#0fa981]'
                                : 'bg-[#f4f4f6] dark:bg-[#26262a] text-[#71717a] dark:text-[#9a9aa0]'
                            }`}
                          >
                            {tz.offset}
                          </span>
                          <span className="flex items-center gap-1 text-[#71717a] dark:text-[#a1a1aa] min-w-[42px] justify-end">
                            <Clock className="w-3 h-3 shrink-0" />
                            {tz.timePreview}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[#e4e4e7] dark:border-[#262629] bg-[#f8f8fa] dark:bg-[#141416] flex items-center justify-between text-xs text-[#71717a]">
          <span>
            Active:{' '}
            <strong className="text-[#111113] dark:text-white font-mono">
              {activeTimezone} ({getTimezoneOffsetLabel(activeTimezone, now)})
            </strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 text-xs font-medium rounded-lg bg-[#2962ff] text-white hover:bg-[#1e53e5] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
