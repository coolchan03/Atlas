/**
 * Turns the saved design into what the phone draws, and keeps the placed widget current. The first renderer has one title, a body of
 * lines, two text colors, a background, opacity and padding; free placement of elements is not built.
 */
import { NativeModules } from 'react-native';
import { useCustomWidget } from './customStore';
import { CUSTOM_SOURCES } from './customSources';
import { resolveDesign, type Permission, type ResolvedElement, type WidgetDesign } from './design';
import { normalizeWidget } from './contract';

export interface CustomWidgetPayload {
  title: string; lines: string[]; titleColor: string; bodyColor: string; background: string; opacity: number; padding: number;
}

/** The first text becomes the title and every other element adds body lines. A blocked element says why, so the widget is never silently blank. */
export function flattenDesign(design: WidgetDesign, resolved: ResolvedElement[]): CustomWidgetPayload {
  const firstText = resolved.find((e): e is Extract<ResolvedElement, { kind: 'text' }> => e.kind === 'text');
  const lines: string[] = [];
  let bodyColor = '#EEEEEE';
  let usedTitle = false;
  for (const el of resolved) {
    if (el === firstText && !usedTitle) { usedTitle = true; continue; }
    if (el.kind === 'text') { lines.push(el.text); bodyColor = el.color; }
    else if (el.kind === 'list') { lines.push(...el.items); bodyColor = el.color; }
    else if (el.kind === 'blocked') lines.push(`Blocked: ${el.reason}`);
  }
  const content = normalizeWidget({ title: firstText?.text || design.name, lines });
  return { ...content, titleColor: firstText?.color ?? '#FFFFFF', bodyColor, background: design.background.color, opacity: design.background.opacity, padding: design.padding };
}

export async function currentPayload(): Promise<CustomWidgetPayload> {
  const { design, granted } = useCustomWidget.getState();
  return flattenDesign(design, await resolveDesign(design, CUSTOM_SOURCES, new Set<Permission>(granted)));
}

/** Hands the design to the native widget. False where there is no widget support. */
export async function pushCustomWidget(): Promise<boolean> {
  const module = NativeModules?.AtlasWidgets as { setCustomContent?: (json: string) => Promise<boolean> } | undefined;
  if (!module?.setCustomContent) return false;
  try {
    return await module.setCustomContent(JSON.stringify(await currentPayload()));
  } catch {
    return false; // a failed redraw must not break the app
  }
}

let started = false;
const REFRESH_MS = 15 * 60 * 1000;
/** Pushes the widget now, whenever the design changes, and every 15 minutes. Safe to call more than once. */
export function startCustomWidget(): void {
  if (started) return;
  started = true;
  void pushCustomWidget();
  useCustomWidget.subscribe((st, prev) => { if (st.design !== prev.design || st.granted !== prev.granted) void pushCustomWidget(); });
  const timer = setInterval(() => { void pushCustomWidget(); }, REFRESH_MS);
  (timer as { unref?: () => void }).unref?.(); // never keeps Node alive in tests
}
