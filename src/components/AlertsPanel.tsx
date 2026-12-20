import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  Pause,
  Play,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AlertCondition,
  AlertKind,
  AlertLogEntry,
  AlertRule,
  AlertTriggerMode,
  ChartDrawing,
  PlotSeries,
  Timeframe,
} from '../types/trading';
import {
  ALERT_CONDITION_LABELS,
  getDrawingAlertPrice,
  getDrawingDisplayName,
  playAlertChime,
} from '../utils/alertEngine';

export interface AlertDraftPrefill {
  kind: AlertKind;
  symbol: string;
  targetValue: number;
  drawingId?: string;
  drawingLabel?: string;
}

interface AlertsPanelProps {
  symbol: string;
  interval: Timeframe;
  currentPrice: number;
  drawings: ChartDrawing[];
  plots: PlotSeries[];
  alerts: AlertRule[];
  logs: AlertLogEntry[];
  prefill?: AlertDraftPrefill | null;
  onClearPrefill?: () => void;
  onCreateAlert: (rule: AlertRule) => void;
  onToggleAlertEnabled: (id: string) => void;
  onDeleteAlert: (id: string) => void;
  onAcknowledgeLogs: () => void;
  onClearLogs: () => void;
  onJumpToSymbol?: (symbol: string) => void;
  onClose: () => void;
}

export const AlertsPanel: React.FC<AlertsPanelProps> = ({
  symbol,
  interval,
  currentPrice,
  drawings,
  plots,
  alerts,
  logs,
  prefill,
  onClearPrefill,
  onCreateAlert,
  onToggleAlertEnabled,
  onDeleteAlert,
  onAcknowledgeLogs,
  onClearLogs,
  onJumpToSymbol,
  onClose,
}) => {
  const [tab, setTab] = useState<'active' | 'log'>('active');
  const [creating, setCreating] = useState(false);

  const [kind, setKind] = useState<AlertKind>('price');
  const [condition, setCondition] = useState<AlertCondition>('cross');
  const [targetValue, setTargetValue] = useState<string>(() =>
    currentPrice > 0 ? currentPrice.toFixed(currentPrice >= 100 ? 2 : 4) : ''
  );
  const [drawingId, setDrawingId] = useState<string>('');
  const [sourcePlotId, setSourcePlotId] = useState<string>('__close__');
  const [targetPlotId, setTargetPlotId] = useState<string>('');
  const [triggerMode, setTriggerMode] = useState<AlertTriggerMode>('once');
  const [cooldownSec, setCooldownSec] = useState<string>('60');
  const [sound, setSound] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const alertableDrawings = useMemo(
    () =>
      drawings.filter(
        (d) =>
          d.type === 'hline' ||
          d.type === 'hray' ||
          d.type === 'crossline' ||
          d.type === 'pricelabel' ||
          d.type === 'trendline' ||
          d.type === 'ray' ||
          d.type === 'extline'
      ),
    [drawings]
  );

  // Sync incoming prefill (e.g. clicking bell on a Horizontal Line / Trendline)
  useEffect(() => {
    if (!prefill) return;
    setTab('active');
    setCreating(true);
    setKind(prefill.kind);
    setCondition('cross');
    setTargetValue(prefill.targetValue.toFixed(prefill.targetValue >= 100 ? 2 : 4));
    if (prefill.drawingId) {
      setDrawingId(prefill.drawingId);
      setMessage(`${prefill.symbol} crossed ${prefill.drawingLabel ?? 'level'}`);
    } else {
      setMessage('');
    }
    setError(null);
    onClearPrefill?.();
  }, [prefill, onClearPrefill]);

  // Keep targetValue synced when user clicks "+ New Alert"
  const openNewForm = () => {
    setKind('price');
    setCondition('cross');
    setTargetValue(currentPrice > 0 ? currentPrice.toFixed(currentPrice >= 100 ? 2 : 4) : '');
    setDrawingId(alertableDrawings[0]?.id ?? '');
    setSourcePlotId(plots[0]?.id ?? '__close__');
    setTargetPlotId('');
    setMessage('');
    setError(null);
    setCreating(true);
    setTab('active');
  };

  const unreadCount = logs.filter((l) => !l.acknowledged).length;

  const handleRequestNotifications = () => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const numTarget = parseFloat(targetValue);
    if (kind === 'price' && (!Number.isFinite(numTarget) || numTarget <= 0)) {
      setError('Enter a valid target price.');
      return;
    }
    if (kind === 'drawing' && !drawingId) {
      setError('Select a line drawing on the chart.');
      return;
    }
    if (kind === 'indicator' && !targetPlotId && !Number.isFinite(numTarget)) {
      setError('Choose a target plot or enter a numeric threshold.');
      return;
    }

    const selectedDrawing = alertableDrawings.find((d) => d.id === drawingId);
    const sourcePlot = plots.find((p) => p.id === sourcePlotId);
    const targetPlot = plots.find((p) => p.id === targetPlotId);

    const resolvedTarget =
      kind === 'drawing' && selectedDrawing
        ? getDrawingAlertPrice(selectedDrawing, 99999) ?? numTarget
        : Number.isFinite(numTarget)
          ? numTarget
          : currentPrice;

    const rule: AlertRule = {
      id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol,
      interval,
      kind,
      condition,
      targetValue: resolvedTarget,
      drawingId: kind === 'drawing' ? drawingId : undefined,
      drawingLabel: kind === 'drawing' && selectedDrawing ? getDrawingDisplayName(selectedDrawing) : undefined,
      sourcePlotId: kind === 'indicator' ? sourcePlotId : undefined,
      sourcePlotLabel:
        kind === 'indicator'
          ? sourcePlotId === '__close__'
            ? 'Close Price'
            : sourcePlot?.title ?? 'Indicator'
          : undefined,
      targetPlotId: kind === 'indicator' && targetPlotId ? targetPlotId : undefined,
      targetPlotLabel: kind === 'indicator' && targetPlot ? targetPlot.title : undefined,
      triggerMode,
      cooldownSec: Math.max(5, parseInt(cooldownSec, 10) || 60),
      sound,
      message: message.trim(),
      enabled: true,
      createdAt: Date.now(),
    };

    onCreateAlert(rule);
    setCreating(false);
    setMessage('');
  };

  return (
    <aside className="w-72 shrink-0 border-l border-[#e4e4e7] dark:border-[#242427] bg-white dark:bg-[#141416] flex flex-col min-h-0 select-none">
      {/* Header */}
      <div className="h-10 px-3 border-b border-[#e4e4e7] dark:border-[#242427] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bell className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="text-xs font-semibold text-[#111113] dark:text-white">Alerts</span>
          <span className="text-[11px] font-mono text-[#71717a]">
            · {alerts.filter((a) => a.enabled).length} active
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              playAlertChime();
              handleRequestNotifications();
            }}
            title="Test alert chime"
            className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={openNewForm}
            title="Create new alert"
            aria-label="Create new alert"
            className="p-1 rounded text-[#0fa981] hover:bg-[#0fa981]/12 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Alerts"
            className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white hover:bg-[#f4f4f6] dark:hover:bg-[#222226] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="px-2.5 py-2 border-b border-[#e4e4e7] dark:border-[#242427] flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'active'
              ? 'bg-[#f4f4f6] dark:bg-[#222226] text-[#111113] dark:text-white'
              : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
          }`}
        >
          Rules ({alerts.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('log');
            if (unreadCount > 0) onAcknowledgeLogs();
          }}
          className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'log'
              ? 'bg-[#f4f4f6] dark:bg-[#222226] text-[#111113] dark:text-white'
              : 'text-[#71717a] hover:text-[#111113] dark:hover:text-white'
          }`}
        >
          Log ({logs.length})
        </button>
      </div>

      {/* Create Alert Form */}
      {creating && tab === 'active' && (
        <form
          onSubmit={handleSubmit}
          className="px-3 py-2.5 border-b border-[#e4e4e7] dark:border-[#242427] bg-[#f8f8fa] dark:bg-[#18181b] space-y-2 text-xs shrink-0"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#111113] dark:text-white">
              New Alert · {symbol}
            </span>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(['price', 'drawing', 'indicator'] as AlertKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`py-1 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  kind === k
                    ? 'bg-[#0fa981]/18 text-[#0fa981]'
                    : 'bg-white dark:bg-[#121212] text-[#71717a] hover:text-[#111113] dark:hover:text-white border border-[#e4e4e7] dark:border-[#262629]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as AlertCondition)}
              className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
            >
              {(Object.keys(ALERT_CONDITION_LABELS) as AlertCondition[]).map((c) => (
                <option key={c} value={c}>
                  {ALERT_CONDITION_LABELS[c]}
                </option>
              ))}
            </select>

            {kind === 'price' && (
              <input
                type="number"
                step="any"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                placeholder="Target price"
                className="px-2 py-1 text-[11px] font-mono tabular-nums rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
              />
            )}

            {kind === 'drawing' && (
              <select
                value={drawingId}
                onChange={(e) => setDrawingId(e.target.value)}
                className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
              >
                {alertableDrawings.length === 0 ? (
                  <option value="">No lines drawn</option>
                ) : (
                  alertableDrawings.map((d, idx) => (
                    <option key={d.id} value={d.id}>
                      {getDrawingDisplayName(d, idx)}
                    </option>
                  ))
                )}
              </select>
            )}

            {kind === 'indicator' && (
              <select
                value={sourcePlotId}
                onChange={(e) => setSourcePlotId(e.target.value)}
                className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
              >
                <option value="__close__">Close Price</option>
                {plots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {kind === 'indicator' && (
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={targetPlotId}
                onChange={(e) => setTargetPlotId(e.target.value)}
                className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
              >
                <option value="">Fixed Value</option>
                {plots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              {!targetPlotId && (
                <input
                  type="number"
                  step="any"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  placeholder="Value"
                  className="px-2 py-1 text-[11px] font-mono tabular-nums rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={triggerMode}
              onChange={(e) => setTriggerMode(e.target.value as AlertTriggerMode)}
              className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
            >
              <option value="once">Trigger once</option>
              <option value="once_per_bar">Once per bar</option>
              <option value="repeat">Repeating</option>
            </select>
            {triggerMode === 'repeat' ? (
              <input
                type="number"
                min={5}
                value={cooldownSec}
                onChange={(e) => setCooldownSec(e.target.value)}
                placeholder="Cooldown (s)"
                className="px-2 py-1 text-[11px] font-mono tabular-nums rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] focus:outline-none focus:border-[#0fa981]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setSound((s) => !s)}
                className="px-2 py-1 text-[11px] rounded border border-[#e4e4e7] dark:border-[#262629] bg-white dark:bg-[#121212] flex items-center justify-center gap-1.5 text-[#52525b] dark:text-[#b4b4ba] cursor-pointer"
              >
                {sound ? <Volume2 className="w-3 h-3 text-[#0fa981]" /> : <VolumeX className="w-3 h-3" />}
                <span>{sound ? 'Chime on' : 'Muted'}</span>
              </button>
            )}
          </div>

          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Optional note / message..."
            className="w-full px-2 py-1 text-[11px] rounded bg-white dark:bg-[#121212] border border-[#e4e4e7] dark:border-[#262629] text-[#111113] dark:text-[#e4e4e7] placeholder:text-[#71717a] focus:outline-none focus:border-[#0fa981]"
          />

          {error && <div className="text-[11px] text-[#e53945]">{error}</div>}

          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-2.5 py-1 text-[11px] text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-[11px] font-medium rounded-md bg-[#0fa981] text-white hover:bg-[#0d926f] transition-colors cursor-pointer"
            >
              Create Alert
            </button>
          </div>
        </form>
      )}

      {/* Body List */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {tab === 'active' ? (
          alerts.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <BellOff className="w-6 h-6 text-[#71717a]/50 mx-auto mb-2" />
              <div className="text-xs text-[#52525b] dark:text-[#b4b4ba] mb-1">No alerts yet</div>
              <div className="text-[11px] text-[#71717a] mb-3">
                Track price levels, trendlines, or indicator crossovers live.
              </div>
              <button
                type="button"
                onClick={openNewForm}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#0fa981] text-white hover:bg-[#0d926f] cursor-pointer"
              >
                Create Alert
              </button>
            </div>
          ) : (
            alerts.map((alert) => {
              const summary =
                alert.kind === 'drawing'
                  ? `${ALERT_CONDITION_LABELS[alert.condition]} ${alert.drawingLabel ?? 'Drawing'}`
                  : alert.kind === 'indicator'
                    ? `${alert.sourcePlotLabel ?? 'Indicator'} ${ALERT_CONDITION_LABELS[alert.condition]} ${
                        alert.targetPlotLabel ?? alert.targetValue
                      }`
                    : `${ALERT_CONDITION_LABELS[alert.condition]} ${alert.targetValue.toFixed(
                        alert.targetValue >= 100 ? 2 : 4
                      )}`;

              return (
                <div
                  key={alert.id}
                  className={`px-3 py-2.5 border-b border-[#e4e4e7] dark:border-[#242427] hover:bg-[#f4f4f6] dark:hover:bg-[#1a1a1e] transition-colors ${
                    alert.enabled ? '' : 'opacity-55'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToSymbol?.(alert.symbol)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111113] dark:text-white">
                        <span>{alert.symbol}</span>
                        <span className="text-[10px] font-mono text-[#71717a] font-normal">
                          · {alert.interval}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#52525b] dark:text-[#b4b4ba] truncate">
                        {summary}
                      </div>
                      {alert.message && (
                        <div className="text-[11px] text-[#71717a] truncate mt-0.5">{alert.message}</div>
                      )}
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAlertEnabled(alert.id)}
                        title={alert.enabled ? 'Pause alert' : 'Resume alert'}
                        className="p-1 rounded text-[#71717a] hover:text-[#111113] dark:hover:text-white cursor-pointer"
                      >
                        {alert.enabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 text-[#0fa981]" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlert(alert.id)}
                        title="Delete alert"
                        className="p-1 rounded text-[#71717a] hover:text-[#e53945] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[#71717a]">
                    <span className={alert.enabled ? 'text-[#0fa981]' : 'text-[#71717a]'}>
                      {alert.enabled ? 'Active' : 'Paused'}
                    </span>
                    <span>·</span>
                    <span>
                      {alert.triggerMode === 'once'
                        ? 'Once'
                        : alert.triggerMode === 'once_per_bar'
                          ? 'Once/bar'
                          : `Every ${alert.cooldownSec}s`}
                    </span>
                    {alert.sound && (
                      <>
                        <span>·</span>
                        <span>Chime</span>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )
        ) : logs.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#71717a]">
            Triggered alerts will appear here.
          </div>
        ) : (
          <div>
            <div className="px-3 py-1.5 border-b border-[#e4e4e7] dark:border-[#242427] flex items-center justify-between text-[11px] text-[#71717a]">
              <span>{logs.length} events</span>
              <button
                type="button"
                onClick={onClearLogs}
                className="inline-flex items-center gap-1 hover:text-[#e53945] cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" />
                <span>Clear log</span>
              </button>
            </div>
            {logs.map((entry) => (
              <div
                key={entry.id}
                onClick={() => onJumpToSymbol?.(entry.symbol)}
                className="px-3 py-2 border-b border-[#e4e4e7] dark:border-[#242427] hover:bg-[#f4f4f6] dark:hover:bg-[#1a1a1e] cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#111113] dark:text-white">{entry.symbol}</span>
                  <span className="font-mono text-[10px] tabular-nums text-[#71717a]">
                    {new Date(entry.triggeredAt).toISOString().slice(11, 19)} UTC
                  </span>
                </div>
                <div className="text-[11px] text-amber-600 dark:text-amber-400 truncate">
                  {entry.message}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-[#71717a]">
                  Price {entry.price.toFixed(entry.price >= 100 ? 2 : 4)} · {entry.conditionLabel}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
