/**
 * The drawing page behind the photo editor: the picture, its layers, the selection painted on it, added
 * pictures and emojis, and every pixel change. It loads nothing from anywhere and talks to the app only
 * by message. A change always stays inside the selection when there is one, including a repaint by an
 * image model, so the rest of the picture is never touched. Pure: builds the page text.
 */
import { EDITOR_SCRIPT } from './editorScript';

export const EDITOR_MAX_SIDE = 2048;

export interface EditorState {
  type: 'state';
  selected: boolean;
  canUndo: boolean;
  canRedo: boolean;
  width: number;
  height: number;
  /** Layer names from bottom to top, when the page has a document. */
  layers?: string[];
  activeLayer?: number;
  /** True when a picture or emoji sticker is selected. */
  sticker?: boolean;
}

export type EditorMessage =
  | { type: 'ready' }
  | EditorState
  | { type: 'export'; dataUrl: string }
  | { type: 'repaint'; image: string; mask: string }
  | { type: 'draft-edit'; image: string; mask: string }
  | { type: 'error'; message: string };

export function parseEditorMessage(raw: string): EditorMessage | null {
  try {
    const data = JSON.parse(raw) as { type?: unknown };
    return typeof data?.type === 'string' ? (data as EditorMessage) : null;
  } catch { return null; }
}

export function editorPage(background: string, accent: string): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>html,body{margin:0;height:100%;overflow:hidden;background:${background}}body{display:flex;align-items:center;justify-content:center}canvas{touch-action:none}</style>
</head><body><canvas id="view"></canvas><script>const MAX = ${EDITOR_MAX_SIDE};const ACCENT = ${JSON.stringify(accent)};${EDITOR_SCRIPT}</script></body></html>`;
}
