/**
 * The pure parts of touching the widget preview: which layer a point falls on, what a switch tap does to the widget's own values
 * (the same rules as the phone's AtlasCanvasTaps.applyGlobal), and a layer moved or resized by a drag or a pinch.
 */
import type { Global, Layer } from './canvasTypes';
import type { RenderLayer } from './resolveCanvas';

export interface Point { x: number; y: number }

/** True when the point (canvas units) falls inside the layer, allowing for its turn and size. */
export function inside(l: Pick<RenderLayer, 'x' | 'y' | 'w' | 'h' | 'rot' | 'sc'>, p: Point): boolean {
  const cx = l.x + l.w / 2;
  const cy = l.y + l.h / 2;
  const a = (-(l.rot || 0) * Math.PI) / 180;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const sc = l.sc || 1;
  const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / sc;
  const ly = (dx * Math.sin(a) + dy * Math.cos(a)) / sc;
  return Math.abs(lx) <= l.w / 2 && Math.abs(ly) <= l.h / 2;
}

/** The index of the topmost shown layer under the point, or null. `drawn` has one entry per layer, null where hidden. */
export function topAt(drawn: Array<RenderLayer | null>, p: Point): number | null {
  for (let i = drawn.length - 1; i >= 0; i -= 1) {
    const l = drawn[i];
    if (l && inside(l, p)) return i;
  }
  return null;
}

/** What a tap there does: the top shown layer's own tap, or the widget's. */
export function tapAt(drawn: Array<RenderLayer | null>, p: Point, widgetTap?: string): string | undefined {
  for (let i = drawn.length - 1; i >= 0; i -= 1) {
    const l = drawn[i];
    if (l?.tap && inside(l, p)) return l.tap;
  }
  return widgetTap;
}

export const isSwitchTap = (tap?: string): boolean => !!tap && /^(toggle|cycle|set):/.test(tap);

const truthy = (v: string): boolean => !['', '0', 'false'].includes(v.trim().toLowerCase());

/** The widget's values after a switch tap: toggle flips 1 and 0, cycle steps through a list global's options, set sets one. */
export function applySwitch(values: Record<string, string>, globals: Global[], tap: string): Record<string, string> {
  const cut = (t: string, by: string): [string, string] => { const i = t.indexOf(by); return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i + 1)]; };
  const [kind, rest] = cut(tap, ':');
  const out = { ...values };
  if (kind === 'toggle') out[rest] = truthy(out[rest] ?? '') ? '0' : '1';
  if (kind === 'cycle') {
    const options = globals.find((g) => g.name === rest)?.options ?? [];
    if (options.length) out[rest] = options[(options.indexOf(out[rest]) + 1) % options.length];
  }
  if (kind === 'set') {
    const [name, value] = cut(rest, '=');
    out[name] = value;
  }
  return out;
}

const round = (n: number): number => Math.round(n * 10) / 10;

/** The patch for a layer dragged by (dx, dy) canvas units. */
export function movedBy(l: Pick<Layer, 'x' | 'y'>, dx: number, dy: number): { x: number; y: number } {
  return { x: round(l.x + dx), y: round(l.y + dy) };
}

/** The patch for a layer pinched by a factor, growing or shrinking around its middle, never below 4 units. */
export function resizedBy(l: Pick<Layer, 'x' | 'y' | 'w' | 'h'>, factor: number): { x: number; y: number; w: number; h: number } {
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const w = Math.max(4, l.w * f);
  const h = Math.max(4, l.h * f);
  return { x: round(l.x - (w - l.w) / 2), y: round(l.y - (h - l.h) / 2), w: round(w), h: round(h) };
}

/** Distance between two touches, for a pinch. */
export const spread = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
