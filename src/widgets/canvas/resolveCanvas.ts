/**
 * Turns a canvas design into what the phone draws: formulas worked out (live markers left for the time and the battery), icons
 * turned into font glyphs, hidden layers left out. The result is plain JSON for the native renderer and for the preview.
 */
import { expandText, fillLive, liveUse, type LiveUse } from './formula';
import { color as cleanColor } from './canvasDesign';
import { readSources, deviceNow, sourcesNamed, type CanvasPermission } from './canvasSources';
import type { CanvasDesign, Fill, IconSet, Layer, Shadow } from './canvasDesign';
import type { FormulaContext } from './values';

type Placed = { x: number; y: number; w: number; h: number; rot: number; op: number; tap?: string; name: string };

export type RenderLayer =
  | (Placed & { k: 'shape'; shape: 'rect' | 'oval' | 'line'; fill: Fill; radius: number; stroke?: { color: string; width: number }; shadow?: Shadow })
  | (Placed & { k: 'text'; text: string; font: string; fontFile?: string; size: number; bold: boolean; italic: boolean; color: string; align: string; lines: number; shadow?: Shadow })
  | (Placed & { k: 'icon'; glyph: number; fontAsset: string; color: string })
  | (Placed & { k: 'image'; path: string; radius: number; fit: 'cover' | 'contain' })
  | (Placed & { k: 'progress'; style: 'ring' | 'bar'; value: string; max: number; color: string; track: string; thick: number; start: number });

export interface CanvasRender {
  v: 2;
  name: string;
  w: number;
  h: number;
  bg: Fill & { radius: number; opacity: number };
  tap?: string;
  layers: RenderLayer[];
  live: LiveUse;
  errors: string[];
}

const FONT_ASSETS: Record<IconSet, { asset: string; map: string }> = {
  feather: { asset: 'fonts/Feather.ttf', map: 'Feather' },
  material: { asset: 'fonts/MaterialIcons.ttf', map: 'MaterialIcons' },
};

/** The font code point of an icon name, or null when the set has no such icon. */
export function iconGlyph(set: IconSet, name: string): number | null {
  try {
    const map: Record<string, number> = set === 'feather'
      ? require('react-native-vector-icons/glyphmaps/Feather.json')
      : require('react-native-vector-icons/glyphmaps/MaterialIcons.json');
    return typeof map[name] === 'number' ? map[name] : null;
  } catch {
    return null;
  }
}

function place(l: Layer): Placed {
  return { name: l.name, x: l.x, y: l.y, w: l.w, h: l.h, rot: l.rotation, op: l.opacity, ...(l.tap ? { tap: l.tap } : {}) };
}

type OnError = (e: string) => void;

/** Works a formula out to plain text now: live markers become today's values (for colors, icons and visibility). */
function snapshot(t: string, ctx: FormulaContext, onError: OnError): string {
  const r = expandText(t, ctx);
  r.errors.forEach(onError);
  return fillLive(r.text, ctx).trim();
}

const isFormula = (t: string): boolean => t.startsWith('$');

/** A color, or a color formula worked out now; a formula that does not give a hex color falls back to white. */
function colorNow(c: string, ctx: FormulaContext, onError: OnError): string {
  if (!isFormula(c)) return c;
  const out = cleanColor(snapshot(c, ctx, onError), '');
  if (!out || isFormula(out)) { onError(`${c} did not give a color like #RRGGBB`); return '#FFFFFF'; }
  return out;
}

function fillNow(f: Fill, ctx: FormulaContext, onError: OnError): Fill {
  const out: Fill = { color: colorNow(f.color, ctx, onError) };
  if (f.gradient) out.gradient = { ...f.gradient, colors: f.gradient.colors.map((c) => colorNow(c, ctx, onError)) };
  return out;
}

/** False when the layer is hidden, or its visibility formula works out to 0, no, false or nothing. */
export function isVisible(l: Layer, ctx: FormulaContext, onError: OnError): boolean {
  if (l.hidden) return false;
  if (!l.visible) return true;
  const v = snapshot(isFormula(l.visible) ? l.visible : `$${l.visible}$`, ctx, onError).toLowerCase();
  return !['', '0', 'false', 'no', '[error]'].includes(v);
}

function renderLayer(l: Layer, ctx: FormulaContext, errors: string[]): RenderLayer | null {
  const p = place(l);
  const onError: OnError = (e) => { errors.push(`${l.name}: ${e}`); };
  const expand = (t: string): string => {
    const r = expandText(t, ctx);
    r.errors.forEach(onError);
    return r.text;
  };
  const c = (v: string): string => colorNow(v, ctx, onError);
  const shadow = l.kind === 'shape' || l.kind === 'text' ? l.shadow : undefined;
  const shadowNow = shadow ? { shadow: { ...shadow, color: c(shadow.color) } } : {};
  switch (l.kind) {
    case 'shape':
      return { ...p, k: 'shape', shape: l.shape, fill: fillNow(l.fill, ctx, onError), radius: l.radius,
        ...(l.stroke ? { stroke: { ...l.stroke, color: c(l.stroke.color) } } : {}), ...shadowNow };
    case 'text':
      return { ...p, k: 'text', text: expand(l.text), font: l.font, ...(l.fontFile ? { fontFile: l.fontFile } : {}), size: l.size, bold: l.bold, italic: l.italic,
        color: c(l.color), align: l.align, lines: l.maxLines, ...shadowNow };
    case 'icon': {
      const name = isFormula(l.icon) ? snapshot(l.icon, ctx, onError) : l.icon;
      const glyph = iconGlyph(l.set, name);
      if (glyph === null) { onError(`there is no ${l.set} icon named ${name}`); return null; }
      return { ...p, k: 'icon', glyph, fontAsset: FONT_ASSETS[l.set].asset, color: c(l.color) };
    }
    case 'image':
      if (!l.path) { onError('no picture chosen'); return null; }
      return { ...p, k: 'image', path: l.path, radius: l.radius, fit: l.fit };
    case 'progress':
      return { ...p, k: 'progress', style: l.style, value: expand(l.value), max: l.max, color: c(l.color), track: c(l.track), thick: l.thickness, start: l.start };
    default:
      return null;
  }
}

/** The design drawn with a given context. Pure, so the preview, the tool and the tests all see the same result. */
export function renderWith(design: CanvasDesign, ctx: FormulaContext): CanvasRender {
  const errors: string[] = [];
  const layers = design.layers
    .filter((l) => isVisible(l, ctx, (e) => errors.push(`${l.name}: ${e}`)))
    .map((l) => renderLayer(l, ctx, errors))
    .filter((l): l is RenderLayer => l !== null);
  const liveText = layers.map((l) => (l.k === 'text' ? l.text : l.k === 'progress' ? l.value : '')).join('');
  const bg = { ...design.background, ...fillNow(design.background, ctx, (e) => errors.push(`Background: ${e}`)) };
  return { v: 2, name: design.name, w: design.width, h: design.height, bg, ...(design.tap ? { tap: design.tap } : {}), layers, live: liveUse(liveText), errors };
}

/** Every formula of a design (texts, values, color and icon formulas, visibility), to find which data sources it reads. */
export function designTexts(design: CanvasDesign): string[] {
  const own = (l: Layer): string[] => {
    if (l.kind === 'text') return [l.text, l.color];
    if (l.kind === 'progress') return [l.value, l.color, l.track];
    if (l.kind === 'icon') return [l.icon, l.color];
    if (l.kind === 'shape') return [l.fill.color, ...(l.fill.gradient?.colors ?? [])];
    return [];
  };
  return [...design.layers.flatMap((l) => [...own(l), l.visible ?? '']), design.background.color].filter(Boolean);
}

/** Reads what the design needs (sources it names, battery, storage) and draws it. */
export async function resolveCanvas(design: CanvasDesign, granted: ReadonlySet<CanvasPermission>, now = new Date()): Promise<{ render: CanvasRender; ctx: FormulaContext }> {
  const sources = await readSources(sourcesNamed(designTexts(design)), granted);
  const ctx: FormulaContext = { now, sources, ...(await deviceNow()) };
  return { render: renderWith(design, ctx), ctx };
}
