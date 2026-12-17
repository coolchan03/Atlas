/**
 * The content the home-screen widget shows, and how it is handed to the phone. Pure: the native side (AtlasWidgetModule.kt, and the
 * iOS widget when it exists) only ever receives the JSON this builds, so both platforms show the same thing.
 * Later: a widget kind (a list, a counter, a generated layout) is added here, not in the callers.
 */
export const MAX_LINES = 6;
export const MAX_LINE_CHARS = 80;
export const MAX_TITLE_CHARS = 32;

export interface WidgetContent { title: string; lines: string[] }

export const EMPTY_WIDGET: WidgetContent = { title: 'Atlantis', lines: [] };

const clip = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

/** The content with its title and lines cut to size and blank lines dropped. Anything that is not text is ignored. */
export function normalizeWidget(input: unknown): WidgetContent {
  const raw = (input ?? {}) as { title?: unknown; lines?: unknown };
  const title = clip(typeof raw.title === 'string' ? raw.title : '', MAX_TITLE_CHARS) || EMPTY_WIDGET.title;
  const lines = Array.isArray(raw.lines)
    ? raw.lines.filter((l): l is string => typeof l === 'string').map((l) => clip(l, MAX_LINE_CHARS)).filter(Boolean).slice(0, MAX_LINES)
    : [];
  return { title, lines };
}

/** The JSON the native module receives. */
export function widgetJson(content: WidgetContent): string {
  return JSON.stringify(normalizeWidget(content));
}
