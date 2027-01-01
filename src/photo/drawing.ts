/**
 * The drawing studio's fixed choices and prompt wording: drawing colours, emojis, brush sizes, and the
 * instructions sent to the vision model (to describe a drawing) and the image model (to improve it).
 * Pure: no React, no files, no native calls, so the screen stays thin and every string is testable.
 */

export type DrawTool = 'draw' | 'paintfill' | 'eraser' | 'line' | 'rect' | 'ellipse' | 'triangle';

export interface DrawColour { id: string; label: string; value: string }

/** Colours a person can paint with. These are picture content, not interface chrome. */
export const DRAW_COLOURS: DrawColour[] = [
  { id: 'black', label: 'Black', value: '#111111' },
  { id: 'white', label: 'White', value: '#ffffff' },
  { id: 'red', label: 'Red', value: '#e53935' },
  { id: 'orange', label: 'Orange', value: '#fb8c00' },
  { id: 'yellow', label: 'Yellow', value: '#fdd835' },
  { id: 'green', label: 'Green', value: '#43a047' },
  { id: 'teal', label: 'Teal', value: '#00897b' },
  { id: 'blue', label: 'Blue', value: '#1e88e5' },
  { id: 'purple', label: 'Purple', value: '#8e24aa' },
  { id: 'pink', label: 'Pink', value: '#d81b60' },
  { id: 'brown', label: 'Brown', value: '#6d4c41' },
  { id: 'grey', label: 'Grey', value: '#757575' },
];

export const DRAW_TOOLS: Array<{ id: DrawTool; icon: string; label: string }> = [
  { id: 'draw', icon: 'edit-3', label: 'Draw' },
  { id: 'paintfill', icon: 'droplet', label: 'Fill in' },
  { id: 'eraser', icon: 'delete', label: 'Eraser' },
  { id: 'line', icon: 'minus', label: 'Line' },
  { id: 'rect', icon: 'square', label: 'Rectangle' },
  { id: 'ellipse', icon: 'circle', label: 'Ellipse' },
  { id: 'triangle', icon: 'triangle', label: 'Triangle' },
];

export const DRAW_SIZES: Array<[number, string]> = [[4, 'Thin'], [12, 'Medium'], [28, 'Thick']];

/** Emojis placed as stickers on the drawing. They are picture content, never interface icons. */
export const DRAW_EMOJIS: string[] = [
  '😀', '😍', '😎', '🎉', '❤️', '⭐', '🌈', '🔥', '👍', '🐶', '🐱', '🌸', '🚀', '🍕', '☀️', '🌙', '🎨', '✨',
];

export const DEFAULT_DRAW_COLOUR = DRAW_COLOURS[0].value;
export const DEFAULT_DRAW_SIZE = 12;
/** Shapes start as outlines; the person can switch them to filled shapes. */
export const DEFAULT_SHAPE_FILL = false;
export const DEFAULT_SELECT_SIZE = 40;
/** How strongly the image model may change the draft when improving it. */
export const IMPROVE_STRENGTH = 0.7;
/** The longest change request kept from the person. */
export const MAX_CHANGE_REQUEST = 500;

const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

export function isDrawingColour(value: string): boolean {
  return typeof value === 'string' && HEX_COLOUR.test(value);
}

function collapseSpaces(value: string): string {
  return value.split('\n').join(' ').split('\r').join(' ').split('\t').join(' ').replace(/ {2,}/g, ' ');
}

/** A change request is trimmed and capped so a very long paste cannot crowd out the drawing description. */
export function cleanChangeRequest(value: string): string {
  return collapseSpaces(String(value ?? '')).trim().slice(0, MAX_CHANGE_REQUEST);
}

/** Clears thinking blocks and markdown marks from a model reply, keeps the words, and caps the length. */
export function cleanDrawingText(raw: string): string {
  let text = String(raw ?? '');
  const open = ' thinking';
  const close = '</think>';
  let from = text.indexOf(open);
  while (from >= 0) {
    const end = text.indexOf(close, from + open.length);
    if (end < 0) break;
    text = text.slice(0, from) + text.slice(end + close.length);
    from = text.indexOf(open);
  }
  text = text.split('**').join('').split('__').join('');
  const lines = text.split('\n').map((line) => collapseSpaces(line).trim());
  const out: string[] = [];
  for (const line of lines) {
    if (!line && (!out.length || out[out.length - 1] === '')) continue;
    out.push(line);
  }
  return out.join('\n').trim().slice(0, 800);
}

/** The instruction sent with the drawing when asking the vision model what it shows. */
export function describeDrawingPrompt(): string {
  return 'This is a drawing or sketch made in a drawing app. Describe what it shows in two to four plain sentences: the main subject, the shapes and layout, the colours, and any visible words. Say only what is really in the picture and do not guess names.';
}

/** The instruction sent with the picture when the person sends it to the loaded vision model. */
export function askDrawingPrompt(question = ''): string {
  const ask = cleanChangeRequest(question);
  const intro = 'This picture was made in a drawing app.';
  const rule = 'Look only at what is visible in the picture. Do not guess hidden details.';
  if (!ask) return `${intro} Describe what you see in two to four plain sentences, then give two short, practical ideas to improve it. ${rule}`;
  return `${intro} Answer the person's question about it: ${ask}. Keep the answer plain and useful. ${rule}`;
}

/**
 * The prompt sent to the image model to improve the drawing. The person's requested change comes first,
 * with the vision description (when there is one) to keep the same subject and layout.
 */
export function improveDrawingPrompt(instruction: string, description = ''): string {
  const change = cleanChangeRequest(instruction);
  const seen = cleanDrawingText(description).split('\n').join(' ');
  const parts = ['Improve this drawing into a finished picture.'];
  if (seen) parts.push(`The drawing shows: ${seen}.`);
  if (change) parts.push(`Change it so: ${change}.`);
  if (!change) parts.push('Keep the subject and make it look cleaner and more complete.');
  parts.push('Keep the main layout and shapes unless the requested change says otherwise.');
  return parts.join(' ').slice(0, 1400);
}
