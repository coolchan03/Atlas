/**
 * Saved window layouts for the Windows app: how wide the sidebar is, whether it is folded to icons, whether the inspector is
 * open and how wide. Three built-in layouts and up to MAX_LAYOUTS of the person's own. A layout never touches tabs or chats.
 * Pure rules; the store and the shell prefs apply them.
 *
 * The saved-layout shape now comes from `src/workspace/windowLayout.ts` (audit H02): it also keeps the inspector dock side,
 * the split pane's width and reference, and up to three side-by-side pane references. The older helpers below stay exported
 * for existing callers and tests, and now sit on top of the shared module.
 */
import {
  INSPECTOR_DEFAULT, INSPECTOR_MAX, INSPECTOR_MIN, SPLIT_DEFAULT, clampInspectorWidth, findSavedWindowLayout, parseSavedWindowLayout,
  type SavedWindowLayout, type WorkspacePaneRef,
} from '../workspace/windowLayout';
import { tabKey, type WorkspaceTab } from './workspaceTabs';

export type { SavedWindowLayout, WorkspacePaneRef };
export { findSavedWindowLayout, parseSavedWindowLayout, withSavedWindowLayout, withoutSavedWindowLayout } from '../workspace/windowLayout';

export interface LayoutSnapshot {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  inspectorWidth: number;
}

export interface SavedLayout extends LayoutSnapshot { name: string }
export const MAX_LAYOUTS = 8;
export const MAX_LAYOUT_NAME = 40;
export { INSPECTOR_DEFAULT, INSPECTOR_MAX, INSPECTOR_MIN };

export const clampInspector = clampInspectorWidth;

/** Older saved-layout shape, kept for existing callers and tests. */
export const BUILT_IN_LAYOUTS: SavedLayout[] = [
  { name: 'Standard', sidebarWidth: 240, sidebarCollapsed: false, inspectorOpen: false, inspectorWidth: INSPECTOR_DEFAULT },
  { name: 'Focus', sidebarWidth: 240, sidebarCollapsed: true, inspectorOpen: false, inspectorWidth: INSPECTOR_DEFAULT },
  { name: 'Review', sidebarWidth: 240, sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 400 },
];

function builtInWindowLayout(options: { name: string; collapsed?: boolean; inspectorOpen?: boolean; inspectorWidth?: number }): SavedWindowLayout {
  return {
    name: options.name, availableWidth: 0, sidebarWidth: 240, sidebarCollapsed: !!options.collapsed,
    inspectorOpen: !!options.inspectorOpen, inspectorWidth: options.inspectorWidth ?? INSPECTOR_DEFAULT,
    inspectorDock: 'right', splitOpen: false, splitWidth: SPLIT_DEFAULT, panes: [], activePaneId: null,
  };
}

/** Built-in layouts in the full saved-window shape used by the shell and the layout store. */
export const BUILT_IN_WINDOW_LAYOUTS: SavedWindowLayout[] = [
  builtInWindowLayout({ name: 'Standard' }),
  builtInWindowLayout({ name: 'Focus', collapsed: true }),
  builtInWindowLayout({ name: 'Review', inspectorOpen: true, inspectorWidth: 400 }),
];

/** True for Standard, Focus and Review (any letter case). */
export const isBuiltInWindowLayout = (name: string): boolean =>
  BUILT_IN_WINDOW_LAYOUTS.some((layout) => layout.name.toLowerCase() === name.trim().toLowerCase());

/** Reads stored saved layouts: older snapshots are repaired and upgraded to the full window layout shape. */
export function migrateWindowLayouts(raw: unknown): SavedWindowLayout[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedWindowLayout[] = [];
  for (const entry of raw) {
    const parsed = parseSavedWindowLayout(entry);
    if (parsed && !isBuiltInWindowLayout(parsed.name)) out.push(parsed);
  }
  return out;
}

/** A layout by name: built-in ones first, then the person's own saved window layouts. */
export const findWindowLayout = (layouts: SavedWindowLayout[], name: string): SavedWindowLayout | undefined =>
  BUILT_IN_WINDOW_LAYOUTS.find((layout) => layout.name.toLowerCase() === name.trim().toLowerCase())
  ?? findSavedWindowLayout(layouts, name);

/** A saved pane reference for a tab, kept by id, kind and title only. */
export const paneRefFromTab = (tab: WorkspaceTab): WorkspacePaneRef => ({
  id: tabKey(tab), kind: tab.kind, ...(tab.title ? { title: tab.title } : {}),
});

/** Rebuilds a tab from a saved pane reference so a saved split pane can open again. Chats and unknown panes give null. */
export function tabFromPaneRef(ref: WorkspacePaneRef): WorkspaceTab | null {
  if (!ref || typeof ref.id !== 'string' || !ref.id) return null;
  const prefix = `${ref.kind}:`;
  const raw = ref.id.startsWith(prefix) ? ref.id.slice(prefix.length) : ref.id;
  if (!raw) return null;
  const title = ref.title ? { title: ref.title } : {};
  if (ref.kind === 'artifact') return { kind: 'artifact', id: raw, ...title };
  if (ref.kind === 'widget') return { kind: 'widget', id: raw, ...title };
  if (ref.kind !== 'document') return null;
  const slash = raw.lastIndexOf('/');
  const docId = slash > 0 ? Number(raw.slice(slash + 1)) : Number.NaN;
  if (!Number.isInteger(docId)) return null;
  return {
    kind: 'document', id: raw, ...title,
    params: { projectId: raw.slice(0, slash), docId, ...(ref.title ? { name: ref.title } : {}) },
  };
}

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
