/**
 * Which fields the layer editor offers for each kind of layer, and how a typed field becomes a change: numbers as numbers,
 * colors into a fill, and property formulas written one per line as "name: formula".
 */
import type { Layer } from './canvasDesign';

export interface Field { key: string; label: string; value: string; multiline?: boolean; options?: string[] }

const n = (v: number | undefined): string => String(v ?? 0);
const stopsText = (s?: Array<{ at: number; color: string }>): string => (s ?? []).map((x) => `${x.at} ${x.color}`).join(', ');

/** The fields a kind of layer offers, beyond place, size, turn and opacity. */
export function fieldsOf(layer: Layer): Field[] {
  switch (layer.kind) {
    case 'text': return [
      { key: 'text', label: 'Text or formula', value: layer.text, multiline: true }, { key: 'color', label: 'Color', value: layer.color },
      { key: 'size', label: 'Size', value: n(layer.size) }, { key: 'font', label: 'Font', value: layer.font, options: ['sans', 'serif', 'mono', 'condensed', 'rounded'] },
      { key: 'align', label: 'Line up', value: layer.align, options: ['left', 'center', 'right'] }, { key: 'maxLines', label: 'Lines', value: n(layer.maxLines) },
      { key: 'curve', label: 'Bend (degrees)', value: n(layer.curve) }, { key: 'skew', label: 'Slant (-1 to 1)', value: n(layer.skew) },
      { key: 'spacing', label: 'Letter spacing', value: n(layer.spacing) }, { key: 'fontFile', label: 'Font file (.ttf path)', value: layer.fontFile ?? '' },
    ];
    case 'shape': return [
      { key: 'shape', label: 'Shape', value: layer.shape, options: ['rect', 'oval', 'line', 'triangle', 'polygon', 'star', 'arc', 'crescent', 'path'] },
      { key: 'fill', label: 'Color', value: layer.fill.color }, { key: 'radius', label: 'Corner radius', value: n(layer.radius) },
      { key: 'sides', label: 'Corners or points', value: n(layer.sides) }, { key: 'start', label: 'Arc start', value: n(layer.start) },
      { key: 'sweep', label: 'Arc length', value: n(layer.sweep) }, { key: 'd', label: 'SVG path', value: layer.d, multiline: true },
    ];
    case 'icon': return [{ key: 'icon', label: 'Icon name', value: layer.icon }, { key: 'color', label: 'Color', value: layer.color }];
    case 'image': return [
      { key: 'path', label: 'Picture (or mi:cover for the song playing)', value: layer.path }, { key: 'radius', label: 'Corner radius', value: n(layer.radius) },
      { key: 'fit', label: 'Fit', value: layer.fit, options: ['cover', 'contain'] }, { key: 'tint', label: 'Tint color', value: layer.tint ?? '' },
    ];
    case 'progress': return [
      { key: 'value', label: 'Value or formula', value: layer.value }, { key: 'max', label: 'Out of', value: n(layer.max) },
      { key: 'style', label: 'Style', value: layer.style, options: ['ring', 'bar'] }, { key: 'color', label: 'Color', value: layer.color },
      { key: 'track', label: 'Track color', value: layer.track }, { key: 'thickness', label: 'Thickness', value: n(layer.thickness) },
      { key: 'stops', label: 'Colors from a value up, like 0 #64748B, 3 #FACC15', value: stopsText(layer.stops) },
    ];
    case 'chart': return [
      { key: 'values', label: 'Values (a formula giving numbers)', value: layer.values }, { key: 'style', label: 'Style', value: layer.style, options: ['bars', 'line', 'area'] },
      { key: 'min', label: 'Lowest (auto or a number)', value: layer.min }, { key: 'max', label: 'Highest (auto or a number)', value: layer.max },
      { key: 'color', label: 'Color', value: layer.color }, { key: 'stops', label: 'Colors from a value up, like 0 #64748B, 3 #FACC15', value: stopsText(layer.stops) },
      { key: 'hl', label: 'Mark this value (from 0)', value: layer.hl ?? '' }, { key: 'hlColor', label: 'Mark color', value: layer.hlColor },
    ];
    case 'group': return [
      { key: 'clip', label: 'Cut to', value: layer.clip, options: ['none', 'rect', 'oval'] }, { key: 'radius', label: 'Corner radius', value: n(layer.radius) },
    ];
    case 'series': return [
      { key: 'count', label: 'How many (or a formula)', value: String(layer.count) }, { key: 'cols', label: 'Per row', value: n(layer.cols) },
      { key: 'dx', label: 'Step right', value: n(layer.dx) }, { key: 'dy', label: 'Step down', value: n(layer.dy) },
    ];
    default: return [];
  }
}

const NUMERIC = new Set(['x', 'y', 'w', 'h', 'rotation', 'opacity', 'scale', 'blur', 'size', 'radius', 'max', 'maxLines', 'curve', 'skew', 'spacing',
  'sides', 'start', 'sweep', 'thickness', 'cols', 'dx', 'dy']);

/** "0 #64748B, 3 #FACC15" as color stops; null while not complete. */
export function parseStops(typed: string): Array<{ at: number; color: string }> | null {
  if (!typed.trim()) return [];
  const out = typed.split(',').map((part) => part.trim().split(/\s+/)).map(([at, color]) => ({ at: Number(at), color }));
  return out.every((s) => Number.isFinite(s.at) && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s.color ?? '')) ? out : null;
}

/** The change for one typed field. Null while a number or a list of colors is not complete. */
export function patchFor(layer: Layer, key: string, typed: string): Record<string, unknown> | null {
  if (NUMERIC.has(key)) {
    const v = Number(typed);
    return typed.trim() === '' || !Number.isFinite(v) ? null : { [key]: v };
  }
  if (key === 'fill' && layer.kind === 'shape') return { fill: { ...layer.fill, color: typed } };
  if (key === 'stops') { const s = parseStops(typed); return s === null ? null : { stops: s.length ? s : undefined }; }
  if ((key === 'tint' || key === 'fontFile' || key === 'hl') && !typed.trim()) return { [key]: undefined };
  return { [key]: typed };
}

/** Property formulas as text, one per line: "color: $if(bi(level) < 20, #EF4444, #34D399)$". */
export function formulasText(f?: Record<string, string>): string {
  return Object.entries(f ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n');
}

/** The lines typed back into formulas; lines without a name and a colon are left out. */
export function parseFormulas(typed: string): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const line of typed.split('\n')) {
    const m = /^\s*([A-Za-z][\w.]*)\s*:\s*(.+?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return Object.keys(out).length ? out : undefined;
}
