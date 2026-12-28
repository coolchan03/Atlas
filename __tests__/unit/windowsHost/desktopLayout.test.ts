import { clampSidebar, migrateDesktopLayout, SIDEBAR_MAX, SIDEBAR_MIN } from '../../../src/windowsHost/desktopLayout';
import { addTab, canReopenTab, MAX_TABS, migrateTabs, moveTab, removeTab, rememberClosed, MAX_CLOSED, routeForTab, stepTab, tabForRoute, tabKey, type WorkspaceTab } from '../../../src/windowsHost/workspaceTabs';
import { BUILT_IN_LAYOUTS, cleanLayoutName, clampInspector, findLayout, MAX_LAYOUTS, withLayout, withoutLayout } from '../../../src/windowsHost/savedLayouts';
import { fitInspector } from '../../../src/navigation/WideNavLayout';
import { menuPosition } from '../../../src/windowsHost/ContextMenu';

const chat = (id: string): WorkspaceTab => ({ kind: 'chat', id });
const keys = (tabs: WorkspaceTab[]) => tabs.map(tabKey);

describe('Windows layout rules', () => {
  it('keeps the sidebar between its limits', () => {
    expect(clampSidebar(50)).toBe(SIDEBAR_MIN);
    expect(clampSidebar(9999)).toBe(SIDEBAR_MAX);
    expect(clampSidebar(300.4)).toBe(300);
  });

  it('opens a tab once, keeps the active one and drops the oldest past the limit', () => {
    expect(addTab([chat('a')], chat('a'))).toHaveLength(1);
    const many = Array.from({ length: MAX_TABS }, (_, i) => chat(`c${i}`));
    expect(keys(addTab(many, chat('new'), 'chat:c0'))).toEqual(['chat:c0', ...keys(many.slice(2)), 'chat:new']);
  });

  it('shows the right neighbour after closing the active tab and remembers what was closed', () => {
    const tabs = [chat('a'), chat('b'), chat('c')];
    expect(removeTab(tabs, 'chat:b', 'chat:b').next?.id).toBe('c');
    expect(removeTab(tabs, 'chat:c', 'chat:c').next?.id).toBe('b');
    expect(removeTab(tabs, 'chat:a', 'chat:c').next?.id).toBe('c');
    expect(removeTab([chat('a')], 'chat:a', 'chat:a')).toEqual({ tabs: [], next: null, closed: chat('a') });
    const closed = Array.from({ length: MAX_CLOSED + 3 }, (_, i) => chat(`x${i}`)).reduce(rememberClosed, [] as WorkspaceTab[]);
    expect(closed).toHaveLength(MAX_CLOSED);
    expect(closed[0].id).toBe(`x${MAX_CLOSED + 2}`);
  });

  it('moves and cycles tabs', () => {
    const tabs = [chat('a'), chat('b'), chat('c')];
    expect(keys(moveTab(tabs, 'chat:a', 5))).toEqual(['chat:b', 'chat:c', 'chat:a']);
    expect(stepTab(tabs, 'chat:c', 1)?.id).toBe('a');
    expect(stepTab(tabs, 'chat:a', -1)?.id).toBe('c');
  });

  it('reopens a closed tab only when its chat still exists and is not private or protected', () => {
    const chats = [
      { id: 'open', isPrivate: false },
      { id: 'secret', isPrivate: true },
      { id: 'pinned', pinVerifier: 'hash' },
      { id: 'blob', protectedBlob: 'data' },
    ];
    expect(canReopenTab(chat('open'), chats)).toBe(true);
    expect(canReopenTab(chat('secret'), chats)).toBe(false);
    expect(canReopenTab(chat('pinned'), chats)).toBe(false);
    expect(canReopenTab(chat('blob'), chats)).toBe(false);
    expect(canReopenTab(chat('deleted'), chats)).toBe(false);
    expect(canReopenTab(chat('new'), chats)).toBe(true);
    expect(canReopenTab({ kind: 'artifact', id: 'a1' }, chats)).toBe(true);
  });

  it('turns chats, artifacts and project documents into tabs and back', () => {
    expect(tabForRoute({ name: 'Chat', params: { conversationId: 'k' } })).toMatchObject({ kind: 'chat', id: 'k' });
    expect(tabForRoute({ name: 'Artifacts', params: { artifactId: 'z' } })).toMatchObject({ kind: 'artifact', id: 'z' });
    const doc = tabForRoute({ name: 'ProjectDocument', params: { projectId: 'p', docId: 4, name: 'Plan.pdf' } });
    expect(doc).toMatchObject({ kind: 'document', id: 'p/4' });
    expect(routeForTab(doc!)).toEqual({ name: 'ProjectDocument', params: expect.objectContaining({ projectId: 'p', docId: 4 }) });
    expect(tabForRoute({ name: 'HomeTab' })).toBeNull();
  });

  it('reads tabs saved by the old Windows app and drops what it cannot read', () => {
    expect(migrateTabs(['a', 7, { kind: 'artifact', id: 'z' }, { kind: 'nope', id: 'q' }])).toEqual([chat('a'), { kind: 'artifact', id: 'z' }]);
    const old = migrateDesktopLayout({ sidebarWidth: 5000, tabs: ['a'], chatFirst: true }, 1);
    expect(old).toMatchObject({ sidebarWidth: SIDEBAR_MAX, tabs: [chat('a')], chatFirst: false, layouts: [] });
    expect(migrateDesktopLayout({ chatFirst: true }, 2).chatFirst).toBe(true);
  });

  it('saves layouts by name, replaces one of the same name and refuses built-in names', () => {
    const snap = { sidebarWidth: 300, sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 9999 };
    const one = withLayout([], '  Writing   desk ', snap);
    expect(one).toEqual([{ name: 'Writing desk', ...snap, inspectorWidth: clampInspector(9999) }]);
    expect(withLayout(one, 'writing desk', { ...snap, sidebarWidth: 200 })).toHaveLength(1);
    expect(() => cleanLayoutName('focus')).toThrow('Focus is a built-in layout. Pick another name.');
    expect(() => cleanLayoutName('   ')).toThrow('Give the layout a name.');
    const full = Array.from({ length: MAX_LAYOUTS + 1 }, (_, i) => `L${i}`).reduce((all, n) => withLayout(all, n, snap), [] as ReturnType<typeof withLayout>);
    expect(full.map((l) => l.name)[0]).toBe('L1');
    expect(withoutLayout(one, 'WRITING DESK')).toEqual([]);
    expect(findLayout([], 'review')).toBe(BUILT_IN_LAYOUTS[2]);
  });

  it('keeps the main pane readable when the inspector is open', () => {
    expect(fitInspector(340, 1600)).toBe(340);
    expect(fitInspector(560, 800)).toBe(480);
    expect(fitInspector(340, 500)).toBe(0);
  });

  it('keeps a right-click menu inside the window', () => {
    expect(menuPosition({ x: 990, y: 790 }, 3, { width: 1000, height: 800 })).toEqual({ left: 796, top: 680 });
    expect(menuPosition({ x: 10, y: 10 }, 3, { width: 1000, height: 800 })).toEqual({ left: 10, top: 10 });
  });
});
