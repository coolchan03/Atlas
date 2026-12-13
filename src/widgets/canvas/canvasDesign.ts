/**
 * The canvas widget design: layers placed freely on a canvas, drawn by the phone as one picture. A design is plain JSON, so the
 * model can write one and the person can edit it, and every value goes through normalizeCanvas before it is saved or drawn.
 * Text and progress values are formulas (see formula.ts), so a layer can show the time, the battery or a data source.
 */
import { tapTarget } from './canvasTaps';

export { tapTarget } from './canvasTaps';

export const CANVAS_VERSION = 2;
export const MAX_LAYERS = 40;

export type ShapeKind = 'rect' | 'oval' | 'line';
export type FontFamily = 'sans' | 'serif' | 'mono' | 'condensed' | 'rounded';
export type TextAlign = 'left' | 'center' | 'right';
export type IconSet = 'feather' | 'material';

export interface Gradient { colors: string[]; angle: number }
/** A solid color, or a linear gradient that wins over the color when both are given. */
export interface Fill { color: string; gradient?: Gradient }
export interface Shadow { color: string; blur: number; dx: number; dy: number }

/** What every layer has: where it sits (in canvas units), its turn, how see-through it is, and what a tap on it opens. */
export interface Box {
  name: string;
  x: number; y: number; w: number; h: number;
  rotation: number;
  opacity: number;
  hidden: boolean;
  /** A formula; the layer is left out while it works out to 0, no, false or empty. */
  visible?: string;
  tap?: string;
}

export type Layer =
  | (Box & { kind: 'shape'; shape: ShapeKind; fill: Fill; radius: number; stroke?: { color: string; width: number }; shadow?: Shadow })
  | (Box & { kind: 'text'; text: string; font: FontFamily; fontFile?: string; size: number; bold: boolean; italic: boolean; color: string; align: TextAlign; maxLines: number; shadow?: Shadow })
  | (Box & { kind: 'icon'; icon: string; set: IconSet; color: string })
  | (Box & { kind: 'image'; path: string; radius: number; fit: 'cover' | 'contain' })
  | (Box & { kind: 'progress'; style: 'ring' | 'bar'; value: string; max: number; color: string; track: string; thickness: number; start: number });

export type LayerKind = Layer['kind'];

export interface CanvasDesign {
  version: typeof CANVAS_VERSION;
  name: string;
  width: number;
  height: number;
  background: Fill & { radius: number; opacity: number };
  tap?: string;
  layers: Layer[];
}

export const DEFAULT_CANVAS: CanvasDesign = {
  version: CANVAS_VERSION,
  name: 'Clock and battery',
  width: 400,
  height: 200,
  background: { color: '#101418', gradient: { colors: ['#101418', '#1F2A36'], angle: 135 }, radius: 24, opacity: 1 },
  layers: [
    { kind: 'text', name: 'Time', x: 24, y: 28, w: 240, h: 80, rotation: 0, opacity: 1, hidden: false, text: '$df(HH:mm)$', font: 'sans', size: 64, bold: true, italic: false, color: '#FFFFFF', align: 'left', maxLines: 1 },
    { kind: 'text', name: 'Date', x: 24, y: 112, w: 240, h: 30, rotation: 0, opacity: 0.8, hidden: false, text: '$df(EEEE d MMMM)$', font: 'sans', size: 20, bold: false, italic: false, color: '#CBD5E1', align: 'left', maxLines: 1 },
    { kind: 'progress', name: 'Battery ring', x: 280, y: 40, w: 100, h: 100, rotation: 0, opacity: 1, hidden: false, style: 'ring', value: '$bi(level)$', max: 100, color: '#34D399', track: '#334155', thickness: 10, start: -90 },
    { kind: 'icon', name: 'Battery icon', x: 314, y: 74, w: 32, h: 32, rotation: 0, opacity: 1, hidden: false, icon: 'battery-charging', set: 'feather', color: '#FFFFFF' },
    { kind: 'text', name: 'Next up', x: 24, y: 150, w: 360, h: 30, rotation: 0, opacity: 0.9, hidden: false, text: '$src(nextUp, 1)$', font: 'sans', size: 16, bold: false, italic: false, color: '#A7F3D0', align: 'left', maxLines: 1, tap: 'atlas://app/schedule' },
  ],
};

const SHAPES: ShapeKind[] = ['rect', 'oval', 'line'];
const FONTS: FontFamily[] = ['sans', 'serif', 'mono', 'condensed', 'rounded'];
const ALIGNS: TextAlign[] = ['left', 'center', 'right'];
const SETS: IconSet[] = ['feather', 'material'];
const HEX = /^#[0-9a-f]{6}$/i;
const SHORT_HEX = /^#[0-9a-f]{3}$/i;

const num = (v: unknown, [lo, hi]: [number, number], fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pick = <T extends string>(v: unknown, options: T[], fallback: T): T => ((options as string[]).includes(v as string) ? (v as T) : fallback);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const bool = (v: unknown): boolean => v === true;

/**
 * #RGB and #RRGGBB, any case, become #RRGGBB in capitals; a formula between dollar signs (worked out at each refresh, for
 * example "$if(bi(level) < 20, "#EF4444", "#34D399")$") is kept as written; anything else is the fallback.
 */
export function color(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  if (/^\$[\s\S]{1,300}\$$/.test(v.trim())) return v.trim();
  if (HEX.test(v)) return v.toUpperCase();
  if (SHORT_HEX.test(v)) return `#${v.slice(1).split('').map((c) => c + c).join('')}`.toUpperCase();
  return fallback;
}

/** A picture on the phone: an absolute path with no "..", or a file:// address of one. */
export function imagePath(v: unknown): string {
  const raw = str(v, 400).trim().replace(/^file:\/\//, '');
  if (!raw.startsWith('/') || raw.split('/').includes('..')) return '';
  return raw;
}

function fill(raw: unknown, fallback: string): Fill {
  const f = (raw ?? {}) as Record<string, unknown>;
  const out: Fill = { color: color(typeof raw === 'string' ? raw : f.color, fallback) };
  const g = (f.gradient ?? {}) as Record<string, unknown>;
  const colors = Array.isArray(g.colors) ? g.colors.map((c) => color(c, '')).filter(Boolean).slice(0, 4) : [];
  if (colors.length >= 2) out.gradient = { colors, angle: num(g.angle, [-360, 360], 90) };
  return out;
}

function shadow(raw: unknown): Shadow | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  return { color: color(s.color, '#000000'), blur: num(s.blur, [0, 25], 4), dx: num(s.dx, [-20, 20], 0), dy: num(s.dy, [-20, 20], 2) };
}

function box(e: Record<string, unknown>, design: { width: number; height: number }, index: number): Box {
  const w = num(e.w, [1, design.width * 2], 80);
  const h = num(e.h, [1, design.height * 2], 40);
  const out: Box = {
    name: str(e.name, 40).trim() || `Layer ${index + 1}`,
    x: num(e.x, [-design.width, design.width * 2], 0),
    y: num(e.y, [-design.height, design.height * 2], 0),
    w, h,
    rotation: num(e.rotation, [-360, 360], 0),
    opacity: num(e.opacity, [0, 1], 1),
    hidden: bool(e.hidden),
  };
  const tap = tapTarget(e.tap);
  if (tap) out.tap = tap;
  const visible = str(e.visible, 300).trim();
  if (visible) out.visible = visible;
  return out;
}

/** One layer, or null when its kind is unknown. Nothing is trusted as given: every field is clamped or replaced by a default. */
export function normalizeLayer(raw: unknown, design: { width: number; height: number }, index: number): Layer | null {
  const e = (raw ?? {}) as Record<string, unknown>;
  const b = box(e, design, index);
  switch (e.kind) {
    case 'shape': {
      const s = e.stroke as Record<string, unknown> | undefined;
      return { ...b, kind: 'shape', shape: pick(e.shape, SHAPES, 'rect'), fill: fill(e.fill ?? e.color, '#FFFFFF'), radius: num(e.radius, [0, 400], 0),
        ...(s && typeof s === 'object' ? { stroke: { color: color(s.color, '#FFFFFF'), width: num(s.width, [0, 40], 2) } } : {}),
        ...(shadow(e.shadow) ? { shadow: shadow(e.shadow) } : {}) };
    }
    case 'text': {
      const fontFile = imagePath(e.fontFile);
      return { ...b, kind: 'text', text: str(e.text, 500), font: pick(e.font, FONTS, 'sans'), ...(/\.(ttf|otf)$/i.test(fontFile) ? { fontFile } : {}),
        size: num(e.size, [6, 200], 18), bold: bool(e.bold), italic: bool(e.italic), color: color(e.color, '#FFFFFF'),
        align: pick(e.align, ALIGNS, 'left'), maxLines: Math.round(num(e.maxLines, [1, 20], 1)), ...(shadow(e.shadow) ? { shadow: shadow(e.shadow) } : {}) };
    }
    case 'icon':
      return { ...b, kind: 'icon', icon: str(e.icon, 60).trim() || 'circle', set: pick(e.set, SETS, 'feather'), color: color(e.color, '#FFFFFF') };
    case 'image':
      return { ...b, kind: 'image', path: imagePath(e.path), radius: num(e.radius, [0, 400], 0), fit: e.fit === 'contain' ? 'contain' : 'cover' };
    case 'progress':
      return { ...b, kind: 'progress', style: e.style === 'bar' ? 'bar' : 'ring', value: str(e.value, 200) || '0', max: num(e.max, [0.0001, 1e9], 100),
        color: color(e.color, '#34D399'), track: color(e.track, '#334155'), thickness: num(e.thickness, [1, 100], 8), start: num(e.start, [-360, 360], -90) };
    default:
      return null;
  }
}

/** A design cleaned up for saving and drawing. `issues` says what was changed or dropped, so the person or the model can fix it. */
export function normalizeCanvas(input: unknown): { design: CanvasDesign; issues: string[] } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const issues: string[] = [];
  const width = Math.round(num(raw.width, [50, 1000], DEFAULT_CANVAS.width));
  const height = Math.round(num(raw.height, [50, 1000], DEFAULT_CANVAS.height));
  const bg = (raw.background ?? {}) as Record<string, unknown>;
  const list = Array.isArray(raw.layers) ? raw.layers : [];
  if (!Array.isArray(raw.layers)) issues.push('no layers list was given');
  const layers: Layer[] = [];
  list.forEach((item, i) => {
    const layer = normalizeLayer(item, { width, height }, i);
    if (!layer) { issues.push(`layer ${i + 1} has an unknown kind and was dropped (use shape, text, icon, image or progress)`); return; }
    if (layer.kind === 'image' && !layer.path) issues.push(`layer ${i + 1} (${layer.name}) needs an absolute picture path`);
    layers.push(layer);
  });
  if (layers.length > MAX_LAYERS) issues.push(`kept the first ${MAX_LAYERS} layers`);
  const tap = tapTarget(raw.tap);
  const design: CanvasDesign = {
    version: CANVAS_VERSION,
    name: str(raw.name, 40).trim() || 'My widget',
    width, height,
    background: { ...fill(bg, '#000000'), radius: num(bg.radius, [0, 200], 16), opacity: num(bg.opacity, [0, 1], 1) },
    ...(tap ? { tap } : {}),
    layers: layers.slice(0, MAX_LAYERS),
  };
  return { design, issues };
}

/** A new layer of a kind, placed in the middle, for the designer's Add buttons. */
export function newLayer(kind: LayerKind, design: { width: number; height: number }, index: number): Layer {
  const base = { kind, x: design.width / 2 - 40, y: design.height / 2 - 20, w: 80, h: 40, name: `${kind[0].toUpperCase()}${kind.slice(1)} ${index + 1}` };
  const extra: Record<LayerKind, Record<string, unknown>> = {
    shape: { shape: 'rect', fill: { color: '#334155' }, radius: 8 },
    text: { text: 'Text', size: 20 },
    icon: { icon: 'star', w: 40, h: 40 },
    image: { path: '' },
    progress: { value: '50', w: 60, h: 60 },
  };
  return normalizeLayer({ ...base, ...extra[kind] }, design, index) as Layer;
}
