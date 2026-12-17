/**
 * What the widget maker opens with when another screen sends a starting point: a blank canvas, a starter widget, or one of
 * the person's saved designs. The Tools library's Widgets group uses this, so each widget is one tap away without searching.
 */
import { CANVAS_PRESETS, presetDesign } from './canvasPresets';
import { DEFAULT_CANVAS, type CanvasDesign } from './canvasDesign';
import type { SavedCanvas } from './canvasLibrary';

export type CanvasStart = 'blank' | `preset:${string}` | `saved:${string}`;

export const blankCanvas = (): CanvasDesign => ({ ...DEFAULT_CANVAS, id: `blank-${Date.now().toString(36)}`, name: 'My widget', tap: undefined, globals: [], layers: [] });

/** The design and its name for a starting point, or null when that starter or saved design no longer exists. */
export function canvasStart(start: CanvasStart, saved: SavedCanvas[]): { design: CanvasDesign; name: string } | null {
  if (start === 'blank') return { design: blankCanvas(), name: 'a blank canvas' };
  if (start.startsWith('preset:')) {
    const p = CANVAS_PRESETS.find((x) => x.id === start.slice(7));
    return p ? { design: presetDesign(p), name: p.name } : null;
  }
  const s = saved.find((x) => x.name === start.slice(6));
  return s ? { design: s.design, name: s.name } : null;
}
