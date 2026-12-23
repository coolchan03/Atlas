/**
 * Window layout rules for the Windows workspace (audit H02).
 *
 * These pure rules cover the parts the wide shell still needs:
 * - the inspector can be docked on the left or the right of the main pane;
 * - the main pane keeps a usable minimum width when the inspector and the split pane are open;
 * - saved layouts can remember the split pane, its width and the inspector side (as well as the sidebar and inspector sizes);
 * - two or three projects or documents can sit side by side and be resized without any pane becoming too narrow.
 *
 * No stores and no React, so every rule is tested without a window. The renderer shell applies these values.
 */
import { SIZES } from '../design/tokens';

export type InspectorDock = 'left' | 'right';
export type PaneRole = 'sidebar' | 'inspector' | 'main' | 'beside';

export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 240;
export const SPLIT_MIN = 320;
export const SPLIT_MAX = 1200;
export const SPLIT_DEFAULT = 520;
export const INSPECTOR_MIN = SIZES.inspector.min;
export const INSPECTOR_MAX = SIZES.inspector.max;
export const INSPECTOR_DEFAULT = SIZES.inspector.default;
/** The main pane (or every side-by-side pane) never gets narrower than this. */
export const MIN_MAIN_PANE = SIZES.minPane;
export const MAX_SIDE_BY_SIDE = 3;
export const MAX_SAVED_LAYOUTS = 8;
export const LAYOUT_NAME_MAX = 40;

export interface WindowGeometryInput {
  /** Width of the desktop workspace area, in dp, without the icon rail. */
  availableWidth: number;
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  inspectorWidth: number;
  inspectorDock: InspectorDock;
  splitOpen: boolean;
  splitWidth: number;
}

export interface WindowGeometry {
  sidebar: number;
  inspector: number;
  beside: number;
  main: number;
  sidebarVisible: boolean;
  inspectorVisible: boolean;
  besideVisible: boolean;
  inspectorDock: InspectorDock;
  /** Visual order from left to right, for the shell to lay out its panes. */
  order: PaneRole[];
}

const finiteOr = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback);

interface SizeRange { min: number; max: number; fallback: number }

/** Rounds and clamps a size; a non-finite value uses the range's fallback. */
function clampSize(value: number, range: SizeRange): number {
  return Math.round(Math.min(range.max, Math.max(range.min, finiteOr(value, range.fallback))));
}

export const clampSidebarWidth = (width: number): number => clampSize(width, { min: SIDEBAR_MIN, max: SIDEBAR_MAX, fallback: SIDEBAR_DEFAULT });
export const clampInspectorWidth = (width: number): number => clampSize(width, { min: INSPECTOR_MIN, max: INSPECTOR_MAX, fallback: INSPECTOR_DEFAULT });
export const clampSplitWidth = (width: number): number => clampSize(width, { min: SPLIT_MIN, max: SPLIT_MAX, fallback: SPLIT_DEFAULT });

/** Only the two supported sides count; anything else goes back to the right, like the current shell. */
export const normaliseDock = (dock: unknown): InspectorDock => (dock === 'left' ? 'left' : 'right');

/**
 * Lays out the panes for one window width. The sidebar is hidden when it cannot fit beside the main pane.
 * The inspector and the split pane appear only when the main pane can still keep its minimum width.
 * Extra room goes to the main pane, so resizing the window larger never stretches the side panes.
 */
export function computeWindowGeometry(input: WindowGeometryInput): WindowGeometry {
  const total = Math.max(0, Math.round(finiteOr(input.availableWidth, 0)));
  const wantedSidebar = clampSidebarWidth(input.sidebarWidth);
  const sidebarVisible = !input.sidebarCollapsed && total - wantedSidebar >= MIN_MAIN_PANE;
  const sidebar = sidebarVisible ? wantedSidebar : 0;
  let room = Math.max(0, total - sidebar);

  const dock = normaliseDock(input.inspectorDock);
  const wantedInspector = clampInspectorWidth(input.inspectorWidth);
  const inspectorVisible = !!input.inspectorOpen && room - MIN_MAIN_PANE >= INSPECTOR_MIN;
  const inspector = inspectorVisible ? Math.min(wantedInspector, room - MIN_MAIN_PANE) : 0;
  room -= inspector;

  const wantedSplit = clampSplitWidth(input.splitWidth);
  const besideVisible = !!input.splitOpen && room - MIN_MAIN_PANE >= SPLIT_MIN;
  const beside = besideVisible ? Math.min(wantedSplit, room - MIN_MAIN_PANE) : 0;
  room -= beside;

  const main = Math.max(0, room);
  const order: PaneRole[] = dock === 'left'
    ? ['sidebar', 'inspector', 'main', 'beside']
    : ['sidebar', 'main', 'beside', 'inspector'];
  return {
    sidebar, inspector, beside, main, sidebarVisible, inspectorVisible, besideVisible,
    inspectorDock: dock, order,
  };
}

export type SideBySideKind = 'project' | 'chat' | 'document' | 'artifact' | 'widget';

export interface WorkspacePaneRef {
  id: string;
  kind: SideBySideKind;
  title?: string;
  /** The width the person would like this pane to take; used as a weight when sharing extra room. */
  preferredWidth?: number;
}

export interface SideBySidePlan {
  visible: WorkspacePaneRef[];
  overflow: WorkspacePaneRef[];
  widths: Record<string, number>;
  totalWidth: number;
  minWidth: number;
}

const paneWeight = (pane: WorkspacePaneRef): number =>
  (typeof pane.preferredWidth === 'number' && Number.isFinite(pane.preferredWidth) && pane.preferredWidth > 0 ? pane.preferredWidth : 1);

/** Shares extra room between visible panes by weight, keeping every pane at least its minimum width. */
function shareWidths(visible: WorkspacePaneRef[], total: number, minWidth: number): Record<string, number> {
  const widths: Record<string, number> = {};
  if (visible.length === 0) return widths;
  const extra = Math.max(0, total - minWidth * visible.length);
  const weightSum = visible.reduce((sum, pane) => sum + paneWeight(pane), 0);
  let given = 0;
  visible.forEach((pane, index) => {
    const add = index === visible.length - 1 ? extra - given : Math.floor((extra * paneWeight(pane)) / weightSum);
    given += add;
    widths[pane.id] = minWidth + add;
  });
  // Rounding can leave a small remainder on the last pane; widths always add up to the available room.
  const sum = Object.values(widths).reduce((a, b) => a + b, 0);
  if (sum !== total) widths[visible[visible.length - 1].id] += total - sum;
  return widths;
}

/**
 * Places up to three panes side by side in a fixed order. Panes that do not fit go to `overflow` instead of being
 * squeezed; the active pane stays visible even when it is last. One pane stays visible in a window too narrow for two.
 */
export function planSideBySide(panes: WorkspacePaneRef[], availableWidth: number, activePaneId: string | null = null): SideBySidePlan {
  const unique: WorkspacePaneRef[] = [];
  const seen = new Set<string>();
  for (const pane of panes) {
    if (!pane || typeof pane.id !== 'string' || !pane.id || seen.has(pane.id)) continue;
    seen.add(pane.id);
    unique.push({ ...pane });
  }
  const total = Math.max(0, Math.round(finiteOr(availableWidth, 0)));
  const minWidth = MIN_MAIN_PANE;
  if (unique.length === 0) return { visible: [], overflow: [], widths: {}, totalWidth: total, minWidth };
  const fits = Math.max(1, Math.min(MAX_SIDE_BY_SIDE, Math.floor(total / minWidth)));
  const keepCount = Math.min(unique.length, fits);
  let keep = unique.slice(0, keepCount);
  const active = activePaneId ? unique.find((pane) => pane.id === activePaneId) : undefined;
  if (active && !keep.some((pane) => pane.id === active.id)) {
    // Replace the last visible pane with the active one, keeping the original left-to-right order.
    keep = unique.filter((pane) => keep.slice(0, -1).some((k) => k.id === pane.id) || pane.id === active.id).slice(0, keepCount);
    if (!keep.some((pane) => pane.id === active.id)) keep = [...keep.slice(0, -1), active];
  }
  const visible = keep.slice(0, keepCount);
  const visibleIds = new Set(visible.map((pane) => pane.id));
  const overflow = unique.filter((pane) => !visibleIds.has(pane.id));
  const widths = shareWidths(visible, total, minWidth);
  return { visible, overflow, widths, totalWidth: total, minWidth };
}

/**
 * Resizes one pane in a side-by-side plan. The pane keeps the minimum width and the other visible panes keep theirs.
 * The width difference moves to the next visible pane, so the plan still fills the same total width.
 */
export function resizeSideBySide(plan: SideBySidePlan, paneId: string, wantedWidth: number): SideBySidePlan {
  const index = plan.visible.findIndex((pane) => pane.id === paneId);
  if (index < 0 || plan.visible.length < 2) return plan;
  const minWidth = plan.minWidth;
  const current = plan.widths[paneId] ?? minWidth;
  const maxForPane = Math.max(minWidth, plan.totalWidth - minWidth * (plan.visible.length - 1));
  const next = Math.round(Math.min(maxForPane, Math.max(minWidth, finiteOr(wantedWidth, current))));
  const diff = next - current;
  if (diff === 0) return plan;
  const widths: Record<string, number> = { ...plan.widths, [paneId]: next };
  // Spread the difference over the other panes from left to right, never taking one below the minimum.
  let left = -diff;
  for (let step = 1; step < plan.visible.length && left !== 0; step++) {
    const other = plan.visible[(index + step) % plan.visible.length];
    const otherWidth = widths[other.id];
    const otherMin = minWidth;
    const otherMax = plan.totalWidth - minWidth * (plan.visible.length - 1);
    const target = Math.min(otherMax, Math.max(otherMin, otherWidth + left));
    const moved = target - otherWidth;
    widths[other.id] = target;
    left -= moved;
  }
  return { ...plan, widths };
}

/** Widths of the visible side-by-side panes, in order. */
export const sideBySideWidths = (plan: SideBySidePlan): number[] => plan.visible.map((pane) => plan.widths[pane.id] ?? plan.minWidth);

export interface SavedWindowLayout extends WindowGeometryInput {
  name: string;
  /** Open panes beside each other, saved by reference only (id, kind, title). */
  panes: WorkspacePaneRef[];
  activePaneId: string | null;
}

const RESERVED_NAMES = ['Standard', 'Focus', 'Review'];
const PANE_KINDS: SideBySideKind[] = ['project', 'chat', 'document', 'artifact', 'widget'];

/** A layout name the person typed, tidied; throws a plain sentence when it cannot be used. */
export function cleanWindowLayoutName(name: string): string {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('Give the layout a name.');
  if (clean.length > LAYOUT_NAME_MAX) throw new Error(`Use a name of up to ${LAYOUT_NAME_MAX} characters.`);
  const reserved = RESERVED_NAMES.find((entry) => entry.toLowerCase() === clean.toLowerCase());
  if (reserved) throw new Error(`${reserved} is a built-in layout. Pick another name.`);
  return clean;
}

/** A snapshot of the current window layout, with sizes clamped and panes limited to three. */
export function captureSavedWindowLayout(name: string, state: Omit<SavedWindowLayout, 'name'>): SavedWindowLayout {
  const clean = cleanWindowLayoutName(name);
  const panes = Array.isArray(state.panes) ? state.panes.filter((pane) => pane && typeof pane.id === 'string' && pane.id).slice(0, MAX_SIDE_BY_SIDE) : [];
  const activePaneId = state.activePaneId && panes.some((pane) => pane.id === state.activePaneId) ? state.activePaneId : null;
  return {
    name: clean,
    availableWidth: Math.max(0, Math.round(finiteOr(state.availableWidth, 0))),
    sidebarWidth: clampSidebarWidth(state.sidebarWidth),
    sidebarCollapsed: !!state.sidebarCollapsed,
    inspectorOpen: !!state.inspectorOpen,
    inspectorWidth: clampInspectorWidth(state.inspectorWidth),
    inspectorDock: normaliseDock(state.inspectorDock),
    splitOpen: !!state.splitOpen,
    splitWidth: clampSplitWidth(state.splitWidth),
    panes, activePaneId,
  };
}

/** Saves (or replaces by name, ignoring case) a layout. Newest last; the oldest goes past the limit. */
export function withSavedWindowLayout(layouts: SavedWindowLayout[], name: string, state: Omit<SavedWindowLayout, 'name'>): SavedWindowLayout[] {
  const captured = captureSavedWindowLayout(name, state);
  const rest = layouts.filter((layout) => layout.name.toLowerCase() !== captured.name.toLowerCase());
  return [...rest, captured].slice(-MAX_SAVED_LAYOUTS);
}

export const withoutSavedWindowLayout = (layouts: SavedWindowLayout[], name: string): SavedWindowLayout[] =>
  layouts.filter((layout) => layout.name.toLowerCase() !== name.trim().toLowerCase());

export const findSavedWindowLayout = (layouts: SavedWindowLayout[], name: string): SavedWindowLayout | undefined =>
  layouts.find((layout) => layout.name.toLowerCase() === name.trim().toLowerCase());

/** Reads a layout saved in storage. Malformed data gives null; bad numbers and panes are repaired or dropped. */
export function parseSavedWindowLayout(value: unknown): SavedWindowLayout | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  let name: string;
  try { name = cleanWindowLayoutName(raw.name); } catch { return null; }
  const panes: WorkspacePaneRef[] = Array.isArray(raw.panes)
    ? raw.panes.flatMap((entry): WorkspacePaneRef[] => {
      if (!entry || typeof entry !== 'object') return [];
      const pane = entry as Record<string, unknown>;
      if (typeof pane.id !== 'string' || !pane.id || !PANE_KINDS.includes(pane.kind as SideBySideKind)) return [];
      return [{
        id: pane.id, kind: pane.kind as SideBySideKind,
        ...(typeof pane.title === 'string' ? { title: pane.title.slice(0, 80) } : {}),
        ...(typeof pane.preferredWidth === 'number' && Number.isFinite(pane.preferredWidth) ? { preferredWidth: pane.preferredWidth } : {}),
      }];
    }).slice(0, MAX_SIDE_BY_SIDE)
    : [];
  const activePaneId = typeof raw.activePaneId === 'string' && panes.some((pane) => pane.id === raw.activePaneId) ? raw.activePaneId : null;
  return {
    name,
    availableWidth: Math.max(0, Math.round(finiteOr(Number(raw.availableWidth), 0))),
    sidebarWidth: clampSidebarWidth(Number(raw.sidebarWidth)),
    sidebarCollapsed: raw.sidebarCollapsed === true,
    inspectorOpen: raw.inspectorOpen === true,
    inspectorWidth: clampInspectorWidth(Number(raw.inspectorWidth)),
    inspectorDock: normaliseDock(raw.inspectorDock),
    splitOpen: raw.splitOpen === true,
    splitWidth: clampSplitWidth(Number(raw.splitWidth)),
    panes, activePaneId,
  };
}
