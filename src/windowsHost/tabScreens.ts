/**
 * In the Windows app each document, artifact and tool tab has a screen of its own. The root stack tells routes of one screen
 * apart by the tab key (`getId`), so switching tabs brings that tab's own screen forward, still mounted, with its scroll place,
 * cursor and edits as they were, instead of handing the one screen new params. A chat stays a single screen: the app has one
 * message queue. When a tab closes, its screen leaves the stack, so closed tabs hold no memory.
 * Phones and tablets keep the one-screen behaviour: there `getId` gives nothing.
 */
import { CommonActions } from '@react-navigation/native';
import { currentTarget } from '../platform/featureSupport';
import { navigationRef } from '../utils/navigationRef';
import { tabForRoute, tabKey, type WorkspaceTab } from './workspaceTabs';

/** The screens that get one instance per tab. */
export const TAB_SCREENS = ['ProjectDocument', 'Artifacts', 'Widget'] as const;

const tabKeyOf = (name: string, params: object | undefined): string | undefined => {
  const tab = tabForRoute({ name, params });
  return tab && tab.kind !== 'chat' ? tabKey(tab) : undefined;
};

/** The root stack's `getId` for a tab screen: the tab key on Windows, nothing elsewhere. */
export const tabScreenId = (name: string) => ({ params }: { params?: object }): string | undefined =>
  (currentTarget() === 'windows' ? tabKeyOf(name, params) : undefined);

type StackRoute = { key: string; name: string; params?: object };
type StackState = { index: number; routes: StackRoute[] } & Record<string, unknown>;

/**
 * Takes the screens of closed tabs off the root stack. The screen in front always stays, and so does any route that is not a
 * tab's own (a project list, the artifact library). Does nothing when nothing would change.
 */
export function pruneTabScreens(tabs: WorkspaceTab[]): void {
  if (!navigationRef.isReady()) return;
  const state = navigationRef.getRootState() as unknown as StackState | undefined;
  if (!state?.routes?.length) return;
  const open = new Set(tabs.map(tabKey));
  const focused = state.routes[state.index]?.key;
  const stays = (r: StackRoute) => {
    if (r.key === focused || !(TAB_SCREENS as readonly string[]).includes(r.name)) return true;
    const key = tabKeyOf(r.name, r.params);
    return !key || open.has(key);
  };
  const routes = state.routes.filter(stays);
  if (routes.length === state.routes.length) return;
  navigationRef.dispatch(CommonActions.reset({ ...state, routes, index: Math.max(0, routes.findIndex((r) => r.key === focused)) } as never));
}
