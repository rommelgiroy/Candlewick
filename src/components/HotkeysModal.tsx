import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface HotkeysModalProps {
  hotkeysEnabled: boolean;
  onToggleHotkeys: () => void;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string; label: string; desc: string }>;
}> = [
  {
    title: 'Paper Execution',
    items: [
      { keys: 'Shift + B', label: 'Market Buy', desc: 'Open or add long position using risk/default size' },
      { keys: 'Shift + S', label: 'Market Sell', desc: 'Open or add short position using risk/default size' },
      { keys: 'Shift + F', label: 'Flatten Active', desc: 'Close open paper position on current symbol' },
      { keys: 'Shift + E', label: 'Move to Breakeven', desc: 'Snap stop-loss to fee-offset breakeven' },
      { keys: 'Shift + 1', label: 'Scale Out 25%', desc: 'Partially close 25% of active position' },
      { keys: 'Shift + 2', label: 'Scale Out 50%', desc: 'Partially close 50% of active position' },
      { keys: 'Shift + 3', label: 'Scale Out 75%', desc: 'Partially close 75% of active position' },
    ],
  },
  {
    title: 'Navigation & Workbench',
    items: [
      { keys: '?', label: 'Shortcut Guide', desc: 'Open or close this keyboard shortcuts sheet' },
      { keys: 'Ctrl + K', label: 'Symbol Search', desc: 'Jump across Crypto, Forex, Futures, and Equities' },
      { keys: 'Esc', label: 'Close / Cancel', desc: 'Dismiss active modal or exit drawing tool' },
    ],
  },
];

export const HotkeysModal: React.FC<HotkeysModalProps> = ({
  hotkeysEnabled,
  onToggleHotkeys,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#0fa981]" />
            <h2 className="text-sm font-semibold text-[#111113] dark:text-white">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts guide"
            className="p-1 rounded text-[#7a7a82] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f8f8fa] dark:bg-[#141416]">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#111113] dark:text-[#e4e4e7]">
              Trading Hotkeys Active
            </div>
            <div className="text-[11px] text-[#7a7a82]">
              Automatically paused while typing inside inputs or the Pine Editor
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={hotkeysEnabled}
            onClick={onToggleHotkeys}
            className={`relative w-9 h-5 rounded-full transition-colors shrink-0 cursor-pointer ${
              hotkeysEnabled ? 'bg-[#0fa981]' : 'bg-[#cbd5e1] dark:bg-[#323236]'
            }`}
          >
            <span
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                hotkeysEnabled ? 'left-4.5' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div className="px-4 py-4 max-h-[60vh] overflow-y-auto space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <div className="text-xs font-semibold text-[#52525b] dark:text-[#a1a1aa]">
                {group.title}
              </div>
              <div className="divide-y divide-[#e4e4e7]/70 dark:divide-[#262629] border border-[#e4e4e7] dark:border-[#262629] rounded-md overflow-hidden">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs bg-white dark:bg-[#141416]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#111113] dark:text-[#e4e4e7]">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-[#7a7a82] truncate">{item.desc}</div>
                    </div>
                    <kbd className="px-2 py-0.5 text-[11px] font-mono rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#1f1f23] text-[#111113] dark:text-[#e4e4e7] whitespace-nowrap shrink-0">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end px-4 py-3 border-t border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#141416]">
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
