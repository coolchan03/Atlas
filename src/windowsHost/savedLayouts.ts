/**
 * Saved window layouts for the Windows app: how wide the sidebar is, whether it is folded to icons, and whether the inspector is
 * open and how wide. Three built-in layouts and up to MAX_LAYOUTS of the person's own. A layout never touches tabs or chats.
 * Pure rules; the store and the shell prefs apply them.
 */

export interface LayoutSnapshot {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  inspectorWidth: number;
}

export interface SavedLayout extends LayoutSnapshot { name: string }

export const MAX_LAYOUTS = 8;
export const MAX_LAYOUT_NAME = 40;
export const INSPECTOR_MIN = 280;
export const INSPECTOR_DEFAULT = 340;
export const INSPECTOR_MAX = 560;

export const clampInspector = (width: number): number =>
  (Number.isFinite(width) ? Math.round(Math.min(INSPECTOR_MAX, Math.max(INSPECTOR_MIN, width))) : INSPECTOR_DEFAULT);

export const BUILT_IN_LAYOUTS: SavedLayout[] = [
  { name: 'Standard', sidebarWidth: 240, sidebarCollapsed: false, inspectorOpen: false, inspectorWidth: INSPECTOR_DEFAULT },
  { name: 'Focus', sidebarWidth: 240, sidebarCollapsed: true, inspectorOpen: false, inspectorWidth: INSPECTOR_DEFAULT },
  { name: 'Review', sidebarWidth: 240, sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 400 },
];

/** A name the person typed, tidied; throws a plain sentence when it cannot be used. */
export function cleanLayoutName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('Give the layout a name.');
  if (clean.length > MAX_LAYOUT_NAME) throw new Error(`Use a name of up to ${MAX_LAYOUT_NAME} characters.`);
  const builtIn = BUILT_IN_LAYOUTS.find((l) => l.name.toLowerCase() === clean.toLowerCase());
  if (builtIn) throw new Error(`${builtIn.name} is a built-in layout. Pick another name.`);
  return clean;
}

/** Saves (or replaces, by name, case ignored) a layout. Newest last; the oldest goes past MAX_LAYOUTS. */
export function withLayout(layouts: SavedLayout[], name: string, snapshot: LayoutSnapshot): SavedLayout[] {
  const clean = cleanLayoutName(name);
  const rest = layouts.filter((l) => l.name.toLowerCase() !== clean.toLowerCase());
  return [...rest, { name: clean, ...snapshot, inspectorWidth: clampInspector(snapshot.inspectorWidth) }].slice(-MAX_LAYOUTS);
}

export const withoutLayout = (layouts: SavedLayout[], name: string): SavedLayout[] =>
  layouts.filter((l) => l.name.toLowerCase() !== name.toLowerCase());

/** A layout by name: built-in ones first, then the person's own. */
export function findLayout(layouts: SavedLayout[], name: string): SavedLayout | undefined {
  const n = name.toLowerCase();
  return BUILT_IN_LAYOUTS.find((l) => l.name.toLowerCase() === n) ?? layouts.find((l) => l.name.toLowerCase() === n);
}
