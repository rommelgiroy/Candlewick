import type { ChartDrawing, FibLevelDef } from '../types/trading';
import { DEFAULT_FIB_EXT_LEVELS, DEFAULT_FIB_LEVELS } from '../components/chartDrawings';

const DRAWING_SETTINGS_KEYS: Array<keyof ChartDrawing> = [
  'color',
  'lineWidth',
  'lineStyle',
  'fillOpacity',
  'extendRight',
  'extendLeft',
  'showPrices',
  'showLevels',
  'levelsFormat',
  'labelsAlignH',
  'labelsAlignV',
  'fibLevels',
  'reverse',
  'backgroundFill',
  'useOneColor',
  'showTrendLine',
  'trendLineColor',
  'trendLineWidth',
  'trendLineStyle',
  'accountSize',
  'riskPct',
  'showStats',
  'fontSize',
  'textColor',
  'backgroundColor',
  'profileRows',
  'showValueArea',
  'valueAreaPct',
  'showVwapBands',
];

function cloneFibLevels(levels: FibLevelDef[]): FibLevelDef[] {
  return levels.map((l) => ({
    level: l.level,
    color: l.color,
    enabled: Boolean(l.enabled),
  }));
}

export function getDrawingStyleDefaults(type: ChartDrawing['type']): Partial<ChartDrawing> {
  if (type === 'fib' || type === 'fibext') {
    return {
      fibLevels: cloneFibLevels(type === 'fibext' ? DEFAULT_FIB_EXT_LEVELS : DEFAULT_FIB_LEVELS),
      lineWidth: 1,
      lineStyle: 'solid',
      showTrendLine: true,
      trendLineColor: undefined,
      trendLineWidth: 1,
      trendLineStyle: 'dashed',
      useOneColor: false,
      backgroundFill: true,
      fillOpacity: type === 'fibext' ? 0.07 : 0.08,
      reverse: false,
      extendLeft: false,
      extendRight: false,
      showPrices: true,
      showLevels: true,
      levelsFormat: 'values',
      labelsAlignH: 'left',
      labelsAlignV: 'top',
      fontSize: 10,
    };
  }

  return {
    lineWidth: type === 'highlighter' ? 3 : 2,
    lineStyle: 'solid',
    fillOpacity: type === 'highlighter' ? 0.34 : 0.14,
    extendRight: false,
    extendLeft: false,
    showStats: true,
    ...(type === 'longpos' || type === 'shortpos' ? { accountSize: 10000, riskPct: 1 } : {}),
    ...(type === 'frvp' || type === 'avp'
      ? { profileRows: 24, valueAreaPct: 70, showValueArea: true }
      : {}),
    ...(type === 'avwap' ? { showVwapBands: false, showStats: true } : {}),
    ...(type === 'text'
      ? { fontSize: 12, textColor: undefined, backgroundColor: undefined }
      : {}),
  };
}

export function extractDrawingSettings(drawing: Partial<ChartDrawing>): Partial<ChartDrawing> {
  const res: Partial<ChartDrawing> = {};
  for (const k of DRAWING_SETTINGS_KEYS) {
    if (drawing[k] === undefined) continue;
    if (k === 'fibLevels') {
      if (Array.isArray(drawing.fibLevels)) {
        const sanitized = drawing.fibLevels
          .filter((l) => l && typeof l.level === 'number' && Number.isFinite(l.level))
          .map((l) => ({
            level: l.level,
            color: typeof l.color === 'string' ? l.color : '#2962ff',
            enabled: Boolean(l.enabled),
          }));
        if (sanitized.length > 0) {
          res.fibLevels = sanitized;
        }
      }
      continue;
    }
    (res as Record<string, unknown>)[k] = JSON.parse(JSON.stringify(drawing[k]));
  }
  return res;
}

/**
 * Captures the complete effective style settings for a drawing (filling in tool
 * defaults for unset fields so saved templates accurately restore every setting,
 * while leaving optional auto colors like trendLineColor undefined when unset).
 */
export function captureDrawingTemplateSettings(drawing: ChartDrawing): Partial<ChartDrawing> {
  const defaults = getDrawingStyleDefaults(drawing.type);
  const explicit = extractDrawingSettings(drawing);
  return extractDrawingSettings({
    ...defaults,
    ...explicit,
  });
}

/**
 * Applies a template or default settings onto a drawing while preserving its
 * identity and chart coordinates. Style keys are first reset to tool defaults
 * so properties omitted from the target template never leak from the previous one.
 */
export function applyDrawingSettings(
  drawing: ChartDrawing,
  settings: Partial<ChartDrawing>
): ChartDrawing {
  const defaults = getDrawingStyleDefaults(drawing.type);
  const cleanSettings = extractDrawingSettings(settings);
  return {
    ...drawing,
    ...defaults,
    ...cleanSettings,
  };
}

export function getDrawingDefault(type: string): Partial<ChartDrawing> {
  try {
    const raw = localStorage.getItem(`tradingview_drawing_defaults_${type}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return extractDrawingSettings(parsed as Partial<ChartDrawing>);
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveDrawingDefault(type: string, settings: Partial<ChartDrawing>) {
  try {
    const cleanSettings = extractDrawingSettings(settings);
    localStorage.setItem(`tradingview_drawing_defaults_${type}`, JSON.stringify(cleanSettings));
  } catch {
    // ignore
  }
}

export interface DrawingTemplate {
  name: string;
  settings: Partial<ChartDrawing>;
}

export function getDrawingTemplates(type: string): DrawingTemplate[] {
  try {
    const raw = localStorage.getItem(`tradingview_drawing_templates_${type}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((t): t is DrawingTemplate => Boolean(t && typeof t.name === 'string' && t.settings && typeof t.settings === 'object'))
          .map((t) => ({ name: t.name, settings: extractDrawingSettings(t.settings) }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveDrawingTemplate(type: string, name: string, settings: Partial<ChartDrawing>) {
  const trimmedName = name.trim();
  if (!trimmedName) return;
  const templates = getDrawingTemplates(type);
  const existingIdx = templates.findIndex((t) => t.name === trimmedName);
  const cleanSettings = extractDrawingSettings(settings);
  if (existingIdx >= 0) {
    templates[existingIdx] = { name: trimmedName, settings: cleanSettings };
  } else {
    templates.push({ name: trimmedName, settings: cleanSettings });
  }
  try {
    localStorage.setItem(`tradingview_drawing_templates_${type}`, JSON.stringify(templates));
  } catch {
    // ignore
  }
}

export function deleteDrawingTemplate(type: string, name: string) {
  const templates = getDrawingTemplates(type).filter((t) => t.name !== name);
  try {
    localStorage.setItem(`tradingview_drawing_templates_${type}`, JSON.stringify(templates));
  } catch {
    // ignore
  }
}

export function applyDrawingDefault(drawing: ChartDrawing): ChartDrawing {
  const def = getDrawingDefault(drawing.type);
  if (!def || Object.keys(def).length === 0) return drawing;
  return applyDrawingSettings(drawing, def);
}
