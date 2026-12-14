/**
 * Cleans a canvas design for saving and drawing. Nothing is trusted as given: every field is clamped or replaced by a default, so a
 * design written by the model, imported from text or saved by an older version always draws.
 */
import { tapTarget } from './canvasTaps';
import {
  CANVAS_VERSION, DEFAULT_CANVAS, MAX_DEPTH, MAX_GLOBALS, MAX_LAYERS, MAX_NODES,
  type BlendMode, type Box, type CanvasDesign, type ClipShape, type ColorStop, type Fill, type FontFamily, type Global, type GroupLayout,
  type IconSet, type Layer, type LayerKind, type Shadow, type ShapeKind, type Stroke, type TextAlign,
} from './canvasTypes';

const SHAPES: ShapeKind[] = ['rect', 'oval', 'line', 'triangle', 'polygon', 'star', 'arc', 'crescent', 'path'];
const FONTS: FontFamily[] = ['sans', 'serif', 'mono', 'condensed', 'rounded'];
const ALIGNS: TextAlign[] = ['left', 'center', 'right'];
const SETS: IconSet[] = ['feather', 'material'];
const BLENDS: BlendMode[] = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'add', 'difference'];
const LAYOUTS: GroupLayout[] = ['free', 'row', 'column'];
const CLIPS: ClipShape[] = ['none', 'rect', 'oval'];
export const LAYER_KINDS: LayerKind[] = ['shape', 'text', 'icon', 'image', 'progress', 'chart', 'group', 'series'];
const HEX = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;
const SHORT_HEX = /^#[0-9a-f]{3}$/i;
const FORMULA = /^\$[\s\S]{1,400}\$$/;

const num = (v: unknown, [lo, hi]: [number, number], fallback: number): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const pick = <T extends string>(v: unknown, options: T[], fallback: T): T => ((options as string[]).includes(v as string) ? (v as T) : fallback);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
const bool = (v: unknown): boolean => v === true;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * #RGB, #RRGGBB and #AARRGGBB, any case, become capitals (#RGB grows to #RRGGBB); a formula between dollar signs (worked out at
 * each refresh, for example "$if(bi(level) < 20, #EF4444, #34D399)$") is kept as written; anything else is the fallback.
 */
export function color(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const t = v.trim();
  if (FORMULA.test(t)) return t;
  if (HEX.test(t)) return t.toUpperCase();
  if (SHORT_HEX.test(t)) return `#${t.slice(1).split('').map((c) => c + c).join('')}`.toUpperCase();
  return fallback;
}

/** A picture on the phone: an absolute path with no "..", a file:// address of one, or mi:cover for the music cover. */
export function imagePath(v: unknown): string {
  const raw = str(v, 400).trim();
  if (raw === 'mi:cover') return raw;
  if (FORMULA.test(raw)) return raw;
  const path = raw.replace(/^file:\/\//, '');
  if (!path.startsWith('/') || path.split('/').includes('..')) return '';
  return path;
}

export function fill(raw: unknown, fallback: string): Fill {
  const f = obj(raw);
  const out: Fill = { color: color(typeof raw === 'string' ? raw : f.color, fallback) };
  const g = obj(f.gradient);
  const colors = Array.isArray(g.colors) ? g.colors.map((c) => color(c, '')).filter(Boolean).slice(0, 5) : [];
  if (colors.length >= 2) out.gradient = { colors, angle: num(g.angle, [-360, 360], 90), ...(g.radial === true ? { radial: true } : {}) };
  return out;
}

function shadow(raw: unknown): Shadow | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = obj(raw);
  return { color: color(s.color, '#000000'), blur: num(s.blur, [0, 25], 4), dx: num(s.dx, [-20, 20], 0), dy: num(s.dy, [-20, 20], 2) };
}

function stroke(raw: unknown, width: number): Stroke | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = obj(raw);
  return { color: color(s.color, '#FFFFFF'), width: num(s.width, [0, 60], width) };
}

function stops(raw: unknown): ColorStop[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.map((s) => obj(s)).map((s) => ({ at: num(s.at, [-1e9, 1e9], NaN), color: color(s.color, '') }))
    .filter((s) => Number.isFinite(s.at) && s.color && !s.color.startsWith('$')).sort((a, b) => a.at - b.at).slice(0, 12);
  return out.length ? out : undefined;
}

/** Property formulas: only plain property names, each a $...$ formula. */
function overrides(raw: unknown): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(raw)).slice(0, 20)) {
    const t = str(v, 400).trim();
    if (/^[a-z][a-zA-Z]{0,15}$/.test(k) && !['kind', 'children', 'item', 'f', 'name', 'tap'].includes(k) && FORMULA.test(t)) out[k] = t;
  }
  return Object.keys(out).length ? out : undefined;
}

const optional = <T>(key: string, v: T | undefined): Record<string, T> => (v === undefined ? {} : { [key]: v });

function box(e: Record<string, unknown>, size: { width: number; height: number }, index: number): Box {
  const out: Box = {
    name: str(e.name, 40).trim() || `Layer ${index + 1}`,
    x: num(e.x, [-size.width, size.width * 2], 0),
    y: num(e.y, [-size.height, size.height * 2], 0),
    w: num(e.w, [1, size.width * 2], 80),
    h: num(e.h, [1, size.height * 2], 40),
    rotation: num(e.rotation, [-360, 360], 0),
    scale: num(e.scale, [0.1, 5], 1),
    opacity: num(e.opacity, [0, 1], 1),
    blur: num(e.blur, [0, 25], 0),
    blend: pick(e.blend, BLENDS, 'normal'),
    hidden: bool(e.hidden),
  };
  const tap = tapTarget(e.tap);
  if (tap) out.tap = tap;
  const visible = str(e.visible, 400).trim();
  if (visible) out.visible = visible;
  const f = overrides(e.f);
  if (f) out.f = f;
  return out;
}

/** Counts layers as they are cleaned, so groups and series cannot grow a design past what the phone can draw. */
interface Budget { left: number; issues: string[] }

function shapeLayer(b: Box, e: Record<string, unknown>): Layer {
  return { ...b, kind: 'shape', shape: pick(e.shape, SHAPES, 'rect'), fill: fill(e.fill ?? e.color, '#FFFFFF'), radius: num(e.radius, [0, 400], 0),
    ...optional('stroke', stroke(e.stroke, 2)), ...optional('shadow', shadow(e.shadow)),
    sides: Math.round(num(e.sides, [3, 12], 5)), inner: num(e.inner, [0.1, 0.9], 0.5), start: num(e.start, [-360, 360], -90),
    sweep: num(e.sweep, [-360, 360], 270), cut: num(e.cut, [0.05, 0.95], 0.6),
    d: /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/.test(str(e.d, 4000)) ? str(e.d, 4000).trim() : '',
    vw: num(e.vw, [1, 10000], 24), vh: num(e.vh, [1, 10000], 24) };
}

function textLayer(b: Box, e: Record<string, unknown>): Layer {
  const fontFile = imagePath(e.fontFile);
  return { ...b, kind: 'text', text: str(e.text, 1000), font: pick(e.font, FONTS, 'sans'), ...(/\.(ttf|otf)$/i.test(fontFile) ? { fontFile } : {}),
    size: num(e.size, [4, 300], 18), bold: bool(e.bold), italic: bool(e.italic), color: color(e.color, '#FFFFFF'),
    align: pick(e.align, ALIGNS, 'left'), maxLines: Math.round(num(e.maxLines, [1, 30], 1)), ...optional('shadow', shadow(e.shadow)),
    ...optional('outline', stroke(e.outline, 1)), curve: num(e.curve, [-360, 360], 0), skew: num(e.skew, [-1, 1], 0), spacing: num(e.spacing, [-0.3, 2], 0) };
}

function chartLayer(b: Box, e: Record<string, unknown>): Layer {
  const bound = (v: unknown): string => {
    const t = typeof v === 'number' ? String(v) : str(v, 400).trim();
    return (t !== '' && Number.isFinite(Number(t))) || FORMULA.test(t) ? t : 'auto';
  };
  const hl = str(e.hl, 400).trim();
  return { ...b, kind: 'chart', style: pick(e.style, ['bars', 'line', 'area'], 'bars'), values: str(e.values, 600) || '1,3,2,5,4',
    min: bound(e.min), max: bound(e.max), color: color(e.color, '#38BDF8'), ...optional('stops', stops(e.stops)),
    track: color(e.track, '#00000000'), thickness: num(e.thickness, [0.5, 40], 3), gap: num(e.gap, [0, 0.9], 0.25),
    ...(hl ? { hl } : {}), hlColor: color(e.hlColor, '#FFFFFF') };
}

/** Where a layer sits while cleaning: the box it is placed in, how deep in groups, and how many layers the design may still hold. */
interface Walk { size: { width: number; height: number }; depth: number; spend: Budget }
type Build = (b: Box, e: Record<string, unknown>, w: Walk) => Layer;

function group(b: Box, e: Record<string, unknown>, w: Walk): Layer {
  if (w.depth >= MAX_DEPTH) {
    w.spend.issues.push(`${b.name}: groups may sit ${MAX_DEPTH} deep, so its layers were dropped`);
    return { ...b, kind: 'group', children: [], layout: 'free', gap: 0, clip: 'none', radius: 0 };
  }
  const inner: Walk = { size: { width: b.w, height: b.h }, depth: w.depth + 1, spend: w.spend };
  const children = (Array.isArray(e.children) ? e.children : []).map((item, index) => normalizeLayer(item, { ...inner, index })).filter((l): l is Layer => l !== null);
  return { ...b, kind: 'group', children, layout: pick(e.layout, LAYOUTS, 'free'), gap: num(e.gap, [0, 200], 0), clip: pick(e.clip, CLIPS, 'none'),
    radius: num(e.radius, [0, 400], 0), ...(e.fill ? { fill: fill(e.fill, '#00000000') } : {}) };
}

function series(b: Box, e: Record<string, unknown>, w: Walk): Layer {
  const item = w.depth < MAX_DEPTH ? normalizeLayer(e.item, { ...w, depth: w.depth + 1, index: 0 }) : null;
  const given = str(e.count, 400).trim();
  // A number, typed or as text like "13", or a formula giving one.
  const count = typeof e.count === 'number' || /^\d+$/.test(given) ? String(Math.round(num(Number(e.count), [0, 60], 7)))
    : FORMULA.test(given) ? given : '7';
  return { ...b, kind: 'series', item: item ?? textLayer(box({ name: 'Item', w: 40, h: 20 }, w.size, 0), { text: '$sx(index)$' }), count,
    cols: Math.round(num(e.cols, [1, 60], 60)), dx: num(e.dx, [-1000, 1000], 44), dy: num(e.dy, [-1000, 1000], 0) };
}

const BUILD: Record<LayerKind, Build> = {
  shape: (b, e) => shapeLayer(b, e),
  text: (b, e) => textLayer(b, e),
  icon: (b, e) => ({ ...b, kind: 'icon', icon: str(e.icon, 400).trim() || 'circle', set: pick(e.set, SETS, 'feather'), color: color(e.color, '#FFFFFF'), ...optional('shadow', shadow(e.shadow)) }),
  image: (b, e) => ({ ...b, kind: 'image', path: imagePath(e.path), radius: num(e.radius, [0, 400], 0), fit: e.fit === 'contain' ? 'contain' : 'cover',
    ...(color(e.tint, '') ? { tint: color(e.tint, '') } : {}), sat: num(e.sat, [0, 2], 1) }),
  progress: (b, e) => ({ ...b, kind: 'progress', style: e.style === 'bar' ? 'bar' : 'ring', value: str(e.value, 400) || '0', max: num(e.max, [0.0001, 1e9], 100),
    color: color(e.color, '#34D399'), track: color(e.track, '#334155'), thickness: num(e.thickness, [1, 100], 8), start: num(e.start, [-360, 360], -90),
    sweep: num(e.sweep, [1, 360], 360), ...optional('stops', stops(e.stops)) }),
  chart: (b, e) => chartLayer(b, e),
  group,
  series,
};

/** One layer, or null when its kind is unknown or the design is full. Groups and series are cleaned down to MAX_DEPTH. */
export function normalizeLayer(raw: unknown, at: Partial<Walk> & { size: Walk['size']; index: number }): Layer | null {
  const e = obj(raw);
  const w: Walk = { size: at.size, depth: at.depth ?? 0, spend: at.spend ?? { left: MAX_NODES, issues: [] } };
  if (!LAYER_KINDS.includes(e.kind as LayerKind)) return null;
  if (w.spend.left <= 0) { w.spend.issues.push(`${str(e.name, 40) || `layer ${at.index + 1}`} was dropped: a design may hold ${MAX_NODES} layers in all`); return null; }
  w.spend.left -= 1;
  return BUILD[e.kind as LayerKind](box(e, at.size, at.index), e, w);
}

function globals(raw: unknown, issues: string[]): Global[] {
  const out: Global[] = [];
  for (const g of (Array.isArray(raw) ? raw : []).map(obj)) {
    const name = str(g.name, 24).trim();
    if (!/^[a-zA-Z][\w]*$/.test(name) || out.some((o) => o.name === name)) { issues.push(`a global needs a new name of letters and numbers: "${name}" was dropped`); continue; }
    const kind = pick(g.kind, ['switch', 'list', 'text', 'number'], 'text');
    const options = Array.isArray(g.options) ? g.options.map((o) => str(o, 60)).filter(Boolean).slice(0, 12) : undefined;
    let value = str(g.value, 200);
    if (kind === 'switch') value = ['1', 'true', 'on'].includes(value.toLowerCase()) ? '1' : '0';
    if (kind === 'number') value = String(num(value, [-1e9, 1e9], 0));
    if (kind === 'list' && options?.length && !options.includes(value)) value = options[0];
    out.push({ name, kind, value, ...(kind === 'list' && options?.length ? { options } : {}) });
  }
  if (out.length > MAX_GLOBALS) issues.push(`kept the first ${MAX_GLOBALS} globals`);
  return out.slice(0, MAX_GLOBALS);
}

const newId = (): string => `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** A design cleaned up for saving and drawing. `issues` says what was changed or dropped, so the person or the model can fix it. */
export function normalizeCanvas(input: unknown): { design: CanvasDesign; issues: string[] } {
  const raw = obj(input);
  const issues: string[] = [];
  const width = Math.round(num(raw.width, [50, 1000], DEFAULT_CANVAS.width));
  const height = Math.round(num(raw.height, [50, 1000], DEFAULT_CANVAS.height));
  const bg = obj(raw.background);
  const list = Array.isArray(raw.layers) ? raw.layers : [];
  if (!Array.isArray(raw.layers)) issues.push('no layers list was given');
  const budget: Budget = { left: MAX_NODES, issues };
  const layers: Layer[] = [];
  list.slice(0, MAX_LAYERS).forEach((item, i) => {
    const layer = normalizeLayer(item, { size: { width, height }, index: i, spend: budget });
    if (!layer) { if (!LAYER_KINDS.includes(obj(item).kind as LayerKind)) issues.push(`layer ${i + 1} has an unknown kind and was dropped (use ${LAYER_KINDS.join(', ')})`); return; }
    if (layer.kind === 'image' && !layer.path) issues.push(`layer ${i + 1} (${layer.name}) needs an absolute picture path or mi:cover`);
    layers.push(layer);
  });
  if (list.length > MAX_LAYERS) issues.push(`kept the first ${MAX_LAYERS} layers`);
  const tap = tapTarget(raw.tap);
  const id = /^[\w-]{1,40}$/.test(str(raw.id, 40)) ? str(raw.id, 40) : newId();
  const design: CanvasDesign = {
    version: CANVAS_VERSION,
    id,
    name: str(raw.name, 40).trim() || 'My widget',
    width, height,
    background: { ...fill(bg, '#000000'), radius: num(bg.radius, [0, 200], 16), opacity: num(bg.opacity, [0, 1], 1) },
    ...(tap ? { tap } : {}),
    globals: globals(raw.globals, issues),
    layers,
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
    chart: { values: '1,3,2,5,4,6', w: 160, h: 60, x: design.width / 2 - 80, y: design.height / 2 - 30 },
    group: { w: 120, h: 60, children: [] },
    series: { item: { kind: 'shape', shape: 'oval', w: 12, h: 12, fill: { color: '#94A3B8' } }, count: 5, dx: 18, w: 90, h: 12 },
  };
  return normalizeLayer({ ...base, ...extra[kind] }, { size: design, index }) as Layer;
}

/** Every layer in a design, groups and series items included, with the list it sits in. */
export function eachLayer(layers: Layer[], visit: (l: Layer) => void): void {
  for (const l of layers) {
    visit(l);
    if (l.kind === 'group') eachLayer(l.children, visit);
    if (l.kind === 'series') eachLayer([l.item], visit);
  }
}
