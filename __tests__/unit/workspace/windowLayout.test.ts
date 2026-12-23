import {
  captureSavedWindowLayout, cleanWindowLayoutName, clampInspectorWidth, clampSplitWidth, computeWindowGeometry,
  findSavedWindowLayout, MAX_SAVED_LAYOUTS, parseSavedWindowLayout, planSideBySide, resizeSideBySide,
  sideBySideWidths, withSavedWindowLayout, withoutSavedWindowLayout, type SavedWindowLayout, type WindowGeometryInput,
} from '../../../src/workspace/windowLayout';

const geometry = (over: Partial<WindowGeometryInput> = {}): WindowGeometryInput => ({
  availableWidth: 1500, sidebarWidth: 240, sidebarCollapsed: false, inspectorOpen: false, inspectorWidth: 340,
  inspectorDock: 'right', splitOpen: false, splitWidth: 520, ...over,
});

describe('window geometry (H02)', () => {
  it('puts the inspector on the right by default and on the left when docked left', () => {
    const right = computeWindowGeometry(geometry({ inspectorOpen: true }));
    expect(right.order).toEqual(['sidebar', 'main', 'beside', 'inspector']);
    expect(right.inspector).toBe(340);
    expect(right.main).toBe(1500 - 240 - 340);
    const left = computeWindowGeometry(geometry({ inspectorOpen: true, inspectorDock: 'left' }));
    expect(left.order).toEqual(['sidebar', 'inspector', 'main', 'beside']);
    expect(left.main).toBe(right.main);
    // An unknown side falls back to the right.
    expect(computeWindowGeometry(geometry({ inspectorOpen: true, inspectorDock: 'top' as never })).inspectorDock).toBe('right');
  });

  it('shows the split pane and the inspector together only when the main pane keeps its minimum width', () => {
    const both = computeWindowGeometry(geometry({ inspectorOpen: true, splitOpen: true, availableWidth: 1600 }));
    expect(both.inspectorVisible).toBe(true);
    expect(both.besideVisible).toBe(true);
    expect(both.main).toBe(1600 - 240 - 340 - 520);
    expect(both.main).toBeGreaterThanOrEqual(320);
    expect(both.order).toEqual(['sidebar', 'main', 'beside', 'inspector']);

    // 900 wide: sidebar 240 + inspector 340 leaves 320 for main, so no room is left for the split pane.
    const tight = computeWindowGeometry(geometry({ availableWidth: 900, inspectorOpen: true, splitOpen: true }));
    expect(tight.inspectorVisible).toBe(true);
    expect(tight.besideVisible).toBe(false);
    expect(tight.main).toBe(320);

    // 760 wide: even the inspector does not fit beside the main pane.
    const narrowWindow = computeWindowGeometry(geometry({ availableWidth: 760, inspectorOpen: true, splitOpen: false }));
    expect(narrowWindow.inspectorVisible).toBe(false);
    expect(narrowWindow.main).toBe(760 - 240);

    // 480 wide: the sidebar is hidden so the main pane keeps its minimum.
    const tiny = computeWindowGeometry(geometry({ availableWidth: 480 }));
    expect(tiny.sidebarVisible).toBe(false);
    expect(tiny.main).toBe(480);
  });

  it('shrinks the inspector or split pane to protect the main pane and clamps odd values', () => {
    const fitInspector = computeWindowGeometry(geometry({ availableWidth: 1000, inspectorOpen: true, inspectorWidth: 9999 }));
    expect(fitInspector.inspector).toBe(440);
    expect(fitInspector.main).toBe(320);

    const fitSplit = computeWindowGeometry(geometry({ availableWidth: 1100, splitOpen: true, splitWidth: 9999 }));
    expect(fitSplit.beside).toBe(1100 - 240 - 320);
    expect(fitSplit.main).toBe(320);

    expect(clampInspectorWidth(Number.NaN)).toBe(340);
    expect(clampInspectorWidth(10)).toBe(280);
    expect(clampInspectorWidth(9000)).toBe(560);
    expect(clampSplitWidth(Number.NaN)).toBe(520);
    expect(clampSplitWidth(10)).toBe(320);
    expect(clampSplitWidth(9000)).toBe(1200);
  });
});

describe('side-by-side project panes (H02)', () => {
  const project = (id: string, preferredWidth?: number) => ({ id, kind: 'project' as const, title: id, ...(preferredWidth ? { preferredWidth } : {}) });

  it('shows three projects side by side, fills the room and never goes under the minimum width', () => {
    const plan = planSideBySide([project('books'), project('tax'), project('shop')], 1500);
    expect(plan.visible.map((p) => p.id)).toEqual(['books', 'tax', 'shop']);
    expect(plan.overflow).toEqual([]);
    const widths = sideBySideWidths(plan);
    expect(widths).toEqual([500, 500, 500]);
    expect(widths.every((w) => w >= plan.minWidth)).toBe(true);
    expect(widths.reduce((a, b) => a + b, 0)).toBe(1500);
  });

  it('moves extra panes to overflow and keeps the active pane visible without reordering it', () => {
    const panes = [project('a'), project('b'), project('c'), project('d')];
    const plan = planSideBySide(panes, 1600, 'd');
    expect(plan.visible.map((p) => p.id)).toEqual(['a', 'b', 'd']);
    expect(plan.overflow.map((p) => p.id)).toEqual(['c']);
    expect(plan.widths.d).toBeDefined();
    expect(plan.widths.c).toBeUndefined();

    const two = planSideBySide(panes, 700, 'd');
    expect(two.visible.map((p) => p.id)).toEqual(['a', 'd']);
    expect(two.widths.a + two.widths.d).toBe(700);

    const narrow = planSideBySide(panes, 500, 'b');
    expect(narrow.visible.map((p) => p.id)).toEqual(['b']);
    expect(narrow.overflow.map((p) => p.id)).toEqual(['a', 'c', 'd']);
    expect(narrow.widths.b).toBe(500);
    expect(planSideBySide([], 800)).toEqual({ visible: [], overflow: [], widths: {}, totalWidth: 800, minWidth: 320 });
  });

  it('shares extra room by preferred width and deduplicates pane ids', () => {
    const plan = planSideBySide([project('a', 300), project('a', 300), project('b', 100)], 1024);
    expect(plan.visible.map((p) => p.id)).toEqual(['a', 'b']);
    expect(plan.widths.a + plan.widths.b).toBe(1024);
    expect(plan.widths.a).toBeGreaterThan(plan.widths.b);
    expect(plan.widths.b).toBeGreaterThanOrEqual(320);
  });

  it('resizes one pane without shrinking another below the minimum or changing the total width', () => {
    const plan = planSideBySide([project('a'), project('b'), project('c')], 1500);
    const wider = resizeSideBySide(plan, 'a', 700);
    expect(wider.widths.a).toBe(700);
    expect(wider.widths.b + wider.widths.c).toBe(800);
    expect(wider.widths.b).toBeGreaterThanOrEqual(320);
    expect(wider.widths.c).toBeGreaterThanOrEqual(320);
    expect(sideBySideWidths(wider).reduce((x, y) => x + y, 0)).toBe(1500);

    const tooSmall = resizeSideBySide(plan, 'b', 10);
    expect(tooSmall.widths.b).toBe(320);
    expect(sideBySideWidths(tooSmall).reduce((x, y) => x + y, 0)).toBe(1500);

    const tooBig = resizeSideBySide(plan, 'b', 5000);
    expect(tooBig.widths.b).toBe(1500 - 320 * 2);
    expect(tooBig.widths.a).toBe(320);
    expect(tooBig.widths.c).toBe(320);

    expect(resizeSideBySide(plan, 'missing', 400)).toBe(plan);
    expect(resizeSideBySide(plan, 'a', plan.widths.a)).toBe(plan);
  });
});

describe('saved window layouts with split pane and dock (H02)', () => {
  const state: Omit<SavedWindowLayout, 'name'> = {
    availableWidth: 1600, sidebarWidth: 300, sidebarCollapsed: false, inspectorOpen: true, inspectorWidth: 9999,
    inspectorDock: 'left', splitOpen: true, splitWidth: 9999,
    panes: [{ id: 'books', kind: 'project', title: 'Books' }, { id: 'tax', kind: 'project', title: 'Tax' }], activePaneId: 'tax',
  };

  it('captures the split pane, its width and the inspector side with clamped sizes', () => {
    const saved = captureSavedWindowLayout('  Writing   desk ', state);
    expect(saved.name).toBe('Writing desk');
    expect(saved.inspectorDock).toBe('left');
    expect(saved.splitOpen).toBe(true);
    expect(saved.splitWidth).toBe(1200);
    expect(saved.inspectorWidth).toBe(560);
    expect(saved.panes.map((p) => p.id)).toEqual(['books', 'tax']);
    expect(saved.activePaneId).toBe('tax');
    expect(() => cleanWindowLayoutName('focus')).toThrow('Focus is a built-in layout. Pick another name.');
    expect(() => cleanWindowLayoutName('   ')).toThrow('Give the layout a name.');
  });

  it('saves by name, replaces the same name and keeps the newest layouts', () => {
    const one = withSavedWindowLayout([], 'Writing desk', state);
    expect(findSavedWindowLayout(one, 'writing desk')?.splitWidth).toBe(1200);
    const replaced = withSavedWindowLayout(one, 'WRITING DESK', { ...state, inspectorDock: 'right', splitOpen: false });
    expect(replaced).toHaveLength(1);
    expect(replaced[0].inspectorDock).toBe('right');
    expect(replaced[0].splitOpen).toBe(false);
    const full = Array.from({ length: MAX_SAVED_LAYOUTS + 1 }, (_, i) => `L${i}`)
      .reduce((all, name) => withSavedWindowLayout(all, name, state), [] as SavedWindowLayout[]);
    expect(full).toHaveLength(MAX_SAVED_LAYOUTS);
    expect(full[0].name).toBe('L1');
    expect(withoutSavedWindowLayout(one, 'WRITING DESK')).toEqual([]);
    expect(findSavedWindowLayout(one, 'missing')).toBeUndefined();
  });

  it('reads back saved layouts and repairs or drops malformed data', () => {
    const saved = withSavedWindowLayout([], 'Review desk', state)[0];
    expect(parseSavedWindowLayout(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(parseSavedWindowLayout(null)).toBeNull();
    expect(parseSavedWindowLayout({ name: '   ' })).toBeNull();
    expect(parseSavedWindowLayout({ name: 'focus' })).toBeNull();
    const messy = parseSavedWindowLayout({
      name: 'Old layout', availableWidth: 'wide', sidebarWidth: 9999, inspectorDock: 'top', splitWidth: -5,
      panes: [{ id: 'p1', kind: 'project', title: 'One', preferredWidth: 600 }, { id: 'p2', kind: 'nope' }, { id: 7 }, null, { id: 'p3', kind: 'artifact' }, { id: 'p4', kind: 'widget' }, { id: 'p5', kind: 'chat' }],
      activePaneId: 'p2',
    });
    expect(messy).not.toBeNull();
    expect(messy?.sidebarWidth).toBe(480);
    expect(messy?.inspectorDock).toBe('right');
    expect(messy?.splitWidth).toBe(320);
    expect(messy?.panes.map((p) => p.id)).toEqual(['p1', 'p3', 'p4']);
    expect(messy?.activePaneId).toBeNull();
  });
});
