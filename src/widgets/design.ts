import { HUE, ON_COLOR } from '../design/hues';
/**
 * The customizable widget design, as data. A design says what a widget looks like and which live values it shows; it is saved
 * as JSON, so changing a design never needs a new app build. This file only describes and checks a design. It does not draw
 * anything: the native widget renders the resolved elements (see docs/design/WIDGET_CUSTOMIZATION.md for what is still to build).
 */
export const DESIGN_VERSION = 1;
export const MAX_ELEMENTS = 12;

export type WidgetSize = 'small' | 'wide' | 'large';
export type TextSize = 'title' | 'body' | 'meta';
export type Align = 'start' | 'center';

export type Element =
  | { kind: 'text'; text?: string; source?: string; size: TextSize; color: string; align: Align }
  | { kind: 'list'; source: string; max: number; color: string }
  | { kind: 'divider'; color: string };

export interface WidgetDesign {
  version: typeof DESIGN_VERSION;
  name: string;
  size: WidgetSize;
  background: { color: string; opacity: number };
  padding: number;
  elements: Element[];
}

export const DEFAULT_DESIGN: WidgetDesign = {
  version: DESIGN_VERSION,
  name: 'Next up',
  size: 'small',
  background: { color: HUE.black, opacity: 0.85 },
  padding: 12,
  elements: [
    { kind: 'text', source: 'nextUp', size: 'title', color: ON_COLOR, align: 'start' },
    { kind: 'list', source: 'nextUp', max: 4, color: HUE.emerald200 },
  ],
};

const SIZES: WidgetSize[] = ['small', 'wide', 'large'];
const TEXT_SIZES: TextSize[] = ['title', 'body', 'meta'];
const ALIGNS: Align[] = ['start', 'center'];
const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (n: unknown, [lo, hi]: [number, number], fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
const pick = <T extends string>(v: unknown, options: T[], fallback: T): T => (options as string[]).includes(v as string) ? (v as T) : fallback;
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : fallback);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** One element, or null when its kind is unknown. Every field is clamped or replaced by a default; nothing is trusted as given. */
function normalizeElement(raw: unknown): Element | null {
  const e = (raw ?? {}) as Record<string, unknown>;
  if (e.kind === 'text') {
    return { kind: 'text', text: text(e.text, 200) || undefined, source: text(e.source, 40) || undefined,
      size: pick(e.size, TEXT_SIZES, 'body'), color: color(e.color, ON_COLOR), align: pick(e.align, ALIGNS, 'start') };
  }
  if (e.kind === 'list') return { kind: 'list', source: text(e.source, 40), max: clamp(e.max, [1, 10], 4), color: color(e.color, ON_COLOR) };
  if (e.kind === 'divider') return { kind: 'divider', color: color(e.color, ON_COLOR) };
  return null;
}

/** A saved design, cleaned up. `issues` lists what was changed or dropped, so the designer can tell the person. */
export function normalizeDesign(input: unknown): { design: WidgetDesign; issues: string[] } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const issues: string[] = [];
  if (raw.version !== undefined && raw.version !== DESIGN_VERSION) issues.push(`design version ${String(raw.version)} is not supported, using defaults where needed`);
  const bg = (raw.background ?? {}) as Record<string, unknown>;
  const list = Array.isArray(raw.elements) ? raw.elements : [];
  const elements: Element[] = [];
  for (const item of list) {
    const el = normalizeElement(item);
    if (el) elements.push(el); else issues.push('dropped an element of an unknown kind');
  }
  if (elements.length > MAX_ELEMENTS) issues.push(`kept the first ${MAX_ELEMENTS} elements`);
  const design: WidgetDesign = {
    version: DESIGN_VERSION,
    name: text(raw.name, 40) || DEFAULT_DESIGN.name,
    size: pick(raw.size, SIZES, DEFAULT_DESIGN.size),
    background: { color: color(bg.color, DEFAULT_DESIGN.background.color), opacity: clamp(bg.opacity, [0, 1], DEFAULT_DESIGN.background.opacity) },
    padding: clamp(raw.padding, [0, 24], DEFAULT_DESIGN.padding),
    elements: elements.slice(0, MAX_ELEMENTS),
  };
  return { design, issues };
}

/** What a data source needs the person to have allowed before it may be read. */
export type Permission = 'schedule' | 'github' | 'calendar' | 'location' | 'people';

export interface DataSource {
  id: string;
  label: string;
  needs: Permission[];
  read: () => Promise<string[]>;
}

export type ResolvedElement =
  | { kind: 'text'; text: string; size: TextSize; color: string; align: Align }
  | { kind: 'list'; items: string[]; color: string }
  | { kind: 'divider'; color: string }
  | { kind: 'blocked'; reason: string };

/**
 * Turns a design into what the widget draws. A source is read only when every permission it needs is granted; otherwise its
 * element shows "blocked" with the reason, so a missing permission is visible rather than a silent empty widget.
 */
export async function resolveDesign(design: WidgetDesign, sources: DataSource[], granted: ReadonlySet<Permission>): Promise<ResolvedElement[]> {
  const byId = new Map(sources.map((s) => [s.id, s] as const));
  const out: ResolvedElement[] = [];
  for (const el of design.elements) {
    if (el.kind === 'divider') { out.push({ kind: 'divider', color: el.color }); continue; }
    if (el.kind === 'text' && !el.source) { out.push({ kind: 'text', text: el.text ?? '', size: el.size, color: el.color, align: el.align }); continue; }
    const source = byId.get(el.source ?? '');
    if (!source) { out.push({ kind: 'blocked', reason: `no data source named "${el.source ?? ''}"` }); continue; }
    const missing = source.needs.filter((p) => !granted.has(p));
    if (missing.length) { out.push({ kind: 'blocked', reason: `needs permission: ${missing.join(', ')}` }); continue; }
    let lines: string[];
    try { lines = await source.read(); } catch { out.push({ kind: 'blocked', reason: `${source.label} could not be read` }); continue; }
    if (el.kind === 'text') out.push({ kind: 'text', text: lines[0] ?? '', size: el.size, color: el.color, align: el.align });
    else out.push({ kind: 'list', items: lines.slice(0, el.max), color: el.color });
  }
  return out;
}
