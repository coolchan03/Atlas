/**
 * Where the list, the open item (a chat, a project) and the side panel go inside one destination, on tablets, unfolded
 * foldables and wide windows. Pure, so every width, fold and posture is tested without a device.
 *
 * It works in the destination's own box (the area right of the navigation rail), not the whole window, because the rail
 * the tab navigator draws is not exactly SIZES.rail wide. The fold comes in window coordinates and is moved into the box.
 *
 * Rules (spec parts 5, 6 and 11, docs/design/ATLANTIS_DESIGN_SYSTEM.md):
 * - Panes are never narrower than SIZES.minPane; when the box is too small, panes are hidden, never squeezed.
 * - One pane: the side panel if something is open beside, else the open item, else the list.
 * - Two panes: list and item; when something is opened beside, item and side panel (the list hides).
 * - Three panes (extraLarge, large with the inspector open, or large with something opened beside): list, item, side panel.
 * - Book posture or a hinge: split exactly at the fold, with the hinge width left empty, so nothing sits across it.
 * - Tabletop (horizontal fold, half open): content above the fold, controls below it.
 * Slots are only shown or hidden, never swapped or re-created, so the screens inside keep their state.
 */
import { SIZES } from '../design/tokens';
import { separatingFold, type FoldFeature, type PaneRect, type ShellPlan } from '../design/shell';

export type SlotId = 'list' | 'main' | 'context';
export type WorkspaceMode = 'single' | 'split' | 'fold' | 'tabletop';

export interface Slot extends PaneRect { visible: boolean }

export interface WorkspaceInput {
  plan: Pick<ShellPlan, 'kind' | 'panes' | 'tabletop' | 'inspector' | 'widthClass'>;
  /** The destination's box in window coordinates. */
  box: PaneRect;
  folds?: FoldFeature[];
  /** An item (a chat, a project) is open. */
  hasMain: boolean;
  /** Something (a preview, an artifact, a document) is open beside the item. */
  hasContext: boolean;
  /** The screen has no list of its own (a chat opened full screen): the list slot is never shown. */
  noList?: boolean;
  /** Width the list would like (dp). */
  listWidth?: number;
}

export interface WorkspacePlan {
  mode: WorkspaceMode;
  list: Slot;
  main: Slot;
  context: Slot;
  /** Panes shown side by side or stacked. */
  shown: number;
  /** The hinge, in box coordinates, when one separates the panes (empty area). */
  hinge: PaneRect | null;
  /** A third pane would fit, so the inspector toggle means something here. */
  canShowThree: boolean;
  /** A chat opened from the list goes into a pane instead of full screen. */
  opensInPane: boolean;
}

export const LIST_PANE_WIDTH = 360;
const HIDDEN: Slot = { x: 0, y: 0, width: 0, height: 0, visible: false };
const shown = (r: PaneRect): Slot => ({ ...r, visible: true });

/** The fold moved into the box's coordinates, or undefined when it does not touch the box. */
export function foldInBox(fold: FoldFeature | undefined, box: PaneRect): PaneRect | null {
  if (!fold) return null;
  const b = fold.bounds;
  const r = { x: b.left - box.x, y: b.top - box.y, width: b.width, height: b.height };
  const inside = r.x < box.width && r.x + r.width > 0 && r.y < box.height && r.y + r.height > 0;
  return inside ? r : null;
}

function bookPanes(input: WorkspaceInput, hinge: PaneRect): WorkspacePlan {
  const { box } = input;
  const left: PaneRect = { x: 0, y: 0, width: Math.max(0, hinge.x), height: box.height };
  const rightX = Math.min(box.width, hinge.x + hinge.width);
  const right: PaneRect = { x: rightX, y: 0, width: Math.max(0, box.width - rightX), height: box.height };
  // The item moves to the left side when something is open beside it; the list is on the left otherwise. A screen with
  // no list (a chat opened full screen) puts the chat on the left and the side panel on the right, never across the hinge.
  const itemLeft = input.hasContext || !!input.noList;
  return {
    mode: 'fold',
    list: itemLeft ? HIDDEN : shown(left),
    main: shown(itemLeft ? left : right),
    context: itemLeft ? shown(right) : HIDDEN,
    shown: 2,
    hinge,
    canShowThree: false,
    opensInPane: true,
  };
}

function tabletopPanes(input: WorkspaceInput, hinge: PaneRect): WorkspacePlan {
  const { box } = input;
  const top: PaneRect = { x: 0, y: 0, width: box.width, height: Math.max(0, hinge.y) };
  const bottomY = Math.min(box.height, hinge.y + hinge.height);
  const bottom: PaneRect = { x: 0, y: bottomY, width: box.width, height: Math.max(0, box.height - bottomY) };
  // Content above the fold, controls below: what is opened beside goes on top with the chat (and its composer) below;
  // otherwise the chat is on top and the list below.
  if (input.hasContext) {
    return { mode: 'tabletop', list: HIDDEN, main: shown(bottom), context: shown(top), shown: 2, hinge, canShowThree: false, opensInPane: true };
  }
  if (input.noList) {
    // A chat opened full screen: the chat above the fold, its files and artifacts below, nothing across the fold.
    return { mode: 'tabletop', list: HIDDEN, main: shown(top), context: shown(bottom), shown: 2, hinge, canShowThree: false, opensInPane: true };
  }
  return { mode: 'tabletop', list: shown(bottom), main: shown(top), context: HIDDEN, shown: 2, hinge, canShowThree: false, opensInPane: true };
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

interface Ctx { box: PaneRect; canShowThree: boolean; listW: number }
const full = (box: PaneRect, x: number, width: number): PaneRect => ({ x, y: 0, width, height: box.height });
const sideWidth = (total: number): number => clamp(Math.round(total * 0.45), SIZES.minPane, total - SIZES.minPane);
const split = (c: Ctx, slots: Pick<WorkspacePlan, 'list' | 'main' | 'context'>, count: number): WorkspacePlan =>
  ({ mode: 'split', shown: count, hinge: null, canShowThree: c.canShowThree, opensInPane: true, ...slots });

function onePane(input: WorkspaceInput, c: Ctx): WorkspacePlan {
  const one = shown(full(c.box, 0, c.box.width));
  const which: SlotId = input.hasContext ? 'context' : input.hasMain || input.noList ? 'main' : 'list';
  return {
    mode: 'single', shown: 1, hinge: null, canShowThree: c.canShowThree, opensInPane: false,
    list: which === 'list' ? one : HIDDEN, main: which === 'main' ? one : HIDDEN, context: which === 'context' ? one : HIDDEN,
  };
}

/** A chat with no list (opened full screen): the chat alone, or the chat and the side panel. */
function chatAndSide(input: WorkspaceInput, c: Ctx, planned: number): WorkspacePlan {
  const { box } = c;
  if (!input.hasContext && planned < 3) {
    return { mode: 'single', shown: 1, hinge: null, canShowThree: c.canShowThree, opensInPane: true, list: HIDDEN, main: shown(full(box, 0, box.width)), context: HIDDEN };
  }
  // Something opened beside gets a generous share; a very wide window keeps the side panel at its usual width.
  const side = input.hasContext ? sideWidth(box.width) : clamp(SIZES.inspector.default, SIZES.minPane, SIZES.inspector.max);
  return split(c, { list: HIDDEN, main: shown(full(box, 0, box.width - side)), context: shown(full(box, box.width - side, side)) }, 2);
}

function twoPanes(input: WorkspaceInput, c: Ctx, planned: number): WorkspacePlan {
  const { box } = c;
  if (input.noList || (input.hasContext && input.hasMain)) return chatAndSide(input, c, planned);
  if (input.hasContext) {
    const side = sideWidth(box.width);
    return split(c, { list: shown(full(box, 0, box.width - side)), main: HIDDEN, context: shown(full(box, box.width - side, side)) }, 2);
  }
  const lw = Math.min(c.listW, box.width - SIZES.minPane);
  return split(c, { list: shown(full(box, 0, lw)), main: shown(full(box, lw, box.width - lw)), context: HIDDEN }, 2);
}

function threePanes(input: WorkspaceInput, c: Ctx): WorkspacePlan {
  const { box } = c;
  // The item keeps the most room; something opened beside gets a third of the box, the usual panel less.
  const side = clamp(input.hasContext ? Math.round(box.width * 0.34) : SIZES.inspector.default, SIZES.minPane, SIZES.inspector.max);
  const lw = Math.min(c.listW, box.width - side - SIZES.minPane);
  return split(c, { list: shown(full(box, 0, lw)), main: shown(full(box, lw, box.width - lw - side)), context: shown(full(box, box.width - side, side)) }, 3);
}

function widthPanes(input: WorkspaceInput): WorkspacePlan {
  const { box } = input;
  const roomy = input.plan.widthClass === 'large' || input.plan.widthClass === 'extraLarge';
  const fits = Math.max(1, Math.floor(box.width / SIZES.minPane));
  const planned = Math.max(1, input.plan.panes.length);
  // A large window shows three panes with the inspector open, or as soon as something is opened beside.
  const wanted = input.hasContext && roomy ? 3 : planned;
  const c: Ctx = { box, canShowThree: fits >= 3 && roomy, listW: clamp(input.listWidth ?? LIST_PANE_WIDTH, SIZES.minPane, SIZES.inspector.max) };
  const n = Math.min(wanted, fits, input.noList ? 2 : 3);
  if (n <= 1) return onePane(input, c);
  return n === 2 ? twoPanes(input, c, planned) : threePanes(input, c);
}

export function planWorkspace(input: WorkspaceInput): WorkspacePlan {
  const fold = separatingFold(input.folds);
  const hinge = foldInBox(fold, input.box);
  if (fold && hinge && fold.orientation === 'horizontal' && input.plan.tabletop) return tabletopPanes(input, hinge);
  if (fold && hinge && fold.orientation === 'vertical') return bookPanes(input, hinge);
  return widthPanes(input);
}

/** Every shown slot, for tests: none may overlap another or the hinge. */
export const shownSlots = (p: WorkspacePlan): Array<[SlotId, Slot]> =>
  (['list', 'main', 'context'] as SlotId[]).map((id): [SlotId, Slot] => [id, p[id]]).filter(([, s]) => s.visible);
