/**
 * Turns a canvas design into what the phone draws: formulas worked out as far as the app can (live markers are left for what
 * changes while the app is closed), icons turned into font glyphs, series copied out, group rows and columns laid out, and hidden
 * layers left out. The result is plain JSON for the native renderer (AtlasCanvasRenderer.kt) and for the preview.
 */
import { readCanvasData } from './canvasData';
import { color as cleanColor } from './canvasNormalize';
import { deviceNow, readSources, sourcesNamed, type CanvasPermission } from './canvasSources';
import { MAX_NODES, type CanvasDesign, type ColorStop, type Fill, type IconSet, type Layer, type Shadow, type Stroke } from './canvasTypes';
import { dataNeeds, formulaValue, liveUse, segments, expandText, type LiveUse } from './formula';
import { callsIn, parse, type Node } from './formulaAst';
import { toNumber, toText, truthy, type FormulaContext, type Value } from './values';

type Placed = {
  name: string; x: number; y: number; w: number; h: number; rot: number; sc: number; op: number; blur?: number; blend?: string; tap?: string;
  /** A live visibility formula, worked out by the phone. */
  vis?: string;
  /** Live property formulas, by the render's own property names. */
  f?: Record<string, string>;
};

export type RenderLayer =
  | (Placed & { k: 'shape'; shape: string; fill: Fill; radius: number; stroke?: Stroke; shadow?: Shadow; sides: number; inner: number; start: number; sweep: number; cut: number; d?: string; vw: number; vh: number })
  | (Placed & { k: 'text'; text: string; font: string; fontFile?: string; size: number; bold: boolean; italic: boolean; color: string; align: string; lines: number; shadow?: Shadow; outline?: Stroke; curve: number; skew: number; spacing: number })
  | (Placed & { k: 'icon'; glyph: number; fontAsset: string; color: string; shadow?: Shadow; icon?: string; glyphs?: Record<string, number> })
  | (Placed & { k: 'image'; path: string; radius: number; fit: 'cover' | 'contain'; tint?: string; sat: number })
  | (Placed & { k: 'progress'; style: 'ring' | 'bar'; value: string; max: number; color: string; track: string; thick: number; start: number; sweep: number; stops?: ColorStop[] })
  | (Placed & { k: 'chart'; style: string; values: string; min: string; max: string; color: string; stops?: ColorStop[]; track: string; thick: number; gap: number; hl?: string; hlColor: string })
  | (Placed & { k: 'group'; children: RenderLayer[]; clip: string; radius: number; fill?: Fill });

export interface CanvasRender {
  v: 3;
  id: string;
  name: string;
  w: number;
  h: number;
  bg: Fill & { radius: number; opacity: number };
  tap?: string;
  /** The design's globals as designed; the phone keeps each placed widget's own values on top. */
  globals: Record<string, string>;
  /** List globals' choices, for cycle: taps. */
  lists?: Record<string, string[]>;
  layers: RenderLayer[];
  live: LiveUse;
  errors: string[];
}

const FONT_ASSETS: Record<IconSet, string> = { feather: 'fonts/Feather.ttf', material: 'fonts/MaterialIcons.ttf' };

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

/** Layer property names that the render calls something else. */
const RENDER_NAME: Record<string, string> = { rotation: 'rot', opacity: 'op', scale: 'sc', thickness: 'thick', maxLines: 'lines', fill: 'fill.color' };
const isMarker = (v: Value): boolean => typeof v === 'string' && v.includes('\u0001x:');
const asFormula = (t: string): string => (t.trim().startsWith('$') ? t.trim() : `$${t}$`);

class Run {
  nodes = 0;
  constructor(public errors: string[]) {}
}

/** What drawing one layer needs: the formula context, the run's counts and errors, and where this layer's errors go. */
interface Env { ctx: FormulaContext; run: Run; onError: (e: string) => void }

/** One whole-formula property ("$...$"): its value now, or a live marker. */
function whole(t: string, ctx: FormulaContext, onError: (e: string) => void): Value {
  const seg = segments(asFormula(t)).find((s) => 'formula' in s) as { formula: string } | undefined;
  if (!seg) return t;
  const issues: string[] = [];
  try {
    const v = formulaValue(seg.formula, ctx, issues);
    issues.forEach(onError);
    return v;
  } catch (e) {
    onError(`${t}: ${e instanceof Error ? e.message : String(e)}`);
    return '';
  }
}

/** A color, or a color formula: worked out now when it can be, else left live for the phone. */
function colorOf(c: string, ctx: FormulaContext, onError: (e: string) => void): string {
  if (!c.startsWith('$')) return c;
  const v = whole(c, ctx, onError);
  if (isMarker(v)) return toText(v);
  const out = cleanColor(toText(v).trim(), '');
  if (!out || out.startsWith('$')) { onError(`${c} did not give a color like #RRGGBB`); return '#FFFFFF'; }
  return out;
}

/** Applies the layer's property formulas: values known now go into the layer, live ones to the phone. */
function withOverrides(l: Layer, ctx: FormulaContext, onError: (e: string) => void): { layer: Layer; live?: Record<string, string> } {
  if (!l.f) return { layer: l };
  const layer = { ...l } as Record<string, unknown>;
  const live: Record<string, string> = {};
  for (const [key, src] of Object.entries(l.f)) {
    const v = whole(src, ctx, onError);
    if (isMarker(v)) { live[RENDER_NAME[key] ?? key] = toText(v); continue; }
    const current = key === 'fill' ? (l as { fill?: Fill }).fill?.color : layer[key];
    if (current === undefined && !['tint', 'stroke'].includes(key)) { onError(`a ${l.kind} layer has no property named ${key}`); continue; }
    try {
      if (key === 'fill') layer.fill = { color: cleanColor(toText(v), '#FFFFFF') };
      else layer[key] = typeof current === 'number' ? toNumber(v) : typeof current === 'boolean' ? truthy(v) : toText(v);
    } catch (e) {
      onError(`${key}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { layer: layer as unknown as Layer, ...(Object.keys(live).length ? { live } : {}) };
}

function place(l: Layer, live: Record<string, string> | undefined): Placed {
  return {
    name: l.name, x: l.x, y: l.y, w: l.w, h: l.h, rot: l.rotation, sc: l.scale, op: l.opacity,
    ...(l.blur ? { blur: l.blur } : {}), ...(l.blend !== 'normal' ? { blend: l.blend } : {}), ...(l.tap ? { tap: l.tap } : {}), ...(live ? { f: live } : {}),
  };
}

/** Icon names written as text inside a live icon formula, so the phone can show whichever one it works out. */
function iconNames(src: string): string[] {
  const out: string[] = [];
  const walk = (n: Node): void => {
    if (n.t === 'lit' && typeof n.v === 'string') out.push(n.v);
    if (n.t === 'call') n.args.forEach(walk);
    if (n.t === 'bin') { walk(n.a); walk(n.b); }
  };
  for (const s of segments(asFormula(src))) if ('formula' in s) { try { walk(parse(s.formula)); } catch { /* reported when worked out */ } }
  return out;
}

function iconLayer(l: Extract<Layer, { kind: 'icon' }>, p: Placed, { ctx, onError }: Env): RenderLayer | null {
  const c = colorOf(l.color, ctx, onError);
  const shadow = l.shadow ? { shadow: { ...l.shadow, color: colorOf(l.shadow.color, ctx, onError) } } : {};
  const name = l.icon.startsWith('$') ? whole(l.icon, ctx, onError) : l.icon;
  if (isMarker(name)) {
    const glyphs: Record<string, number> = {};
    for (const n of iconNames(l.icon)) { const g = iconGlyph(l.set, n); if (g !== null) glyphs[n] = g; }
    return { ...p, k: 'icon', glyph: 0x20, fontAsset: FONT_ASSETS[l.set], color: c, icon: toText(name), glyphs, ...shadow };
  }
  const glyph = iconGlyph(l.set, toText(name).trim());
  if (glyph === null) { onError(`there is no ${l.set} icon named ${toText(name)}`); return null; }
  return { ...p, k: 'icon', glyph, fontAsset: FONT_ASSETS[l.set], color: c, ...shadow };
}

/** Lays a row or column out: each child after the one before, with the group's gap between. */
function laidOut(children: RenderLayer[], layout: string, gap: number): RenderLayer[] {
  if (layout === 'free') return children;
  let at = 0;
  return children.map((c) => {
    const moved = layout === 'row' ? { ...c, x: at } : { ...c, y: at };
    at += (layout === 'row' ? c.w : c.h) + gap;
    return moved;
  });
}

function seriesLayer(l: Extract<Layer, { kind: 'series' }>, p: Placed, { ctx, run, onError }: Env): RenderLayer {
  let count = 0;
  const v = whole(l.count, ctx, onError);
  try { count = Math.max(0, Math.min(60, Math.round(toNumber(isMarker(v) ? 0 : v)))); } catch { onError(`${l.count} is not a number of copies`); }
  if (isMarker(v)) onError('a series needs a count that is known at each refresh, not one that changes in between');
  const children: RenderLayer[] = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % l.cols;
    const row = Math.floor(i / l.cols);
    const inner = { ...ctx, series: { index: i, count } };
    const item = { ...l.item, x: l.item.x + col * l.dx, y: l.item.y + col * l.dy + row * (l.item.h + 4) } as Layer;
    const r = renderLayer(item, inner, run);
    if (r) children.push(r);
  }
  return { ...p, k: 'group', children, clip: 'none', radius: 0 };
}

function shapeLayer(l: Extract<Layer, { kind: 'shape' }>, p: Placed, c: (v: string) => string): RenderLayer {
  return { ...p, k: 'shape', shape: l.shape, fill: fillOf(l.fill, c), radius: l.radius, ...tinted('stroke', l.stroke, c), ...tinted('shadow', l.shadow, c), sides: l.sides, inner: l.inner, start: l.start, sweep: l.sweep, cut: l.cut,
    ...(l.shape === 'path' ? { d: l.d } : {}), vw: l.vw, vh: l.vh };
}

const fillOf = (f: Fill, c: (v: string) => string): Fill => ({ color: c(f.color), ...(f.gradient ? { gradient: { ...f.gradient, colors: f.gradient.colors.map(c) } } : {}) });
const tinted = <T extends { color: string }>(key: string, v: T | undefined, c: (v: string) => string): Record<string, T> => (v ? { [key]: { ...v, color: c(v.color) } } : {});

type Kind<K extends Layer['kind']> = Extract<Layer, { kind: K }>;
interface Draw { p: Placed; env: Env; c: (v: string) => string; text: (t: string) => string }

function textLayer(l: Kind<'text'>, { p, c, text }: Draw): RenderLayer {
  return { ...p, k: 'text', text: text(l.text), font: l.font, ...(l.fontFile ? { fontFile: l.fontFile } : {}), size: l.size, bold: l.bold, italic: l.italic,
    color: c(l.color), align: l.align, lines: l.maxLines, ...tinted('shadow', l.shadow, c), ...tinted('outline', l.outline, c), curve: l.curve, skew: l.skew, spacing: l.spacing };
}

function imageLayer(l: Kind<'image'>, { p, c, env }: Draw): RenderLayer | null {
  const path = l.path.startsWith('$') ? toText(whole(l.path, env.ctx, env.onError)) : l.path;
  if (!path || isMarker(path)) { env.onError(path ? 'a picture path must be known at each refresh' : 'no picture chosen'); return null; }
  return { ...p, k: 'image', path, radius: l.radius, fit: l.fit, ...(l.tint ? { tint: c(l.tint) } : {}), sat: l.sat };
}

function chartLayer(l: Kind<'chart'>, { p, c, text }: Draw): RenderLayer {
  return { ...p, k: 'chart', style: l.style, values: text(l.values), min: l.min === 'auto' ? 'auto' : text(l.min), max: l.max === 'auto' ? 'auto' : text(l.max),
    color: c(l.color), ...(l.stops ? { stops: l.stops } : {}), track: c(l.track), thick: l.thickness, gap: l.gap, ...(l.hl ? { hl: text(asFormula(l.hl)) } : {}), hlColor: c(l.hlColor) };
}

function groupLayer(l: Kind<'group'>, { p, c, env }: Draw): RenderLayer {
  const children = l.children.map((child) => renderLayer(child, env.ctx, env.run)).filter((r): r is RenderLayer => r !== null);
  return { ...p, k: 'group', children: laidOut(children, l.layout, l.gap), clip: l.clip, radius: l.radius, ...(l.fill ? { fill: fillOf(l.fill, c) } : {}) };
}

function build(l: Layer, d: Draw): RenderLayer | null {
  switch (l.kind) {
    case 'shape': return shapeLayer(l, d.p, d.c);
    case 'text': return textLayer(l, d);
    case 'icon': return iconLayer(l, d.p, d.env);
    case 'image': return imageLayer(l, d);
    case 'progress':
      return { ...d.p, k: 'progress', style: l.style, value: d.text(l.value), max: l.max, color: d.c(l.color), track: d.c(l.track), thick: l.thickness, start: l.start,
        sweep: l.sweep, ...(l.stops ? { stops: l.stops } : {}) };
    case 'chart': return chartLayer(l, d);
    case 'group': return groupLayer(l, d);
    case 'series': return seriesLayer(l, d.p, d.env);
    default: return null;
  }
}

/** One layer drawn with a context, or null when it is hidden, fails, or the design is past what the phone may draw. */
export function renderLayer(raw: Layer, ctx: FormulaContext, run: Run): RenderLayer | null {
  if (raw.hidden) return null;
  run.nodes += 1;
  if (run.nodes > MAX_NODES) { if (run.nodes === MAX_NODES + 1) run.errors.push(`only the first ${MAX_NODES} layers are drawn`); return null; }
  const onError = (e: string): void => { run.errors.push(`${raw.name}: ${e}`); };
  let vis: string | undefined;
  if (raw.visible) {
    const v = whole(raw.visible, ctx, onError);
    if (isMarker(v)) vis = toText(v);
    else if (!truthy(v)) return null;
  }
  const { layer, live } = withOverrides(raw, ctx, onError);
  const p: Placed = { ...place(layer, live), ...(vis ? { vis } : {}) };
  const text = (t: string): string => { const r = expandText(t, ctx); r.errors.forEach(onError); return r.text; };
  return build(layer, { p, env: { ctx, run, onError }, c: (v) => colorOf(v, ctx, onError), text });
}

/** Every string inside the render, to find the live markers in it. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

/** The design drawn with a given context. Pure, so the preview, the tool and the tests all see the same result. */
export function renderWith(design: CanvasDesign, ctx: FormulaContext): CanvasRender {
  const run = new Run([]);
  const globals = Object.fromEntries(design.globals.map((g) => [g.name, g.value]));
  const inner: FormulaContext = { ...ctx, globals: { ...globals, ...(ctx.globals ?? {}) } };
  const layers = design.layers.map((l) => renderLayer(l, inner, run)).filter((l): l is RenderLayer => l !== null);
  const bgError = (e: string): void => { run.errors.push(`Background: ${e}`); };
  const c = (v: string): string => colorOf(v, inner, bgError);
  const bg = { ...design.background, ...fillOf(design.background, c) };
  const lists = Object.fromEntries(design.globals.filter((g) => g.options?.length).map((g) => [g.name, g.options as string[]]));
  return {
    v: 3, id: design.id, name: design.name, w: design.width, h: design.height, bg, ...(design.tap ? { tap: design.tap } : {}),
    globals, ...(Object.keys(lists).length ? { lists } : {}), layers, live: liveUse(strings([layers, bg]).join('')), errors: Array.from(new Set(run.errors)),
  };
}

/** Each top layer of a design drawn on its own, null where it is hidden: one entry per layer, for finding what was tapped. */
export function eachDrawn(design: CanvasDesign, ctx: FormulaContext): Array<RenderLayer | null> {
  const run = new Run([]);
  const globals = Object.fromEntries(design.globals.map((g) => [g.name, g.value]));
  const inner: FormulaContext = { ...ctx, globals: { ...globals, ...(ctx.globals ?? {}) } };
  return design.layers.map((l) => renderLayer(l, inner, run));
}

/** Every formula of a design (texts, values, colors, icons, paths, property formulas, visibility), to find what it reads. */
export function designTexts(design: CanvasDesign): string[] {
  const out: string[] = [design.background.color, ...(design.background.gradient?.colors ?? [])];
  const visit = (l: Layer): void => {
    out.push(...Object.values(l.f ?? {}), l.visible ? asFormula(l.visible) : '');
    switch (l.kind) {
      case 'text': out.push(l.text, l.color); break;
      case 'progress': out.push(l.value, l.color, l.track); break;
      case 'icon': out.push(l.icon, l.color); break;
      case 'shape': out.push(l.fill.color, ...(l.fill.gradient?.colors ?? [])); break;
      case 'image': out.push(l.path); break;
      case 'chart': out.push(l.values, l.min, l.max, l.color, l.hl ? asFormula(l.hl) : ''); break;
      case 'group': l.children.forEach(visit); break;
      case 'series': out.push(l.count); visit(l.item); break;
    }
  };
  design.layers.forEach(visit);
  return out.filter((t) => t && t.includes('$'));
}

/** Function names a design calls, for help and checks. */
export function designCalls(design: CanvasDesign): Set<string> {
  const names = new Set<string>();
  for (const t of designTexts(design)) for (const s of segments(t)) if ('formula' in s) { try { callsIn(parse(s.formula), names); } catch { /* reported elsewhere */ } }
  return names;
}

/** What the phone itself knows now (system, network, music, notifications), for the preview. Empty where it cannot say. */
export async function phoneNow(): Promise<FormulaContext['phone']> {
  try {
    const { NativeModules } = require('react-native');
    const read = NativeModules?.AtlasWidgets?.canvasPhoneNow as (() => Promise<string>) | undefined;
    return read ? JSON.parse(await read()) : undefined;
  } catch {
    return undefined;
  }
}

/** Reads what the design needs (its data sources, weather, calendar, web pages, battery, storage) and draws it. */
export async function resolveCanvas(design: CanvasDesign, granted: ReadonlySet<CanvasPermission>, now = new Date()): Promise<{ render: CanvasRender; ctx: FormulaContext }> {
  const texts = designTexts(design);
  const [sources, device, data, phone] = await Promise.all([
    readSources(sourcesNamed(texts), granted), deviceNow(), readCanvasData(dataNeeds(texts), granted), phoneNow(),
  ]);
  const ctx: FormulaContext = { now, sources, ...device, data, ...(phone ? { phone } : {}) };
  return { render: renderWith(design, ctx), ctx };
}
