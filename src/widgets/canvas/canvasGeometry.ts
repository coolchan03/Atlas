/**
 * Shape outlines, chart scaling and value colors for the canvas widget, kept apart from drawing so the in-app preview and the
 * phone's renderer (AtlasCanvasRenderer.kt, which follows the same rules) draw the same thing. Outlines are SVG path data in the
 * layer's own box, from (0, 0) to (w, h).
 */
import type { ColorStop } from './canvasTypes';

/** A layer's box size. */
export interface Size { w: number; h: number }
export interface ShapeParams { sides: number; inner: number; start: number; sweep: number; cut: number }

const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const pt = (x: number, y: number): string => `${r3(x)} ${r3(y)}`;

/** Points around the box's oval, the first at 12 o'clock, alternating between the edge and `inner` of the way in when inner < 1. */
function ring({ w, h }: Size, count: number, inner = 1): string {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const r = i % 2 === 1 ? inner : 1;
    out.push(`${i ? 'L' : 'M'}${pt(w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2)}`);
  }
  return `${out.join(' ')} Z`;
}

/** An open arc along the box's oval, inset by half the line width, from `start` degrees (3 o'clock, clockwise) for `sweep` degrees. */
export function arcPath({ w, h }: Size, { start, sweep, width }: { start: number; sweep: number; width: number }): string {
  const rx = Math.max(0, w / 2 - width / 2);
  const ry = Math.max(0, h / 2 - width / 2);
  const s = Math.max(-360, Math.min(360, sweep));
  const at = (deg: number): string => pt(w / 2 + rx * Math.cos((deg * Math.PI) / 180), h / 2 + ry * Math.sin((deg * Math.PI) / 180));
  const dir = s >= 0 ? 1 : 0;
  if (Math.abs(s) >= 359.99) return `M${at(start)} A${pt(rx, ry)} 0 1 ${dir} ${at(start + s / 2)} A${pt(rx, ry)} 0 1 ${dir} ${at(start)}`;
  return `M${at(start)} A${pt(rx, ry)} 0 ${Math.abs(s) > 180 ? 1 : 0} ${dir} ${at(start + s)}`;
}

/** A crescent: the oval with an equal oval cut out of its left side; `cut` is how much of the width is left lit, on the right. */
function crescent({ w, h }: Size, cut: number): string {
  const d = 2 * Math.min(0.95, Math.max(0.05, cut));
  const x = 1 - d / 2;
  const y = Math.sqrt(Math.max(0, 1 - (d * d) / 4));
  const toBox = (ux: number, uy: number): string => pt(((ux + 1) * w) / 2, ((uy + 1) * h) / 2);
  const radii = pt(w / 2, h / 2);
  return `M${toBox(x - 1, -y)} A${radii} 0 1 1 ${toBox(x - 1, y)} A${radii} 0 0 0 ${toBox(x - 1, -y)} Z`;
}

/** The outline of a shape that is not a plain rectangle, oval, line or SVG path; empty for those. */
export function shapePath(shape: string, size: Size, p: ShapeParams): string {
  const { w, h } = size;
  switch (shape) {
    case 'triangle': return `M${pt(w / 2, 0)} L${pt(w, h)} L${pt(0, h)} Z`;
    case 'polygon': return ring(size, Math.max(3, Math.min(12, Math.round(p.sides))));
    case 'star': return ring(size, 2 * Math.max(3, Math.min(12, Math.round(p.sides))), Math.max(0.1, Math.min(0.9, p.inner)));
    case 'crescent': return crescent(size, p.cut);
    default: return '';
  }
}

/** The color for a value: the stop with the highest `at` the value reaches, or the fallback below every stop. */
export function stopColor(stops: ColorStop[] | undefined, value: number, fallback: string): string {
  let out = fallback;
  let best = -Infinity;
  for (const s of stops ?? []) if (value >= s.at && s.at >= best) { best = s.at; out = s.color; }
  return out;
}

/** Numbers from a comma list; anything that is not a number counts as 0. At most 200. */
export function chartValues(text: string): number[] {
  if (!text.trim()) return [];
  return text.split(',').slice(0, 200).map((v) => { const n = Number(v.trim()); return Number.isFinite(n) ? n : 0; });
}

/** The chart's bottom and top: given numbers, or "auto" for 0 (or the lowest value below 0) and the highest value (at least bottom + 1). */
export function chartRange(values: number[], min: string, max: string): { lo: number; hi: number } {
  const lowest = Math.min(0, ...values);
  const lo = min === 'auto' || !Number.isFinite(Number(min)) || min.trim() === '' ? lowest : Number(min);
  const hiRaw = max === 'auto' || !Number.isFinite(Number(max)) || max.trim() === '' ? Math.max(...values, lo + 1) : Number(max);
  return { lo, hi: hiRaw > lo ? hiRaw : lo + 1 };
}

export type Range = { lo: number; hi: number };

/** Each bar's box inside a chart w by h: equal slots, `gap` the empty share of each, heights from the bottom. */
export function barBoxes(values: number[], { w, h }: Size, { gap, range }: { gap: number; range: Range }): Array<{ x: number; y: number; w: number; h: number }> {
  const n = values.length;
  if (!n) return [];
  // Each bar sits in the middle of its own slot; gap is the share of the slot left empty, 0 to 0.9.
  const slot = w / n;
  const g = Math.max(0, Math.min(0.9, gap));
  const bw = Math.max(0.5, slot * (1 - g));
  return values.map((v, i) => {
    const f = Math.max(0, Math.min(1, (v - range.lo) / (range.hi - range.lo)));
    return { x: r3(i * slot + (slot - bw) / 2), y: r3(h - f * h), w: r3(bw), h: r3(f * h) };
  });
}

/** The points of a line chart, spread evenly across w, inset by half the line width top and bottom. */
export function linePoints(values: number[], { w, h }: Size, { thick, range }: { thick: number; range: Range }): Array<[number, number]> {
  const n = values.length;
  const inset = thick / 2;
  return values.map((v, i) => {
    const f = Math.max(0, Math.min(1, (v - range.lo) / (range.hi - range.lo)));
    return [r3(n === 1 ? w / 2 : (i * w) / (n - 1)), r3(h - inset - f * (h - thick))];
  });
}
