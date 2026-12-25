import {
  clampSidebar, clampSplit, migrateDesktopLayout, useDesktopLayout,
} from '../../../src/windowsHost/desktopLayout';
import {
  BUILT_IN_WINDOW_LAYOUTS, findWindowLayout, migrateWindowLayouts, paneRefFromTab, tabFromPaneRef,
} from '../../../src/windowsHost/savedLayouts';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { withSavedWindowLayout, type SavedWindowLayout } from '../../../src/workspace/windowLayout';

import type { WorkspaceTab } from '../../../src/windowsHost/workspaceTabs';

const reset = (layouts: SavedWindowLayout[] = []) => {
  useShellPrefs.setState({ sidebarCollapsed: false, inspectorOpen: false });
  useDesktopLayout.setState({
    sidebarWidth: 240, inspectorWidth: 340, inspectorDock: 'right', tabs: [], activeTabKey: null, closedTabs: [],
    layouts, restoreSession: true, chatFirst: false, toolsOpen: false, split: null, assistantFor: null, splitWidth: 520,
  });
};

const docTab = (id = 'p/4', title = 'Plan.pdf'): WorkspaceTab => ({
  kind: 'document', id, title, params: { projectId: 'p', docId: 4, name: title },
});

beforeEach(reset);

describe('window layout wiring (H02)', () => {
  it('uses the shared built-in layouts and finds them before saved ones', () => {
    expect(BUILT_IN_WINDOW_LAYOUTS.map((layout) => layout.name)).toEqual(['Standard', 'Focus', 'Review']);
    const review = findWindowLayout([], 'review');
    expect(review).toMatchObject({ name: 'Review', sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 400, inspectorDock: 'right' });
    expect(findWindowLayout([], 'Focus')).toMatchObject({ sidebarCollapsed: true, inspectorOpen: false });
    expect(findWindowLayout([], 'missing')).toBeUndefined();
  });

  it('migrates old saved layouts into the full window layout shape and drops bad entries', () => {
    const migrated = migrateWindowLayouts([
      { name: 'Old desk', sidebarWidth: 9999, sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 9999 },
      { name: 'Focus', sidebarWidth: 240 },
      null,
      7,
      { name: '' },
    ]);
    expect(migrated).toHaveLength(1);
    expect(migrated[0]).toMatchObject({
      name: 'Old desk', sidebarWidth: 480, inspectorWidth: 560, inspectorOpen: true,
      inspectorDock: 'right', splitOpen: false, splitWidth: 520, panes: [], activePaneId: null,
    });
    const fresh = withSavedWindowLayout([], 'Two panes', {
      availableWidth: 1600, sidebarWidth: 300, sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 360,
      inspectorDock: 'left', splitOpen: true, splitWidth: 600,
      panes: [{ id: 'document:p/4', kind: 'document', title: 'Plan.pdf' }, { id: 'artifact:a1', kind: 'artifact' }],
      activePaneId: 'document:p/4',
    });
    expect(migrateWindowLayouts(JSON.parse(JSON.stringify(fresh)))).toEqual(fresh);
  });

  it('reads old desktop layout data with the inspector dock defaulted and repairs layouts', () => {
    const old = migrateDesktopLayout({
      sidebarWidth: 3000, inspectorWidth: 10, inspectorDock: 'top',
      layouts: [{ name: 'Legacy', sidebarWidth: 300, sidebarCollapsed: true, inspectorOpen: false, inspectorWidth: 350 }],
    }, 2);
    expect(old.sidebarWidth).toBe(480);
    expect(old.inspectorWidth).toBe(280);
    expect(old.inspectorDock).toBe('right');
    expect(old.layouts).toHaveLength(1);
    expect(old.layouts?.[0]).toMatchObject({
      name: 'Legacy', sidebarWidth: 300, sidebarCollapsed: true, inspectorWidth: 350, inspectorDock: 'right', splitOpen: false, panes: [],
    });
  });

  it('saves and restores dock side, widths, split pane and shell prefs together', () => {
    useShellPrefs.setState({ sidebarCollapsed: true, inspectorOpen: true });
    useDesktopLayout.setState({
      sidebarWidth: 310, inspectorWidth: 420, inspectorDock: 'left', splitWidth: 640, split: docTab(),
    });
    useDesktopLayout.getState().saveLayout('  Writing   desk ');
    const saved = useDesktopLayout.getState().layouts[0];
    expect(saved).toMatchObject({
      name: 'Writing desk', sidebarWidth: 310, sidebarCollapsed: true, inspectorOpen: true, inspectorWidth: 420,
      inspectorDock: 'left', splitOpen: true, splitWidth: 640,
      panes: [{ id: 'document:p/4', kind: 'document', title: 'Plan.pdf' }], activePaneId: 'document:p/4',
    });

    reset(useDesktopLayout.getState().layouts);
    expect(useDesktopLayout.getState().applyLayout('writing desk')).toBe(true);
    expect(useShellPrefs.getState()).toMatchObject({ sidebarCollapsed: true, inspectorOpen: true });
    expect(useDesktopLayout.getState()).toMatchObject({
      sidebarWidth: 310, inspectorWidth: 420, inspectorDock: 'left', splitWidth: 640,
      split: { kind: 'document', id: 'p/4', params: { projectId: 'p', docId: 4, name: 'Plan.pdf' } },
    });
  });

  it('restores artifact and widget split panes, and closes the split for a saved layout without one', () => {
    useDesktopLayout.setState({ split: { kind: 'artifact', id: 'a9', title: 'Quarter sheet' } });
    useDesktopLayout.getState().saveLayout('Artifact');
    reset(useDesktopLayout.getState().layouts);
    useDesktopLayout.getState().applyLayout('Artifact');
    expect(useDesktopLayout.getState().split).toEqual({ kind: 'artifact', id: 'a9', title: 'Quarter sheet' });

    useDesktopLayout.setState({ split: { kind: 'widget', id: 'w1' } });
    useDesktopLayout.getState().saveLayout('Widget');
    reset(useDesktopLayout.getState().layouts);
    useDesktopLayout.setState({ split: { kind: 'widget', id: 'other' } });
    useDesktopLayout.getState().applyLayout('Widget');
    expect(useDesktopLayout.getState().split).toEqual({ kind: 'widget', id: 'w1' });

    useDesktopLayout.setState({ split: null });
    useDesktopLayout.getState().saveLayout('Closed split');
    reset(useDesktopLayout.getState().layouts);
    useDesktopLayout.setState({ split: { kind: 'artifact', id: 'a1' } });
    useDesktopLayout.getState().applyLayout('Closed split');
    expect(useDesktopLayout.getState().split).toBeNull();
  });

  it('applies built-in layouts without dropping the pane beside, and refuses bad names', () => {
    useDesktopLayout.setState({ split: { kind: 'widget', id: 'w1' }, inspectorDock: 'left' });
    expect(useDesktopLayout.getState().applyLayout('Review')).toBe(true);
    expect(useDesktopLayout.getState().inspectorDock).toBe('right');
    expect(useDesktopLayout.getState().split).toEqual({ kind: 'widget', id: 'w1' });
    expect(useShellPrefs.getState().inspectorOpen).toBe(true);
    expect(useDesktopLayout.getState().applyLayout('missing')).toBe(false);
    expect(() => useDesktopLayout.getState().saveLayout('Focus')).toThrow('Focus is a built-in layout. Pick another name.');
    expect(() => useDesktopLayout.getState().saveLayout('   ')).toThrow('Give the layout a name.');

    useDesktopLayout.getState().saveLayout('Desk');
    useDesktopLayout.getState().deleteLayout('desk');
    expect(useDesktopLayout.getState().layouts).toEqual([]);
  });

  it('maps tabs to pane references and back without restoring chats or malformed documents', () => {
    const ref = paneRefFromTab(docTab());
    expect(ref).toEqual({ id: 'document:p/4', kind: 'document', title: 'Plan.pdf' });
    expect(tabFromPaneRef(ref)).toEqual(docTab());
    expect(tabFromPaneRef({ id: 'widget:w1', kind: 'widget' })).toEqual({ kind: 'widget', id: 'w1' });
    expect(tabFromPaneRef({ id: 'artifact:a1', kind: 'artifact', title: 'Sheet' })).toEqual({ kind: 'artifact', id: 'a1', title: 'Sheet' });
    expect(tabFromPaneRef(paneRefFromTab({ kind: 'chat', id: 'c1' }))).toBeNull();
    expect(tabFromPaneRef({ id: 'document:no-number', kind: 'document' })).toBeNull();
    expect(tabFromPaneRef({ id: 'project:p1', kind: 'project' })).toBeNull();
    expect(clampSidebar(50)).toBe(180);
    expect(clampSplit(10)).toBe(320);
    expect(findWindowLayout([], 'standard')?.name).toBe('Standard');
  });
});
