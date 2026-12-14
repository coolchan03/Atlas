/**
 * The few changes most people want from a widget, done to the whole design at once: its background, its corners, the color and
 * size of its words and icons, and what it needs to be allowed to read. Colors worked out by a formula are left alone, since they
 * carry meaning (like the UV level).
 */
import type { CanvasDesign, Layer } from './canvasDesign';
import type { CanvasPermission } from './canvasSources';
import { CANVAS_SOURCES, sourcesNamed } from './canvasSources';
import { dataNeeds } from './formula';
import { designCalls, designTexts } from './resolveCanvas';

export const SWATCHES = ['#101418', '#1F2937', '#FFFFFF', '#E5E7EB', '#2563EB', '#7C3AED', '#DB2777', '#059669', '#F59E0B', '#EF4444'];
export const CORNERS = [{ label: 'Square', radius: 0 }, { label: 'Slight', radius: 12 }, { label: 'Round', radius: 28 }];
const TEXT_SIZE = { min: 6, max: 200 };

const isFormula = (v: string): boolean => v.includes('$');
const plain = (l: Layer): boolean => !l.f?.color;

/** Changes every layer, inside groups and series too, with fn; fn returns the layer as it should be. */
export function mapLayers(layers: Layer[], fn: (l: Layer) => Layer): Layer[] {
  return layers.map((l) => {
    const changed = fn(l);
    if (changed.kind === 'group') return { ...changed, children: mapLayers(changed.children, fn) };
    if (changed.kind === 'series') return { ...changed, item: mapLayers([changed.item], fn)[0] };
    return changed;
  });
}

/** A solid background in that color, or none at all (fully see-through). */
export function withBackground(design: CanvasDesign, color: string | null): CanvasDesign {
  const { radius } = design.background;
  return { ...design, background: color ? { color, radius, opacity: 1 } : { color: '#00000000', radius, opacity: 0 } };
}

export const withCorners = (design: CanvasDesign, radius: number): CanvasDesign => ({ ...design, background: { ...design.background, radius } });

/** Puts the words and icons in one color, leaving any color a formula works out. */
export function withTextColor(design: CanvasDesign, color: string): CanvasDesign {
  return {
    ...design,
    layers: mapLayers(design.layers, (l) => ((l.kind === 'text' || l.kind === 'icon') && !isFormula(l.color) && plain(l) ? { ...l, color } : l)),
  };
}

/** Makes every word bigger or smaller by factor (1.15 one step up), within what the phone can draw. */
export function withTextScale(design: CanvasDesign, factor: number): CanvasDesign {
  const size = (s: number): number => Math.max(TEXT_SIZE.min, Math.min(TEXT_SIZE.max, Math.round(s * factor)));
  return { ...design, layers: mapLayers(design.layers, (l) => (l.kind === 'text' ? { ...l, size: size(l.size) } : l)) };
}

/** The color the words use now, when one plain color is used, for marking the swatch. */
export function textColorOf(design: CanvasDesign): string | null {
  const found = new Set<string>();
  mapLayers(design.layers, (l) => { if ((l.kind === 'text' || l.kind === 'icon') && !isFormula(l.color)) found.add(l.color.toUpperCase()); return l; });
  return found.size === 1 ? [...found][0] : null;
}

export const hasWords = (design: CanvasDesign): boolean => {
  let any = false;
  mapLayers(design.layers, (l) => { if (l.kind === 'text' || l.kind === 'icon') any = true; return l; });
  return any;
};

/** What the design reads that needs the person's say: Atlas permissions, and Android's notification access for music and notifications. */
export function designNeeds(design: CanvasDesign): { permissions: CanvasPermission[]; notifications: boolean } {
  const texts = designTexts(design);
  const needs = dataNeeds(texts);
  const out = new Set<CanvasPermission>();
  if (needs.weather || needs.place) out.add('location');
  if (needs.calendar) out.add('calendar');
  if (needs.urls.length) out.add('web');
  for (const id of sourcesNamed(texts)) CANVAS_SOURCES.find((s) => s.id === id)?.needs.forEach((p) => out.add(p));
  const calls = designCalls(design);
  return { permissions: [...out], notifications: calls.has('mi') || calls.has('ni') };
}
