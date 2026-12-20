import React, { useEffect } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { QuickIndicatorInstance, QuickIndicatorParamValue } from '../types/trading';
import {
  clampIndicatorParam,
  formatIndicatorLabel,
  getIndicatorColor,
  getIndicatorMeta,
  INDICATOR_COLOR_SWATCHES,
  INDICATOR_LINE_WIDTHS,
  type IndicatorFieldDef,
} from '../utils/quickIndicators';

interface IndicatorSettingsModalProps {
  instance: QuickIndicatorInstance;
  onChange: (id: string, patch: Record<string, QuickIndicatorParamValue>) => void;
  onReset: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

export const IndicatorSettingsModal: React.FC<IndicatorSettingsModalProps> = ({
  instance,
  onChange,
  onReset,
  onRemove,
  onClose,
}) => {
  const meta = getIndicatorMeta(instance.type);
  const inputFields = meta.fields.filter((f) => f.section === 'inputs');
  const styleFields = meta.fields.filter((f) => f.section === 'style');
  const label = formatIndicatorLabel(instance);
  const primaryColor = getIndicatorColor(instance);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const updateField = (field: IndicatorFieldDef, raw: QuickIndicatorParamValue) => {
    onChange(instance.id, { [field.key]: clampIndicatorParam(field, raw) });
  };

  const renderInputField = (field: IndicatorFieldDef) => {
    const value = instance.params[field.key] ?? meta.defaultParams[field.key];
    if (field.kind === 'select') {
      return (
        <label key={field.key} className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#7a7a82] dark:text-[#9598a1]">{field.label}</span>
          <select
            value={String(value)}
            onChange={(e) => updateField(field, e.target.value)}
            className="w-36 px-2.5 py-1.5 text-xs rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] focus:outline-none focus:border-[#2962ff] cursor-pointer"
          >
            {field.options?.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      );
    }

    return (
      <label key={field.key} className="flex items-center justify-between gap-3">
        <span className="text-xs text-[#7a7a82] dark:text-[#9598a1]">{field.label}</span>
        <input
          type="number"
          min={field.min}
          max={field.max}
          step={field.step ?? (field.kind === 'float' ? 0.1 : 1)}
          value={Number(value)}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) updateField(field, parsed);
          }}
          className="w-28 px-2.5 py-1.5 text-xs font-mono text-right rounded border border-[#e4e4e7] dark:border-[#323236] bg-[#f4f4f6] dark:bg-[#121212] text-[#121212] dark:text-[#e4e4e7] focus:outline-none focus:border-[#2962ff]"
        />
      </label>
    );
  };

  const renderStyleField = (field: IndicatorFieldDef) => {
    const value = instance.params[field.key] ?? meta.defaultParams[field.key];
    if (field.kind === 'color') {
      const hex = String(value);
      return (
        <div key={field.key} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#7a7a82] dark:text-[#9598a1]">{field.label}</span>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#7a7a82] cursor-pointer">
              <span className="uppercase">{hex}</span>
              <input
                type="color"
                value={hex}
                onChange={(e) => updateField(field, e.target.value)}
                className="w-6 h-6 p-0 border-0 rounded bg-transparent cursor-pointer"
                aria-label={field.label}
              />
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            {INDICATOR_COLOR_SWATCHES.map((swatch) => {
              const active = hex.toLowerCase() === swatch.toLowerCase();
              return (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => updateField(field, swatch)}
                  title={swatch}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                    active
                      ? 'ring-2 ring-offset-1 ring-[#2962ff] dark:ring-offset-[#18181a] scale-110'
                      : 'hover:scale-110'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              );
            })}
          </div>
        </div>
      );
    }

    if (field.kind === 'width') {
      const current = Number(value);
      return (
        <div key={field.key} className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#7a7a82] dark:text-[#9598a1]">{field.label}</span>
          <div className="inline-flex items-center gap-1 p-0.5 rounded bg-[#f4f4f6] dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#323236]">
            {INDICATOR_LINE_WIDTHS.map((w) => {
              const active = Math.abs(current - w) < 0.05;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => updateField(field, w)}
                  className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2962ff] text-white'
                      : 'text-[#7a7a82] hover:text-[#121212] dark:hover:text-white'
                  }`}
                >
                  {w}px
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-lg border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#18181a] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#e4e4e7] dark:border-[#262629]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: primaryColor }}
            />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#121212] dark:text-white truncate">
                {meta.name} Settings
              </h2>
              <p className="text-[11px] font-mono text-[#7a7a82] truncate">{label}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close indicator settings"
            className="p-1 rounded text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#262629] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 py-3.5 space-y-4 max-h-[70vh] overflow-y-auto">
          {inputFields.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                Inputs
              </div>
              <div className="space-y-2.5">{inputFields.map(renderInputField)}</div>
            </div>
          )}

          {styleFields.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-[#e4e4e7] dark:border-[#262629]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#7a7a82]">
                Style
              </div>
              <div className="space-y-3">{styleFields.map(renderStyleField)}</div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[#e4e4e7] dark:border-[#262629] bg-[#f4f4f6] dark:bg-[#141416]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onReset(instance.id)}
              title="Reset to default settings"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#7a7a82] hover:text-[#121212] dark:hover:text-white hover:bg-[#e4e4e7]/60 dark:hover:bg-[#262629] rounded cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onRemove(instance.id);
                onClose();
              }}
              title="Remove indicator from chart"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#e53945] hover:bg-[#e53945]/10 rounded cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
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
      </div>
    </div>
  );
};
