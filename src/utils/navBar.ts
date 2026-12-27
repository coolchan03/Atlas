import { currentTarget, featureAvailability } from '../platform/featureSupport';
import { resolveAction } from '../platform/dependencyGraph';

/** Pure static readiness check for bar items; keeping it here avoids a store/readiness import cycle. */
function barScreenAllowed(screen: string): boolean {
  const target = currentTarget();
  if (!featureAvailability(screen, target).available) return false;
  return resolveAction(screen, 'open', { target }).allowed;
}

/**
 * The customizable bottom bar. Every destination is always registered as a tab route (so
 * navigate('ModelsTab') keeps working wherever it is called from), and the person's choice only
 * decides which ones are shown and in what order. Pure rules live here; the navigator and the
 * settings screen both use them.
 */

export type NavItemId =
  | 'home' | 'chats' | 'workspace' | 'models' | 'settings'
  | 'emergency' | 'library' | 'brief' | 'compass' | 'phrases' | 'recorder' | 'survival' | 'language'
  | 'agents' | 'artifacts' | 'tools' | 'tasks' | 'more';

export interface NavItem {
  id: NavItemId;
  label: string;
  icon: string;
  /** Tab route name. */
  route: string;
  /** Shortcut items open this full-screen destination (a route name in the root stack) instead of a tab page. */
  target?: string;
  description: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: 'home', route: 'HomeTab', description: 'Your overview and quick starts' },
  { id: 'chats', label: 'Chats', icon: 'message-circle', route: 'ChatsTab', description: 'All conversations' },
  { id: 'workspace', label: 'Projects', icon: 'folder', route: 'ProjectsTab', description: 'Projects, agents and study' },
  { id: 'language', label: 'Language', icon: 'book', route: 'LanguageTab', target: 'Language', description: 'Learn a language: lessons, games, calls' },
  { id: 'models', label: 'Models', icon: 'cpu', route: 'ModelsTab', description: 'Download, import and manage models' },
  { id: 'settings', label: 'Settings', icon: 'settings', route: 'SettingsTab', description: 'Always shown, so you can always change this' },
  { id: 'emergency', label: 'Emergency', icon: 'alert-triangle', route: 'EmergencyTab', target: 'Emergency', description: 'Emergency mode' },
  { id: 'library', label: 'Library', icon: 'book-open', route: 'LibraryTab', target: 'OfflineLibrary', description: 'Offline library' },
  { id: 'brief', label: 'Daily brief', icon: 'sun', route: 'BriefTab', description: 'Daily briefing' },
  { id: 'compass', label: 'Compass', icon: 'compass', route: 'CompassTab', target: 'Compass', description: 'Compass' },
  { id: 'phrases', label: 'Phrases', icon: 'globe', route: 'PhrasesTab', target: 'Phrases', description: 'Phrase trainer' },
  { id: 'recorder', label: 'Record', icon: 'mic', route: 'RecorderTab', target: 'Recorder', description: 'Recorder with speaker labels' },
  { id: 'survival', label: 'Manual', icon: 'life-buoy', route: 'SurvivalTab', target: 'SurvivalManual', description: 'Survival manual' },
  { id: 'agents', label: 'Agents', icon: 'users', route: 'AgentsTab', description: 'Your agents and the Atlas emergency agent' },
  { id: 'artifacts', label: 'Artifacts', icon: 'layers', route: 'ArtifactsTab', target: 'Artifacts', description: 'Documents, code and widgets you made' },
  { id: 'tools', label: 'Tools', icon: 'tool', route: 'ToolsTab', target: 'ToolsLibrary', description: 'Tools and widgets' },
  { id: 'tasks', label: 'Tasks', icon: 'check-square', route: 'TasksTab', target: 'TaskCenter', description: 'Scheduled and long-running tasks' },
  { id: 'more', label: 'More', icon: 'menu', route: 'MoreTab', description: 'Home, models, settings and everything else' },
];

/**
 * What holding a bottom tab does: the one thing you most often want from that area, without opening it first.
 * `link` is an atlas://app/... link (see appLinks.ts); `screen` opens a full-screen page.
 */
export const TAB_LONG_PRESS: Partial<Record<NavItemId, { label: string; link?: string; screen?: string }>> = {
  home: { label: 'Search', screen: 'Search' },
  chats: { label: 'New chat', link: 'atlas://app/chat' },
  workspace: { label: 'New project', screen: 'ProjectEdit' },
  language: { label: 'Practice call', link: 'atlas://app/call' },
  models: { label: 'Downloads', screen: 'DownloadManager' },
  settings: { label: 'Appearance', screen: 'Appearance' },
};

export interface NavBarSetting {
  /** Order of every item; items missing here are appended in their default place. */
  order?: NavItemId[];
  /** Items switched off. When never set, only the default four are on. */
  hidden?: NavItemId[];
  /** Show a text label under each icon (default on). */
  labels?: boolean;
}

export const MAX_VISIBLE = 5;
export const MIN_VISIBLE = 2;
/** Settings cannot be hidden: it is where this is changed. */
export const LOCKED: NavItemId = 'settings';
/** Out of the box: Home, Chats, Workspace, Learn and Settings. Models and the other shortcuts are one tap away elsewhere. */
export const DEFAULT_HIDDEN: NavItemId[] = ['models', 'emergency', 'library', 'brief', 'compass', 'phrases', 'recorder', 'survival', 'agents', 'artifacts', 'tools', 'tasks', 'more'];

const ALL = NAV_ITEMS.map((i) => i.id);
/** Items the Atlantis shell added; a bar arranged before them keeps them off until the person turns them on. */
const SHELL_ITEMS: NavItemId[] = ['agents', 'artifacts', 'tools', 'tasks', 'more'];
export const navItem = (id: NavItemId): NavItem => NAV_ITEMS.find((i) => i.id === id)!;

export interface ResolvedNavBar { order: NavItemId[]; visible: NavItemId[]; labels: boolean }

/** The full order, the shown items (at most five, always including Settings) and the label choice. */
export function resolveNavBar(setting?: NavBarSetting, max: number = MAX_VISIBLE): ResolvedNavBar {
  const known = (setting?.order ?? []).filter((id, i, a) => ALL.includes(id) && a.indexOf(id) === i);
  const order = [...known, ...ALL.filter((id) => !known.includes(id))];
  // Items added in a later version (not in the saved order) start hidden, like on a fresh install.
  const added = setting?.order ? DEFAULT_HIDDEN.filter((id) => !setting.order!.includes(id))
    : setting?.hidden ? SHELL_ITEMS.filter((id) => !setting.hidden!.includes(id)) : [];
  const hidden = new Set([...(setting?.hidden ?? DEFAULT_HIDDEN), ...added]);
  // Settings always stays reachable: on the bar itself, or inside More when More is on the bar.
  if (hidden.has('more')) hidden.delete(LOCKED);
  let visible = order.filter((id) => !hidden.has(id));
  if (visible.length > max) {
    const keep = visible.filter((id) => id !== LOCKED).slice(0, max - 1);
    visible = order.filter((id) => id === LOCKED || keep.includes(id));
  }
  if (visible.length < MIN_VISIBLE) {
    const extra = order.find((id) => !visible.includes(id));
    if (extra) visible = order.filter((id) => visible.includes(id) || id === extra);
  }
  return { order, visible, labels: setting?.labels !== false };
}

/** The bar the person sees (resolveShellNav for this window) and how many items it holds; edits start from it. */
export interface NavBarView { current?: ResolvedNavBar; max?: number }

/** Turns an item on or off. Returns the same setting when the change is not allowed. */
export function setNavItemVisible(setting: NavBarSetting | undefined, id: NavItemId, on: boolean): NavBarSetting {
  return editNavBar(setting, { id, on });
}

/** Moves an item one place earlier (-1) or later (+1) among all items. */
export function moveNavItem(setting: NavBarSetting | undefined, id: NavItemId, dir: -1 | 1): NavBarSetting {
  return editNavBar(setting, { id, dir });
}

/**
 * One change to the bar, starting from the bar the person sees (`view.current`), so the first edit on a phone or a
 * sidebar keeps what that bar showed instead of falling back to the older built-in defaults.
 */
export function editNavBar(setting: NavBarSetting | undefined, edit: { id: NavItemId; on?: boolean; dir?: -1 | 1 }, view: NavBarView = {}): NavBarSetting {
  const current = view.current ?? resolveNavBar(setting);
  const { id } = edit;
  if (edit.dir) {
    const i = current.order.indexOf(id);
    const j = i + edit.dir;
    if (i < 0 || j < 0 || j >= current.order.length) return setting ?? {};
    const order = [...current.order];
    [order[i], order[j]] = [order[j], order[i]];
    return { ...setting, order, hidden: ALL.filter((x) => !current.visible.includes(x)) };
  }
  const on = !!edit.on;
  const shown = current.visible.includes(id);
  if (on === shown) return setting ?? {};
  if (!on && (!canHide(id, current.visible) || current.visible.length <= MIN_VISIBLE)) return setting ?? {};
  if (on && current.visible.length >= (view.max ?? MAX_VISIBLE)) return setting ?? {};
  const hidden = ALL.filter((x) => (x === id ? !on : !current.visible.includes(x)));
  return { ...setting, order: current.order, hidden };
}

/** The Atlantis shell's destinations (src/design/shell.ts) as bar items. "projects" is the Workspace tab. */
const SHELL_TO_NAV: Record<string, NavItemId> = {
  home: 'home', chats: 'chats', projects: 'workspace', agents: 'agents', artifacts: 'artifacts',
  tools: 'tools', tasks: 'tasks', settings: 'settings', more: 'more',
};

/** True once the person arranged the bar themselves; their arrangement then wins over the shell's defaults. */
export const isNavCustomized = (setting?: NavBarSetting): boolean => !!(setting?.order?.length || setting?.hidden);

/**
 * The bar for this window: the person's own arrangement when they made one, otherwise the shell's destinations for the
 * navigation in use (five on a phone's bottom bar with Settings inside More; up to eight on a rail or sidebar).
 */
export function resolveShellNav(setting: NavBarSetting | undefined, destinations: string[]): ResolvedNavBar {
  // Screens this build cannot open now (the Compass on Windows, an undeclared screen) are never offered in the bar
  // (device feedback row 27, audit A01). Readiness includes the screen's own requirements and the open action.
  const offered = (id: NavItemId) => {
    const item = navItem(id);
    return barScreenAllowed(item.target ?? item.route);
  };
  // A sidebar or rail holds more than a phone's bottom bar, so a customised bar there may keep that many.
  if (isNavCustomized(setting)) {
    const r = resolveNavBar(setting, navLimit(destinations));
    return { ...r, order: r.order.filter(offered), visible: r.visible.filter(offered) };
  }
  const visible = destinations.map((d) => SHELL_TO_NAV[d]).filter((id): id is NavItemId => !!id).filter(offered);
  const order = [...visible, ...ALL.filter((id) => !visible.includes(id) && offered(id))];
  return { order, visible, labels: setting?.labels !== false };
}

/** How many items this window's bar can show: five on a phone's bottom bar, more on a rail or sidebar. */
export const navLimit = (destinations: string[]): number => Math.max(MAX_VISIBLE, destinations.length);

/** Settings can leave the bar only while More (which holds it) stays; More can leave only while Settings is on the bar. */
export const canHide = (id: NavItemId, visible: NavItemId[]): boolean =>
  id === LOCKED ? visible.includes('more') : id === 'more' ? visible.includes(LOCKED) : true;
