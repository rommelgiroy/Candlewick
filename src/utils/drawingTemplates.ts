import type { ChartDrawing } from '../types/trading';

const DRAWING_SETTINGS_KEYS: Array<keyof ChartDrawing> = [
  'color',
  'lineWidth',
  'lineStyle',
  'fillOpacity',
  'extendRight',
  'extendLeft',
  'showPrices',
  'showLevels',
  'fibLevels',
  'reverse',
  'backgroundFill',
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

export function extractDrawingSettings(drawing: Partial<ChartDrawing>): Partial<ChartDrawing> {
  const res: Partial<ChartDrawing> = {};
  for (const k of DRAWING_SETTINGS_KEYS) {
    if (drawing[k] !== undefined) {
      (res as Record<string, unknown>)[k] = JSON.parse(JSON.stringify(drawing[k]));
    }
  }
  return res;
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
  const templates = getDrawingTemplates(type);
  const existingIdx = templates.findIndex((t) => t.name === name);
  const cleanSettings = extractDrawingSettings(settings);
  if (existingIdx >= 0) {
    templates[existingIdx] = { name, settings: cleanSettings };
  } else {
    templates.push({ name, settings: cleanSettings });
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
  return {
    ...drawing,
    ...def,
  };
}
