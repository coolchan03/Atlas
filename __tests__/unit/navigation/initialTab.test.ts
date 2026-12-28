import { initialMainTab } from '../../../src/navigation/initialTab';
import { NAV_ITEMS, resolveShellNav, type NavBarSetting, type NavItemId } from '../../../src/utils/navBar';

/** The tab ids the main navigator gives a real page; shortcut tabs (Language, Compass...) have no page of their own. */
const PAGE_IDS: NavItemId[] = ['home', 'chats', 'workspace', 'models', 'settings', 'brief', 'agents', 'more', 'tools'];
const hasPage = (id: string) => PAGE_IDS.includes(id as NavItemId);

describe('initialMainTab', () => {
  it.each(PAGE_IDS)('starts on %s when it is the first visible tab with a page', (id) => {
    const route = NAV_ITEMS.find((item) => item.id === id)!.route;
    expect(initialMainTab([id, ...PAGE_IDS.filter((other) => other !== id)], hasPage)).toBe(route);
  });

  it('follows the person\'s tab order', () => {
    expect(initialMainTab(['home', 'chats'], hasPage)).toBe('HomeTab');
    expect(initialMainTab(['chats', 'home'], hasPage)).toBe('ChatsTab');
    expect(initialMainTab(['workspace', 'models', 'chats'], hasPage)).toBe('ProjectsTab');
  });

  it('skips shortcut tabs that have no page of their own', () => {
    expect(initialMainTab(['language', 'compass', 'tools'], hasPage)).toBe('ToolsTab');
    expect(initialMainTab(['emergency', 'chats'], hasPage)).toBe('ChatsTab');
  });

  it('picks a valid page fallback when the visible list is stale or empty', () => {
    expect(initialMainTab([], hasPage)).toBe('HomeTab');
    expect(initialMainTab(['deleted-tab'], hasPage)).toBe('HomeTab');
    expect(initialMainTab(['language', 'compass'], hasPage)).toBe('HomeTab');
    expect(initialMainTab(['unknown', 'agents'], hasPage)).toBe('AgentsTab');
  });

  it('falls back to a registered route even when no tab is marked as a page', () => {
    const none = () => false;
    expect(initialMainTab(['home', 'chats'], none)).toBe('HomeTab');
    expect(initialMainTab(['language'], none)).toBe('LanguageTab');
    expect(initialMainTab(['deleted-tab'], none)).toBe('HomeTab');
  });

  it('uses resolveShellNav output: rearranged tabs start on the first visible page', () => {
    const destinations = ['home', 'chats', 'projects', 'agents', 'artifacts', 'tools', 'tasks', 'settings'];
    const setting: NavBarSetting = {
      order: ['chats', 'home', 'workspace', 'settings', 'models'],
      hidden: ['agents', 'artifacts', 'tools', 'tasks', 'more', 'language', 'emergency', 'library', 'brief', 'compass', 'phrases', 'recorder', 'survival'],
    };
    const { visible } = resolveShellNav(setting, destinations);
    expect(visible[0]).toBe('chats');
    expect(initialMainTab(visible, hasPage)).toBe('ChatsTab');
  });

  it('uses resolveShellNav output: stale saved order still lands on a page tab', () => {
    const destinations = ['home', 'chats', 'projects', 'agents', 'artifacts', 'tools', 'tasks', 'settings'];
    const { visible } = resolveShellNav({ order: ['unknown' as NavItemId], hidden: [] }, destinations);
    expect(initialMainTab(visible, hasPage)).toBe('HomeTab');
  });
});
