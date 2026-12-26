/**
 * Bridge from the simple home-screen widget design (customStore/design.ts) to the free-form canvas design, so a widget
 * made in the simple component editor can move into the main Widget Studio flow and use one runtime (S2-06).
 * Text and live-source elements become text layers; dividers become thin shape layers. Everything goes through
 * normalizeCanvas, so the result is always a clean, drawable design.
 */
import { normalizeCanvas, type CanvasDesign } from './canvas/canvasDesign';
import { CANVAS_SOURCES } from './canvas/canvasSources';
import type { Element, WidgetDesign } from './design';
import { WIDGET_CONVERT_COLORS } from '../design/widgetDefaults';

const HEX = /^#[0-9a-f]{6}$/i;
const color = (value: string | undefined, fallback: string): string => (typeof value === 'string' && HEX.test(value) ? value.toUpperCase() : fallback);
const SOURCE_IDS = new Set(CANVAS_SOURCES.map((source) => source.id));

interface LayerInput {
  kind: string; name: string; x: number; y: number; w: number; h: number;
  text?: string; size?: number; bold?: boolean; color?: string; align?: string; maxLines?: number;
  shape?: string; fill?: { color: string };
}

function bodyLayer(el: Exclude<Element, { kind: 'divider' }>, index: number, y: number): LayerInput | null {
  if (el.kind === 'list') {
    if (!el.source) return null;
    if (!SOURCE_IDS.has(el.source)) return { kind: 'text', name: `List ${index + 1}`, x: 24, y, w: 352, h: 28, text: `List: ${el.source}`, size: 16, color: color(el.color, WIDGET_CONVERT_COLORS.text), align: 'left', maxLines: 2 };
    return { kind: 'text', name: `List ${index + 1}`, x: 24, y, w: 352, h: 88, text: `$src(${el.source})$`, size: 16, color: color(el.color, WIDGET_CONVERT_COLORS.text), align: 'left', maxLines: 6 };
  }
  const fixed = typeof el.text === 'string' ? el.text.trim() : '';
  if (el.source) {
    if (!SOURCE_IDS.has(el.source)) return { kind: 'text', name: `Text ${index + 1}`, x: 24, y, w: 352, h: 28, text: `Text: ${fixed || el.source}`, size: 16, color: color(el.color, WIDGET_CONVERT_COLORS.text), align: 'left', maxLines: 2 };
    return { kind: 'text', name: `Text ${index + 1}`, x: 24, y, w: 352, h: 28, text: `$src(${el.source}, 1)$`, size: 16, color: color(el.color, WIDGET_CONVERT_COLORS.text), align: 'left', maxLines: 2 };
  }
  if (!fixed) return null;
  return { kind: 'text', name: `Text ${index + 1}`, x: 24, y, w: 352, h: 28, text: fixed, size: 16, bold: false, color: color(el.color, WIDGET_CONVERT_COLORS.text), align: 'left', maxLines: 2 };
}

/** Turns a simple widget design into a clean canvas design. `now` is only used for the new design id. */
export function canvasDesignFromCustom(design: WidgetDesign, now = Date.now()): { design: CanvasDesign; issues: string[] } {
  const layers: LayerInput[] = [];
  let y = 20;
  const titleIndex = design.elements.findIndex((el) => el.kind === 'text');
  const first = titleIndex >= 0 ? design.elements[titleIndex] : undefined;
  let titleText = design.name;
  let titleColor: string = WIDGET_CONVERT_COLORS.title;
  if (first && first.kind === 'text') {
    if (first.source && SOURCE_IDS.has(first.source)) titleText = `$src(${first.source}, 1)$`;
    else if ((first.text ?? '').trim()) titleText = (first.text ?? '').trim();
    titleColor = color(first.color, titleColor);
  }
  layers.push({ kind: 'text', name: 'Title', x: 24, y, w: 352, h: 44, text: titleText, size: 26, bold: true, color: titleColor, align: 'left', maxLines: 2 });
  y += 52;
  design.elements.forEach((el, index) => {
    if (index === titleIndex) return;
    if (el.kind === 'divider') {
      layers.push({ kind: 'shape', name: `Divider ${index + 1}`, shape: 'rect', x: 24, y, w: 352, h: 2, fill: { color: color(el.color, WIDGET_CONVERT_COLORS.divider) } });
      y += 14;
      return;
    }
    const layer = bodyLayer(el, index, y);
    if (!layer) return;
    layers.push(layer);
    y += layer.h + 8;
  });
  const height = Math.min(1000, Math.max(200, y + 16));
  return normalizeCanvas({
    id: `custom-${Math.max(0, Math.floor(now)).toString(36)}`,
    name: design.name,
    width: 400,
    height,
    background: { color: design.background.color, radius: 24, opacity: design.background.opacity },
    globals: [],
    layers,
  });
}
