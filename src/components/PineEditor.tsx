import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Download,
  FilePlus2,
  LineChart,
  Play,
  Save,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { highlightPineLine } from '../engine/pineSyntax';
import type {
  DiagnosticMessage,
  PineInputDef,
  PineInputOverrides,
} from '../types/trading';

interface PineEditorProps {
  code: string;
  onChange: (next: string) => void;
  onRun: () => void;
  onSave: () => void;
  onNew: () => void;
  onNewIndicator: (overlay: boolean) => void;
  onExport: () => void;
  onImport: (code: string, name: string) => void;
  strategyName: string;
  isDirty: boolean;
  isIndicator?: boolean;
  isBuiltIn?: boolean;
  onDelete?: () => void;
  inputs: PineInputDef[];
  inputOverrides: PineInputOverrides;
  onChangeInputOverride: (varName: string, value: number | boolean | string) => void;
  onResetInputs: () => void;
  diagnostics: DiagnosticMessage[];
  jumpToLine?: { line: number; seq: number } | null;
  pineVersion?: 5 | 6;
}

export const PineEditor: React.FC<PineEditorProps> = ({
  code,
  onChange,
  onRun,
  onSave,
  onNew,
  onNewIndicator,
  onExport,
  onImport,
  strategyName,
  isDirty,
  isIndicator = false,
  isBuiltIn = true,
  onDelete,
  inputs,
  inputOverrides,
  onChangeInputOverride,
  onResetInputs,
  diagnostics,
  jumpToLine,
  pineVersion = 6,
}) => {
  const [showInputs, setShowInputs] = useState(false);
  const [showNewMenu, setShowNewMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cursorLine, setCursorLine] = useState(1);
  const [cursorCol, setCursorCol] = useState(1);

  useEffect(() => {
    setConfirmDelete(false);
  }, [strategyName]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const newMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showNewMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setShowNewMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showNewMenu]);

  const lines = useMemo(() => code.split('\n'), [code]);
  const highlightedLines = useMemo(
    () => lines.map((line) => highlightPineLine(line)),
    [lines]
  );

  const errorLines = useMemo(() => {
    const map = new Map<number, DiagnosticMessage>();
    for (const d of diagnostics) {
      if (d.severity === 'error' && !map.has(d.line)) {
        map.set(d.line, d);
      }
    }
    return map;
  }, [diagnostics]);

  const syncScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  }, []);

  const updateCursorPosition = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const before = ta.value.slice(0, ta.selectionStart);
    const split = before.split('\n');
    setCursorLine(split.length);
    setCursorCol(split[split.length - 1].length + 1);
  }, []);

  useEffect(() => {
    if (!jumpToLine || !textareaRef.current) return;
    const targetLine = Math.max(1, Math.min(lines.length, jumpToLine.line));
    let pos = 0;
    for (let i = 0; i < targetLine - 1; i++) {
      pos += lines[i].length + 1;
    }
    const ta = textareaRef.current;
    ta.focus();
    ta.setSelectionRange(pos, pos + (lines[targetLine - 1]?.length ?? 0));
    ta.scrollTop = Math.max(0, (targetLine - 4) * 20);
    syncScroll();
    setCursorLine(targetLine);
    setCursorCol(1);
  }, [jumpToLine, lines, syncScroll]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;

    // Run backtest on Cmd/Ctrl + Enter
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun();
      return;
    }

    // Save on Cmd/Ctrl + S
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSave();
      return;
    }

    // Tab inserts 4 spaces
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 4;
        updateCursorPosition();
      });
      return;
    }

    // Auto-indent on Enter
    if (e.key === 'Enter') {
      const start = ta.selectionStart;
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(lineStart, start);
      const match = currentLine.match(/^\s*/);
      let indent = match ? match[0] : '';
      const trimmed = currentLine.trim();
      if (
        trimmed.startsWith('if ') ||
        trimmed.startsWith('else') ||
        trimmed.startsWith('for ') ||
        trimmed.endsWith('=>')
      ) {
        indent += '    ';
      }
      if (indent.length > 0) {
        e.preventDefault();
        const end = ta.selectionEnd;
        const next = code.slice(0, start) + '\n' + indent + code.slice(end);
        onChange(next);
        requestAnimationFrame(() => {
          ta.selectionStart = ta.selectionEnd = start + 1 + indent.length;
          updateCursorPosition();
        });
      }
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const cleanName = file.name.replace(/\.(pine|txt|ps)$/i, '');
        onImport(reader.result, cleanName || 'Imported Strategy');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activeOverrideCount = Object.keys(inputOverrides).length;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-[#121212] border-l border-[#e4e4e7] dark:border-[#262629]">
      {/* Editor Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#18181a] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-[#121212] dark:text-[#e4e4e7] truncate max-w-[180px]">
            {strategyName}
          </span>
          <span className="text-[11px] font-mono text-[#7a7a82] whitespace-nowrap shrink-0">
            {isIndicator ? 'Indicator' : 'Strategy'} · Pine v{pineVersion}{isDirty ? ' · Unsaved' : ''}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowInputs((v) => !v)}
            title="Toggle script input parameters"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showInputs
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Inputs ({inputs.length})</span>
          </button>

          <div ref={newMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowNewMenu((v) => !v)}
              title="Create new Pine v6 indicator or strategy"
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showNewMenu
                  ? 'bg-[#2962ff]/15 text-[#2962ff] dark:text-[#5b8cff]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New</span>
              <ChevronDown className="w-3 h-3 opacity-75" />
            </button>

            {showNewMenu && (
              <div className="absolute right-0 top-full mt-1 z-40 w-56 rounded-md border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] shadow-xl py-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewMenu(false);
                    onNewIndicator(true);
                  }}
                  className="w-full px-3 py-2 flex items-start gap-2.5 text-left hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
                >
                  <LineChart className="w-4 h-4 text-[#2962ff] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-[#121212] dark:text-white">
                      New Indicator (Overlay)
                    </div>
                    <div className="text-[10px] text-[#7a7a82]">
                      Plots directly on price candles
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewMenu(false);
                    onNewIndicator(false);
                  }}
                  className="w-full px-3 py-2 flex items-start gap-2.5 text-left hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
                >
                  <Activity className="w-4 h-4 text-[#a855f7] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-[#121212] dark:text-white">
                      New Indicator (Oscillator)
                    </div>
                    <div className="text-[10px] text-[#7a7a82]">
                      Opens in sub-pane below chart
                    </div>
                  </div>
                </button>
                <div className="my-1 border-t border-[#e4e4e7] dark:border-[#262629]" />
                <button
                  type="button"
                  onClick={() => {
                    setShowNewMenu(false);
                    onNew();
                  }}
                  className="w-full px-3 py-2 flex items-start gap-2.5 text-left hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
                >
                  <TrendingUp className="w-4 h-4 text-[#0fa981] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-[#121212] dark:text-white">
                      New Strategy
                    </div>
                    <div className="text-[10px] text-[#7a7a82]">
                      Backtestable entry &amp; exit rules
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import .pine script"
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pine,.txt,.ps"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={onExport}
            title="Export .pine script"
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onSave}
            title="Save strategy (Cmd/Ctrl+S)"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>

          {!isBuiltIn && onDelete && (
            confirmDelete ? (
              <div className="inline-flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete();
                  }}
                  className="px-2 py-1 text-[11px] font-semibold text-white bg-[#e53945] hover:bg-[#d32f3f] rounded cursor-pointer whitespace-nowrap"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-1.5 py-1 text-[11px] text-[#7a7a82] hover:text-[#121212] dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title={`Delete custom ${isIndicator ? 'indicator' : 'strategy'}`}
                aria-label={`Delete custom ${isIndicator ? 'indicator' : 'strategy'}`}
                className="p-1.5 text-slate-500 hover:text-[#e53945] hover:bg-[#e53945]/10 rounded-md transition-colors shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )
          )}

          <button
            type="button"
            onClick={onRun}
            title="Add to chart & run backtest (Cmd/Ctrl+Enter)"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#2962ff] hover:bg-[#1e53e5] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Add to Chart</span>
          </button>
        </div>
      </div>

      {/* Collapsible Inputs Drawer */}
      {showInputs && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c121e] px-3 py-2.5 max-h-56 overflow-y-auto shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Live Input Parameters
            </span>
            {activeOverrideCount > 0 && (
              <button
                type="button"
                onClick={onResetInputs}
                className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Reset to script defaults
              </button>
            )}
          </div>
          {inputs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              Add <code className="font-mono text-sky-600 dark:text-sky-400">input.int()</code> or{' '}
              <code className="font-mono text-sky-600 dark:text-sky-400">input.float()</code> calls
              to expose interactive parameters here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {inputs.map((inp) => {
                const value =
                  inputOverrides[inp.varName] !== undefined
                    ? inputOverrides[inp.varName]
                    : inp.defaultValue;

                if (inp.type === 'bool') {
                  return (
                    <label
                      key={inp.varName}
                      className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 py-1 cursor-pointer"
                    >
                      <span className="truncate">{inp.title}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(value)}
                        onChange={(e) => onChangeInputOverride(inp.varName, e.target.checked)}
                        className="accent-sky-600 w-4 h-4 rounded cursor-pointer"
                      />
                    </label>
                  );
                }

                if (inp.type === 'source' || (inp.type === 'string' && inp.options)) {
                  const opts = inp.options ?? ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'];
                  return (
                    <label
                      key={inp.varName}
                      className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate">{inp.title}</span>
                      <select
                        value={String(value)}
                        onChange={(e) => onChangeInputOverride(inp.varName, e.target.value)}
                        className="bg-white dark:bg-[#131c2c] border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                      >
                        {opts.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }

                if (inp.type === 'string') {
                  return (
                    <label
                      key={inp.varName}
                      className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate">{inp.title}</span>
                      <input
                        type="text"
                        value={String(value)}
                        onChange={(e) => onChangeInputOverride(inp.varName, e.target.value)}
                        className="w-28 bg-white dark:bg-[#131c2c] border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                      />
                    </label>
                  );
                }

                return (
                  <label
                    key={inp.varName}
                    className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span className="truncate">{inp.title}</span>
                    <input
                      type="number"
                      value={Number(value)}
                      min={inp.minval}
                      max={inp.maxval}
                      step={inp.step ?? (inp.type === 'int' ? 1 : 0.1)}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (Number.isFinite(raw)) {
                          onChangeInputOverride(
                            inp.varName,
                            inp.type === 'int' ? Math.round(raw) : raw
                          );
                        }
                      }}
                      className="w-20 text-right tabular-nums bg-white dark:bg-[#131c2c] border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Layered Syntax-Highlighted Editor Area */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden bg-white dark:bg-[#121212]">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="select-none overflow-hidden py-3 pl-2 pr-2.5 text-right font-mono text-[12px] leading-[20px] text-[#9598a1] dark:text-[#4c525e] bg-[#f4f4f6] dark:bg-[#121212] border-r border-[#e4e4e7] dark:border-[#262629] shrink-0 min-w-[44px] tabular-nums"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const err = errorLines.get(lineNum);
            return (
              <div
                key={lineNum}
                title={err?.message}
                className={
                  err
                    ? 'text-rose-500 font-semibold bg-rose-500/15 -mx-2 px-2 rounded-xs'
                    : lineNum === cursorLine
                      ? 'text-slate-700 dark:text-slate-300'
                      : ''
                }
              >
                {lineNum}
              </div>
            );
          })}
        </div>

        {/* Highlighted Pre + Transparent Textarea */}
        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pine-editor-layer absolute inset-0 m-0 overflow-hidden pointer-events-none text-slate-800 dark:text-slate-200"
          >
            {highlightedLines.map((html, idx) => {
              const lineNum = idx + 1;
              const hasErr = errorLines.has(lineNum);
              return (
                <div
                  key={lineNum}
                  className={hasErr ? 'bg-rose-500/10 -mx-4 px-4' : undefined}
                  dangerouslySetInnerHTML={{ __html: html || '&nbsp;' }}
                />
              );
            })}
          </pre>

          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => {
              onChange(e.target.value);
              updateCursorPosition();
            }}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            onClick={updateCursorPosition}
            onKeyUp={updateCursorPosition}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="Pine Script strategy code editor"
            className="pine-editor-layer absolute inset-0 w-full h-full m-0 resize-none bg-transparent text-transparent caret-sky-600 dark:caret-sky-400 focus:outline-none overflow-auto selection:bg-sky-500/25"
          />
        </div>
      </div>

      {/* Inline Error Banner or Subtle Footer */}
      {errorLines.size > 0 ? (() => {
        const firstErr = Array.from(errorLines.values())[0];
        const errLineText = lines[Math.max(0, firstErr.line - 1)] ?? '';
        const jumpToError = () => {
          const ta = textareaRef.current;
          if (!ta) return;
          const targetLine = Math.max(1, Math.min(lines.length, firstErr.line));
          let pos = 0;
          for (let i = 0; i < targetLine - 1; i++) pos += lines[i].length + 1;
          ta.focus();
          ta.setSelectionRange(pos, pos + (lines[targetLine - 1]?.length ?? 0));
          ta.scrollTop = Math.max(0, (targetLine - 4) * 20);
          syncScroll();
          setCursorLine(targetLine);
          setCursorCol(1);
        };
        return (
          <div className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/50 border-t border-rose-200 dark:border-rose-900/70 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={jumpToError}
              title="Click to jump to error line"
              className="truncate font-mono text-left hover:underline cursor-pointer"
            >
              Line {firstErr.line}: {firstErr.message}
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  `Line ${firstErr.line}: ${firstErr.message}\n${errLineText}`
                );
              }}
              className="px-2 py-0.5 text-[10px] font-medium rounded border border-rose-300/70 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Copy error
            </button>
          </div>
        );
      })() : (
        <div className="px-3 py-1 bg-[#f4f4f6] dark:bg-[#18181a] border-t border-[#e4e4e7] dark:border-[#262629] flex items-center justify-between text-[11px] text-[#7a7a82] font-mono tabular-nums shrink-0">
          <span>
            Ln {cursorLine}, Col {cursorCol}
          </span>
          <span>Cmd/Ctrl+Enter to run</span>
        </div>
      )}
    </div>
  );
};
