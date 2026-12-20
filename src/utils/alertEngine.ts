import type {
  AlertCondition,
  AlertLogEntry,
  AlertRule,
  ChartDrawing,
  DrawingTool,
  OHLCVBar,
  PlotSeries,
} from '../types/trading';

export const ALERTS_STORAGE_KEY = 'pinebench.alerts.v1';
export const ALERT_LOGS_STORAGE_KEY = 'pinebench.alertLogs.v1';

export const DRAWING_TYPE_LABELS: Record<Exclude<DrawingTool, 'crosshair' | 'measure'>, string> = {
  trendline: 'Trend Line',
  ray: 'Ray',
  extline: 'Extended Line',
  hline: 'Horizontal Line',
  hray: 'Horizontal Ray',
  vline: 'Vertical Line',
  crossline: 'Cross Line',
  channel: 'Parallel Channel',
  fib: 'Fib Retracement',
  fibext: 'Fib Extension',
  pitchfork: 'Pitchfork',
  longpos: 'Long position',
  shortpos: 'Short position',
  posforecast: 'Position forecast',
  barspattern: 'Bars pattern',
  ghostfeed: 'Ghost feed',
  sector: 'Sector',
  avwap: 'Anchored VWAP',
  frvp: 'Fixed range volume profile',
  avp: 'Anchored volume profile',
  pricerange: 'Price range',
  daterange: 'Date range',
  datepricerange: 'Date and price range',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  path: 'Path',
  brush: 'Brush',
  highlighter: 'Highlighter',
  arrow: 'Arrow',
  text: 'Text Note',
  pricelabel: 'Price Label',
};

export const ALERT_CONDITION_LABELS: Record<AlertCondition, string> = {
  cross: 'Crossing',
  cross_up: 'Crossing Up',
  cross_down: 'Crossing Down',
  gt: 'Greater Than',
  lt: 'Less Than',
};

export function loadAlerts(): AlertRule[] {
  try {
    const raw = window.localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AlertRule[]) : [];
  } catch {
    return [];
  }
}

export function saveAlerts(alerts: AlertRule[]): void {
  try {
    window.localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAlertLogs(): AlertLogEntry[] {
  try {
    const raw = window.localStorage.getItem(ALERT_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AlertLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveAlertLogs(logs: AlertLogEntry[]): void {
  try {
    window.localStorage.setItem(ALERT_LOGS_STORAGE_KEY, JSON.stringify(logs.slice(0, 200)));
  } catch {
    // ignore storage quota errors
  }
}

export function getDrawingDisplayName(drawing: ChartDrawing, index?: number): string {
  if (drawing.name && drawing.name.trim()) return drawing.name.trim();
  if (drawing.type === 'text' && drawing.text?.trim()) return drawing.text.trim().slice(0, 28);
  const base = DRAWING_TYPE_LABELS[drawing.type] ?? drawing.type;
  return typeof index === 'number' ? `${base} ${index + 1}` : base;
}

/**
 * Computes the effective price of a horizontal line or sloped trendline/ray at barIndex.
 */
export function getDrawingAlertPrice(drawing: ChartDrawing, barIndex: number): number | null {
  if (drawing.type === 'hline' || drawing.type === 'hray' || drawing.type === 'crossline' || drawing.type === 'pricelabel') {
    return Number.isFinite(drawing.price1) ? drawing.price1 : null;
  }
  if (drawing.type === 'trendline' || drawing.type === 'ray' || drawing.type === 'extline') {
    const db = drawing.bar2 - drawing.bar1;
    if (Math.abs(db) < 1e-6) return Number.isFinite(drawing.price1) ? drawing.price1 : null;
    const slope = (drawing.price2 - drawing.price1) / db;
    return drawing.price1 + slope * (barIndex - drawing.bar1);
  }
  return null;
}

export function testAlertCondition(
  condition: AlertCondition,
  prevSource: number | undefined,
  currSource: number,
  prevTarget: number | undefined,
  currTarget: number
): boolean {
  if (!Number.isFinite(currSource) || !Number.isFinite(currTarget)) return false;
  if (condition === 'gt') return currSource > currTarget;
  if (condition === 'lt') return currSource < currTarget;
  if (prevSource === undefined || prevTarget === undefined) return false;
  const crossedUp = prevSource <= prevTarget && currSource > currTarget;
  const crossedDown = prevSource >= prevTarget && currSource < currTarget;
  if (condition === 'cross_up') return crossedUp;
  if (condition === 'cross_down') return crossedDown;
  return crossedUp || crossedDown;
}

export interface AlertEvaluationResult {
  nextAlerts: AlertRule[];
  triggeredLogs: AlertLogEntry[];
  shouldPlaySound: boolean;
}

export function evaluateSymbolAlerts(
  alerts: AlertRule[],
  symbol: string,
  bars: OHLCVBar[],
  plots: PlotSeries[],
  drawings: ChartDrawing[],
  livePrice?: number
): AlertEvaluationResult {
  if (bars.length === 0) {
    return { nextAlerts: alerts, triggeredLogs: [], shouldPlaySound: false };
  }
  const now = Date.now();
  const lastIdx = bars.length - 1;
  const lastBar = bars[lastIdx];
  const currentPrice = typeof livePrice === 'number' && Number.isFinite(livePrice) ? livePrice : lastBar.close;

  let changed = false;
  let shouldPlaySound = false;
  const triggeredLogs: AlertLogEntry[] = [];

  const nextAlerts = alerts.map((alert) => {
    if (alert.symbol !== symbol) return alert;
    if (!alert.enabled) return alert;

    let currSource: number | null = currentPrice;
    let currTarget: number | null = alert.targetValue;
    let conditionSummary = `${ALERT_CONDITION_LABELS[alert.condition]} ${alert.targetValue}`;

    if (alert.kind === 'drawing' && alert.drawingId) {
      const drawing = drawings.find((d) => d.id === alert.drawingId);
      if (drawing) {
        const level = getDrawingAlertPrice(drawing, lastIdx);
        if (level !== null) {
          currTarget = level;
          conditionSummary = `${ALERT_CONDITION_LABELS[alert.condition]} ${getDrawingDisplayName(drawing)} (${level.toFixed(level >= 100 ? 2 : 4)})`;
        }
      }
    } else if (alert.kind === 'indicator') {
      if (alert.sourcePlotId === '__close__') {
        currSource = currentPrice;
      } else {
        const sp = plots.find((p) => p.id === alert.sourcePlotId);
        const val = sp ? sp.values[lastIdx] : null;
        currSource = typeof val === 'number' && Number.isFinite(val) ? val : null;
      }
      if (alert.targetPlotId) {
        const tp = plots.find((p) => p.id === alert.targetPlotId);
        const val = tp ? tp.values[lastIdx] : null;
        currTarget = typeof val === 'number' && Number.isFinite(val) ? val : null;
        conditionSummary = `${alert.sourcePlotLabel ?? 'Source'} ${ALERT_CONDITION_LABELS[alert.condition]} ${alert.targetPlotLabel ?? 'Target'}`;
      } else {
        conditionSummary = `${alert.sourcePlotLabel ?? 'Indicator'} ${ALERT_CONDITION_LABELS[alert.condition]} ${alert.targetValue}`;
      }
    } else {
      conditionSummary = `Price ${ALERT_CONDITION_LABELS[alert.condition]} ${alert.targetValue.toFixed(alert.targetValue >= 100 ? 2 : 4)}`;
    }

    if (currSource === null || currTarget === null) return alert;

    const prevSource = alert.lastSourceValue;
    const prevTarget = alert.lastTargetValue;
    const didFire = testAlertCondition(alert.condition, prevSource, currSource, prevTarget, currTarget);

    const canFire =
      didFire &&
      (alert.triggerMode === 'once' ||
        (alert.triggerMode === 'once_per_bar' && alert.lastTriggeredBarTime !== lastBar.time) ||
        (alert.triggerMode === 'repeat' &&
          now - (alert.lastTriggeredAt ?? 0) >= Math.max(5, alert.cooldownSec) * 1000));

    if (canFire) {
      changed = true;
      if (alert.sound) shouldPlaySound = true;
      triggeredLogs.push({
        id: `log-${now}-${Math.random().toString(36).slice(2, 7)}`,
        alertId: alert.id,
        symbol: alert.symbol,
        conditionLabel: conditionSummary,
        message: alert.message.trim() || `${alert.symbol} ${conditionSummary}`,
        price: currentPrice,
        triggeredAt: now,
        acknowledged: false,
      });
      return {
        ...alert,
        enabled: alert.triggerMode === 'once' ? false : true,
        targetValue: alert.kind === 'drawing' ? currTarget : alert.targetValue,
        lastTriggeredAt: now,
        lastTriggeredBarTime: lastBar.time,
        lastSourceValue: currSource,
        lastTargetValue: currTarget,
      };
    }

    // Only update baseline values when actually changed to avoid extra writes
    if (prevSource !== currSource || prevTarget !== currTarget) {
      changed = true;
      return {
        ...alert,
        lastSourceValue: currSource,
        lastTargetValue: currTarget,
      };
    }

    return alert;
  });

  return {
    nextAlerts: changed ? nextAlerts : alerts,
    triggeredLogs,
    shouldPlaySound,
  };
}

let sharedAudioCtx: AudioContext | null = null;

export function playAlertChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [880, 1174.66]; // A5 -> D6 soft harmonic chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.4);
    });
  } catch {
    // ignore Web Audio autoplay restrictions gracefully
  }
}

export function maybeSendBrowserNotification(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // ignore iframe restrictions
  }
}
