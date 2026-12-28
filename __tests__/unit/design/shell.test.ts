import { planShell, crossesFold, separatingFold, destinationsFor, type FoldFeature } from '../../../src/design/shell';
import { widthClassFor, contrastRatio, motionFor, SIZES } from '../../../src/design/tokens';
import { parseFolds } from '../../../src/design/windowInfo';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('widthClassFor', () => {
  it('follows the window width', () => {
    expect(widthClassFor(360)).toBe('compact');
    expect(widthClassFor(600)).toBe('medium');
    expect(widthClassFor(840)).toBe('expanded');
    expect(widthClassFor(1280)).toBe('large');
    expect(widthClassFor(1920)).toBe('extraLarge');
  });
});

describe('planShell: phones', () => {
  it('portrait phone: top bar, bottom navigation, one full-width pane', () => {
    const p = planShell({ width: 390, height: 844, target: 'android' });
    expect(p).toMatchObject({ kind: 'phone', nav: 'bottom', topBar: true, menuBar: false, navWidth: 0 });
    expect(p.panes).toEqual([{ x: 0, y: 0, width: 390, height: 844 }]);
    expect(p.destinations).toEqual(['chats', 'projects', 'agents', 'tools', 'more']);
    expect(p.targetSize).toBe(48);
  });
  it('easy mode simplifies phone navigation', () => {
    expect(planShell({ width: 390, height: 844, target: 'android', easyMode: true }).destinations).toEqual(['home', 'chats', 'more']);
  });
  it('landscape phone gets a rail and one pane', () => {
    const p = planShell({ width: 780, height: 360, target: 'android' });
    expect(p.nav).toBe('rail');
    expect(p.panes).toHaveLength(1);
  });
});

describe('planShell: tablets', () => {
  it('tablet portrait (800dp) keeps one pane beside the rail', () => {
    const p = planShell({ width: 800, height: 1280, target: 'android' });
    expect(p).toMatchObject({ kind: 'tablet', nav: 'rail' });
    expect(p.panes).toHaveLength(1);
  });
  it('tablet landscape shows two panes that fill the width without overlap', () => {
    const p = planShell({ width: 1280, height: 800, target: 'android' });
    expect(p.panes).toHaveLength(2);
    expect(p.panes[0].x).toBe(SIZES.rail);
    expect(sum(p.panes.map((r) => r.width))).toBe(1280 - SIZES.rail);
    p.panes.forEach((r) => expect(r.width).toBeGreaterThanOrEqual(SIZES.minPane));
  });
  it('very large screens get a third contextual pane', () => {
    const p = planShell({ width: 1700, height: 1100, target: 'android' });
    expect(p.panes).toHaveLength(3);
    expect(p.inspector).toBe(true);
  });
});

describe('planShell: foldables', () => {
  const book: FoldFeature = { state: 'halfOpened', orientation: 'vertical', isSeparating: true, bounds: { left: 420, top: 0, width: 0, height: 900 } };
  const hinge: FoldFeature = { state: 'flat', orientation: 'vertical', isSeparating: true, bounds: { left: 540, top: 0, width: 34, height: 720 } };
  const tabletop: FoldFeature = { state: 'halfOpened', orientation: 'horizontal', isSeparating: true, bounds: { left: 0, top: 430, width: 840, height: 0 } };
  const flatFold: FoldFeature = { state: 'flat', orientation: 'vertical', isSeparating: false, bounds: { left: 420, top: 0, width: 0, height: 900 } };

  it('cover screen (narrow, no fold) is the phone layout', () => {
    expect(planShell({ width: 360, height: 800, target: 'android' }).kind).toBe('phone');
  });
  it('unfolded flat with a non-separating fold lays out by width only', () => {
    const p = planShell({ width: 840, height: 900, target: 'android', folds: [flatFold] });
    expect(p.kind).toBe('tablet');
    expect(p.hingeGap).toBe(0);
  });
  it('book posture splits the panes at the fold', () => {
    const p = planShell({ width: 840, height: 900, target: 'android', folds: [book] });
    expect(p.kind).toBe('foldable');
    expect(p.panes).toHaveLength(2);
    expect(p.panes[0].x + p.panes[0].width).toBe(420);
    expect(p.panes[1].x).toBe(420);
    p.panes.forEach((r) => expect(crossesFold(r, book)).toBe(false));
  });
  it('a physical hinge leaves a gap and nothing crosses it', () => {
    const p = planShell({ width: 1114, height: 720, target: 'android', folds: [hinge] });
    expect(p.hingeGap).toBe(34);
    p.panes.forEach((r) => expect(crossesFold(r, hinge)).toBe(false));
  });
  it('tabletop puts content above the fold and controls below', () => {
    const p = planShell({ width: 840, height: 900, target: 'android', folds: [tabletop] });
    expect(p.tabletop).toBe(true);
    expect(p.panes[0]).toMatchObject({ y: 0, height: 430 });
    expect(p.panes[1].y).toBe(430);
  });
  it('separatingFold ignores flat non-separating folds', () => {
    expect(separatingFold([flatFold])).toBeUndefined();
    expect(separatingFold([flatFold, book])).toBe(book);
  });
});

describe('planShell: Windows desktop', () => {
  it('has a menu bar and a sidebar, never phone navigation, even when narrow', () => {
    const wide = planShell({ width: 1440, height: 900, target: 'windows' });
    expect(wide).toMatchObject({ kind: 'desktop', nav: 'sidebar', menuBar: true, topBar: false, navCollapsed: false });
    expect(wide.destinations).toEqual(['home', 'chats', 'projects', 'agents', 'artifacts', 'tools', 'tasks', 'settings']);
    const narrow = planShell({ width: 500, height: 700, target: 'windows' });
    expect(narrow.nav).toBe('sidebar');
    expect(narrow.navCollapsed).toBe(true);
    expect(narrow.navWidth).toBe(SIZES.rail);
  });
  it('the inspector opens as a right pane only when the workspace keeps its minimum width', () => {
    const p = planShell({ width: 1440, height: 900, target: 'windows', inspectorOpen: true });
    expect(p.inspector).toBe(true);
    expect(p.panes).toHaveLength(2);
    expect(p.panes[1].width).toBe(SIZES.inspector.default);
    const tight = planShell({ width: 600, height: 900, target: 'windows', inspectorOpen: true });
    expect(tight.inspector).toBe(false);
  });
  it('honours a collapsed sidebar and clamps a dragged width', () => {
    expect(planShell({ width: 1440, height: 900, target: 'windows', sidebarCollapsed: true }).navWidth).toBe(SIZES.rail);
    expect(planShell({ width: 1440, height: 900, target: 'windows', sidebarWidth: 9999 }).navWidth).toBe(SIZES.sidebar.max);
  });
  it('ignores fold reports on Windows', () => {
    const p = planShell({ width: 1440, height: 900, target: 'windows', folds: [{ state: 'halfOpened', orientation: 'vertical', isSeparating: true, bounds: { left: 700, top: 0, width: 0, height: 900 } }] });
    expect(p.hingeGap).toBe(0);
  });
  it('1440x900: 240 sidebar, flexible main and an optional 300px inspector', () => {
    const p = planShell({ width: 1440, height: 900, target: 'windows', inspectorOpen: true });
    expect(p.navWidth).toBe(240);
    expect(p.inspector).toBe(true);
    expect(p.panes[0]).toMatchObject({ x: 240, y: SIZES.menuBar, width: 1440 - 240 - 300, height: 900 - SIZES.menuBar });
    expect(p.panes[1]).toMatchObject({ x: 1440 - 300, y: SIZES.menuBar, width: 300, height: 900 - SIZES.menuBar });
    expect(p.overflowMenus).toBe(false);
  });
  it('1024x768: hides the inspector first and keeps the expanded sidebar', () => {
    const p = planShell({ width: 1024, height: 768, target: 'windows', inspectorOpen: true });
    expect(p.inspector).toBe(false);
    expect(p.panes).toHaveLength(1);
    expect(p.navCollapsed).toBe(false);
    expect(p.navWidth).toBe(240);
    expect(p.panes[0].width).toBe(1024 - 240);
    expect(p.overflowMenus).toBe(false);
  });
  it('800x600: collapses to the icon rail and offers overflow menus', () => {
    const p = planShell({ width: 800, height: 600, target: 'windows', inspectorOpen: true });
    expect(p.navCollapsed).toBe(true);
    expect(p.navWidth).toBe(SIZES.rail);
    expect(p.inspector).toBe(false);
    expect(p.overflowMenus).toBe(true);
    expect(p.panes[0]).toMatchObject({ x: SIZES.rail, width: 800 - SIZES.rail });
    expect(p.menuBar).toBe(true);
  });
});

describe('destinations, tokens, folds', () => {
  it('desktop easy mode keeps settings reachable', () => {
    expect(destinationsFor('sidebar', true)).toContain('settings');
    expect(destinationsFor('bottom', true)).toContain('more');
  });
  it('reduced motion turns every duration into 0', () => {
    expect(motionFor('normal', false)).toBeGreaterThan(0);
    expect(motionFor('slow', true)).toBe(0);
  });
  it('contrast ratio matches WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 1);
  });
  it('parseFolds drops malformed reports', () => {
    expect(parseFolds(null)).toEqual([]);
    expect(parseFolds({ folds: [{ nope: 1 }, { state: 'halfOpened', orientation: 'vertical', isSeparating: 1, bounds: { left: 'x', top: 0, width: 2, height: 3 } }] }))
      .toEqual([{ state: 'halfOpened', orientation: 'vertical', isSeparating: true, bounds: { left: 0, top: 0, width: 2, height: 3 } }]);
  });
});

describe('resolveShellNav', () => {
  const { resolveShellNav } = require('../../../src/utils/navBar');
  it('uses the shell destinations until the person arranges the bar', () => {
    expect(resolveShellNav(undefined, ['chats', 'projects', 'agents', 'tools', 'more']).visible).toEqual(['chats', 'workspace', 'agents', 'tools', 'more']);
    expect(resolveShellNav({ labels: false }, ['home', 'chats']).labels).toBe(false);
  });
  it('a bar the person arranged wins, and keeps new items off', () => {
    const r = resolveShellNav({ hidden: ['models'] }, ['chats', 'more']);
    expect(r.visible).toContain('settings');
    expect(r.visible).not.toContain('more');
  });
});
