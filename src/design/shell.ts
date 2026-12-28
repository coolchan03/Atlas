/**
 * The adaptive shell plan: given the window (and the fold, when the device reports one), decides which navigation the app
 * shows, how many panes fit and where they go. Pure, so every size and posture is tested without a device.
 *
 * Rules (spec parts 3 to 6):
 * - The Windows app always gets the desktop shell (menu bar, sidebar or icon rail). It never shows phone navigation, even
 *   in a narrow window: a narrow desktop window collapses the sidebar to an icon rail instead.
 * - Touch screens choose by usable WIDTH, never by device model: compact = phone (top bar + bottom navigation, one pane),
 *   medium = rail + one pane (two when a fold splits the screen), expanded = rail + two panes, extraLarge = rail + three.
 * - A separating fold (book posture) splits panes exactly at the hinge, so no control sits across it. A half-opened
 *   horizontal fold (tabletop) puts content on the top half and controls on the bottom half.
 */
import { BREAKPOINTS, SIZES, widthClassFor, type WidthClass } from './tokens';

export type ShellTarget = 'android' | 'ios' | 'windows' | 'web';
export type ShellKind = 'phone' | 'tablet' | 'foldable' | 'desktop';
export type ShellNav = 'bottom' | 'rail' | 'sidebar';

/** A display fold as Android's Jetpack WindowManager reports it, in dp, relative to the app window. */
export interface FoldFeature {
  /** flat = fully open, halfOpened = bent (book or tabletop). */
  state: 'flat' | 'halfOpened';
  /** vertical = the fold runs top to bottom (book), horizontal = left to right (tabletop / flip phone). */
  orientation: 'vertical' | 'horizontal';
  /** True when the fold splits the window into two logical areas (a hinge, or any half-opened fold). */
  isSeparating: boolean;
  bounds: { left: number; top: number; width: number; height: number };
}

export interface ShellInput {
  width: number;
  height: number;
  target: ShellTarget;
  /** Folds reported for this window (empty or missing on ordinary screens and on Windows). */
  folds?: FoldFeature[];
  /** Easy Mode: fewer destinations. */
  easyMode?: boolean;
  /** Desktop: the person collapsed the sidebar to icons. */
  sidebarCollapsed?: boolean;
  /** Desktop and large touch screens: the person opened the right-hand inspector. */
  inspectorOpen?: boolean;
  /** Desktop: sidebar width the person dragged to. */
  sidebarWidth?: number;
}

export interface PaneRect { x: number; y: number; width: number; height: number }

export type DestinationId = 'home' | 'chats' | 'projects' | 'agents' | 'artifacts' | 'tools' | 'tasks' | 'settings' | 'more';

export interface ShellPlan {
  kind: ShellKind;
  widthClass: WidthClass;
  nav: ShellNav;
  /** Width the navigation takes on the left (0 for bottom navigation). */
  navWidth: number;
  /** Desktop: the sidebar is an icon rail (collapsed by the person, or the window is narrow). */
  navCollapsed: boolean;
  /** Phone: the top bar with the Atlantis identity and the active agent or project. */
  topBar: boolean;
  /** Windows: File, Edit, View, Project, Agent, Tools, Help. */
  menuBar: boolean;
  /** Content panes, left to right (or top to bottom in tabletop), inside the area right of the navigation. */
  panes: PaneRect[];
  /** Gap kept clear for a hinge, in dp (0 when there is none). */
  hingeGap: number;
  /** Tabletop posture: content above the fold, controls below it. */
  tabletop: boolean;
  /** The inspector is shown as the last pane. */
  inspector: boolean;
  /** Desktop narrow window: secondary header actions move into an overflow menu. */
  overflowMenus: boolean;
  /** Primary destinations in order, for the active navigation. */
  destinations: DestinationId[];
  /** Touch targets: 48dp on touch screens, 32dp with a mouse. */
  targetSize: number;
}

const DESKTOP_DESTINATIONS: DestinationId[] = ['home', 'chats', 'projects', 'agents', 'artifacts', 'tools', 'tasks', 'settings'];
const PHONE_DESTINATIONS: DestinationId[] = ['chats', 'projects', 'agents', 'tools', 'more'];
const EASY_PHONE: DestinationId[] = ['home', 'chats', 'more'];
const EASY_WIDE: DestinationId[] = ['home', 'chats', 'projects', 'settings'];

/** Below this width a desktop window collapses its sidebar to icons. */
export const DESKTOP_SIDEBAR_EXPANDED_MIN = 900;
/** The desktop inspector hides first when the window is narrower than this. */
export const DESKTOP_INSPECTOR_MIN_WIDTH = BREAKPOINTS.large;
/** Below this width a desktop window keeps basic actions and moves the rest into an overflow menu. */
export const DESKTOP_OVERFLOW_MENU_BELOW = DESKTOP_SIDEBAR_EXPANDED_MIN;

export function destinationsFor(nav: ShellNav, easyMode = false): DestinationId[] {
  if (nav === 'bottom') return easyMode ? EASY_PHONE : PHONE_DESTINATIONS;
  return easyMode ? EASY_WIDE : DESKTOP_DESTINATIONS;
}

const clampSidebar = (w: number | undefined): number =>
  Math.round(Math.min(SIZES.sidebar.max, Math.max(SIZES.sidebar.min, w ?? SIZES.sidebar.default)));

/** The separating fold that matters for layout, if any (the first one; devices report at most one today). */
export function separatingFold(folds: FoldFeature[] | undefined): FoldFeature | undefined {
  return (folds ?? []).find((f) => f.isSeparating || f.state === 'halfOpened');
}

/** Splits [0, length) into `count` sizes, none under minPane; drops panes that do not fit. */
function split(length: number, count: number): number[] {
  const fits = Math.max(1, Math.floor(length / SIZES.minPane));
  const n = Math.max(1, Math.min(count, fits));
  const base = Math.floor(length / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? length - base * (n - 1) : base));
}

interface Frame { width: number; height: number; navWidth: number }

function planDesktop(input: ShellInput, { width, height }: Omit<Frame, 'navWidth'>): ShellPlan {
  const widthClass = widthClassFor(width);
  const navCollapsed = !!input.sidebarCollapsed || width < DESKTOP_SIDEBAR_EXPANDED_MIN;
  const navWidth = navCollapsed ? SIZES.rail : clampSidebar(input.sidebarWidth);
  const area = Math.max(0, width - navWidth);
  const wantsInspector = !!input.inspectorOpen && width >= DESKTOP_INSPECTOR_MIN_WIDTH && area - SIZES.inspector.default >= SIZES.minPane;
  const inspectorWidth = wantsInspector ? SIZES.inspector.default : 0;
  const main = area - inspectorWidth;
  const top = SIZES.menuBar;
  const h = Math.max(0, height - top);
  const panes: PaneRect[] = [{ x: navWidth, y: top, width: main, height: h }];
  if (wantsInspector) panes.push({ x: navWidth + main, y: top, width: inspectorWidth, height: h });
  return {
    kind: 'desktop', widthClass, nav: 'sidebar', navWidth, navCollapsed, topBar: false, menuBar: true,
    panes, hingeGap: 0, tabletop: false, inspector: wantsInspector,
    overflowMenus: width < DESKTOP_OVERFLOW_MENU_BELOW,
    destinations: destinationsFor('sidebar', input.easyMode), targetSize: SIZES.pointerTarget,
  };
}

/** Panes either side of a separating fold: above and below when bent (tabletop), left and right otherwise. */
function foldPanes(fold: FoldFeature, { width, height, navWidth }: Frame): PaneRect[] {
  const b = fold.bounds;
  if (fold.orientation === 'horizontal') {
    const bottomY = b.top + b.height;
    const area = width - navWidth;
    return [
      { x: navWidth, y: 0, width: area, height: Math.max(0, b.top) },
      { x: navWidth, y: bottomY, width: area, height: Math.max(0, height - bottomY) },
    ];
  }
  const rightX = b.left + b.width;
  return [
    { x: navWidth, y: 0, width: Math.max(0, b.left - navWidth), height },
    { x: rightX, y: 0, width: Math.max(0, width - rightX), height },
  ];
}

/** No fold: panes by width. Phone 1, medium 1, expanded 2, extraLarge 3 (or 3 with the inspector open on large). */
function widthPanes({ width, height, navWidth }: Frame, inspectorOpen?: boolean): PaneRect[] {
  const widthClass = widthClassFor(width);
  const wide = widthClass === 'extraLarge' || (widthClass === 'large' && !!inspectorOpen);
  const wanted = wide ? 3 : widthClass === 'expanded' || widthClass === 'large' ? 2 : 1;
  let x = navWidth;
  return split(Math.max(0, width - navWidth), wanted).map((w) => { const r = { x, y: 0, width: w, height }; x += w; return r; });
}

export function planShell(input: ShellInput): ShellPlan {
  const width = Math.max(0, input.width);
  const height = Math.max(0, input.height);
  const widthClass = widthClassFor(width);
  if (input.target === 'windows') return planDesktop(input, { width, height });

  const fold = separatingFold(input.folds);
  const phone = widthClass === 'compact' && fold?.orientation !== 'vertical';
  const nav: ShellNav = phone ? 'bottom' : 'rail';
  const navWidth = nav === 'rail' ? SIZES.rail : 0;
  const tabletop = fold?.orientation === 'horizontal';
  const panes = fold ? foldPanes(fold, { width, height, navWidth }) : widthPanes({ width, height, navWidth }, input.inspectorOpen);
  return {
    kind: fold ? 'foldable' : phone ? 'phone' : 'tablet',
    widthClass, nav, navWidth, navCollapsed: nav === 'rail', topBar: phone, menuBar: false,
    destinations: destinationsFor(nav, input.easyMode), targetSize: SIZES.touchTarget,
    panes,
    hingeGap: fold ? (tabletop ? fold.bounds.height : fold.bounds.width) : 0,
    tabletop,
    inspector: !fold && panes.length === 3,
    overflowMenus: false,
  };
}

/** Phones and folded covers use this many panes; exported so screens can ask "is this a multi-pane layout". */
export const isMultiPane = (plan: ShellPlan): boolean => plan.panes.length > 1 && !plan.tabletop;

/** True when a rectangle (a control) crosses the hinge; layouts use it in tests to prove nothing straddles a fold. */
export function crossesFold(rect: PaneRect, fold: FoldFeature | undefined): boolean {
  if (!fold) return false;
  const b = fold.bounds;
  return rect.x < b.left + b.width && rect.x + rect.width > b.left && rect.y < b.top + b.height && rect.y + rect.height > b.top;
}

export { BREAKPOINTS };
