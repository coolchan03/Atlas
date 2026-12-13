/**
 * Turns a canvas design into what the phone draws: formulas worked out (live markers left for the time and the battery), icons
 * turned into font glyphs, hidden layers left out. The result is plain JSON for the native renderer and for the preview.
 */
import { expandText, liveUse, type LiveUse } from './formula';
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

function renderLayer(l: Layer, ctx: FormulaContext, errors: string[]): RenderLayer | null {
  const p = place(l);
  const expand = (t: string): string => {
    const r = expandText(t, ctx);
    for (const e of r.errors) errors.push(`${l.name}: ${e}`);
    return r.text;
  };
  switch (l.kind) {
    case 'shape':
      return { ...p, k: 'shape', shape: l.shape, fill: l.fill, radius: l.radius, ...(l.stroke ? { stroke: l.stroke } : {}), ...(l.shadow ? { shadow: l.shadow } : {}) };
    case 'text':
      return { ...p, k: 'text', text: expand(l.text), font: l.font, ...(l.fontFile ? { fontFile: l.fontFile } : {}), size: l.size, bold: l.bold, italic: l.italic,
        color: l.color, align: l.align, lines: l.maxLines, ...(l.shadow ? { shadow: l.shadow } : {}) };
    case 'icon': {
      const glyph = iconGlyph(l.set, l.icon);
      if (glyph === null) { errors.push(`${l.name}: there is no ${l.set} icon named ${l.icon}`); return null; }
      return { ...p, k: 'icon', glyph, fontAsset: FONT_ASSETS[l.set].asset, color: l.color };
    }
    case 'image':
      if (!l.path) { errors.push(`${l.name}: no picture chosen`); return null; }
      return { ...p, k: 'image', path: l.path, radius: l.radius, fit: l.fit };
    case 'progress':
      return { ...p, k: 'progress', style: l.style, value: expand(l.value), max: l.max, color: l.color, track: l.track, thick: l.thickness, start: l.start };
    default:
      return null;
  }
}

/** The design drawn with a given context. Pure, so the preview, the tool and the tests all see the same result. */
export function renderWith(design: CanvasDesign, ctx: FormulaContext): CanvasRender {
  const errors: string[] = [];
  const layers = design.layers.filter((l) => !l.hidden).map((l) => renderLayer(l, ctx, errors)).filter((l): l is RenderLayer => l !== null);
  const liveText = layers.map((l) => (l.k === 'text' ? l.text : l.k === 'progress' ? l.value : '')).join('');
  return { v: 2, name: design.name, w: design.width, h: design.height, bg: design.background, ...(design.tap ? { tap: design.tap } : {}), layers, live: liveUse(liveText), errors };
}

/** Every formula of a design, to find which data sources it reads. */
export function designTexts(design: CanvasDesign): string[] {
  return design.layers.flatMap((l) => (l.kind === 'text' ? [l.text] : l.kind === 'progress' ? [l.value] : []));
}

/** Reads what the design needs (sources it names, battery, storage) and draws it. */
export async function resolveCanvas(design: CanvasDesign, granted: ReadonlySet<CanvasPermission>, now = new Date()): Promise<{ render: CanvasRender; ctx: FormulaContext }> {
  const sources = await readSources(sourcesNamed(designTexts(design)), granted);
  const ctx: FormulaContext = { now, sources, ...(await deviceNow()) };
  return { render: renderWith(design, ctx), ctx };
}
