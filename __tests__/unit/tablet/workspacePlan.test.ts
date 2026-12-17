/**
 * Where the list, the open chat and the side panel go on tablets and foldables, for real device sizes and postures.
 * The box is the destination's area right of the navigation rail (the tab navigator draws an 88dp rail).
 */
import { planShell, crossesFold, type FoldFeature, type ShellPlan } from '../../../src/design/shell';
import { SIZES } from '../../../src/design/tokens';
import { planWorkspace, shownSlots, foldInBox, type WorkspaceInput, type WorkspacePlan } from '../../../src/tablet/workspacePlan';

const RAIL = 88;
function plan(width: number, height: number, opts: { folds?: FoldFeature[]; hasMain?: boolean; hasContext?: boolean; noList?: boolean; inspectorOpen?: boolean } = {}): WorkspacePlan {
  const shell: ShellPlan = planShell({ width, height, target: 'android', folds: opts.folds, inspectorOpen: opts.inspectorOpen });
  const navWidth = shell.nav === 'rail' ? RAIL : 0;
  const input: WorkspaceInput = {
    plan: shell, folds: opts.folds, hasMain: !!opts.hasMain, hasContext: !!opts.hasContext, noList: opts.noList,
    box: { x: navWidth, y: 0, width: width - navWidth, height },
  };
  return planWorkspace(input);
}

/** No two shown slots overlap, each is at least a usable width, and together they stay inside the box. */
function expectSane(p: WorkspacePlan, boxWidth: number, boxHeight: number) {
  const slots = shownSlots(p).map(([, s]) => s);
  for (const s of slots) {
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.y).toBeGreaterThanOrEqual(0);
    expect(s.x + s.width).toBeLessThanOrEqual(boxWidth);
    expect(s.y + s.height).toBeLessThanOrEqual(boxHeight);
  }
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i]; const b = slots[j];
      const overlap = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
      expect(overlap).toBe(false);
    }
  }
}

const book = (left: number, width = 0, height = 900, state: FoldFeature['state'] = 'halfOpened'): FoldFeature =>
  ({ state, orientation: 'vertical', isSeparating: true, bounds: { left, top: 0, width, height } });
const tabletop = (top: number, width = 900): FoldFeature =>
  ({ state: 'halfOpened', orientation: 'horizontal', isSeparating: true, bounds: { left: 0, top, width, height: 0 } });

describe('planWorkspace: phones and narrow windows', () => {
  it('a phone shows the list, and a chat opens full screen', () => {
    const p = plan(390, 844);
    expect(p).toMatchObject({ mode: 'single', opensInPane: false });
    expect(p.list.visible).toBe(true);
    expect(p.main.visible).toBe(false);
  });
  it('a chat kept open from a wider window fills the phone instead of being lost', () => {
    const p = plan(390, 844, { hasMain: true });
    expect(p.main).toMatchObject({ visible: true, width: 390 });
    expect(p.list.visible).toBe(false);
  });
  it('tablet portrait (800dp) is one pane: the list, or the open chat', () => {
    expect(plan(800, 1280).list.visible).toBe(true);
    expect(plan(800, 1280).opensInPane).toBe(false);
    expect(plan(800, 1280, { hasMain: true }).main.width).toBe(800 - RAIL);
  });
});

describe('planWorkspace: tablets', () => {
  it('tablet landscape (1280x800) shows the list and the chat side by side, the chat getting the most room', () => {
    const p = plan(1280, 800, { hasMain: true });
    expect(p).toMatchObject({ mode: 'split', shown: 2, opensInPane: true });
    expect(p.list.width).toBe(360);
    expect(p.main.width).toBe(1280 - RAIL - 360);
    expect(p.main.width).toBeGreaterThan(p.list.width);
    expectSane(p, 1280 - RAIL, 800);
  });
  it('with no chat open the second pane still shows (an empty hint), so the screen is never half blank', () => {
    const p = plan(1280, 800);
    expect(p.list.visible && p.main.visible).toBe(true);
  });
  it('a smaller landscape tablet (Android expanded, 900dp) keeps both panes at least the minimum width', () => {
    const p = plan(900, 600, { hasMain: true });
    expect(p.shown).toBe(2);
    for (const [, s] of shownSlots(p)) expect(s.width).toBeGreaterThanOrEqual(SIZES.minPane);
  });
  it('a large tablet shows the side panel when the person opens it', () => {
    expect(plan(1280, 800, { hasMain: true }).context.visible).toBe(false);
    const p = plan(1280, 800, { hasMain: true, inspectorOpen: true });
    expect(p.shown).toBe(3);
    expect(p.canShowThree).toBe(true);
    expectSane(p, 1280 - RAIL, 800);
  });
  it('a 13 inch tablet or monitor-sized window (1700dp) has room for list, chat and side panel at once', () => {
    const p = plan(1700, 1100, { hasMain: true });
    expect(p.shown).toBe(3);
    expect(p.main.width).toBeGreaterThan(p.context.width);
    expect(p.main.width).toBeGreaterThan(p.list.width);
    expectSane(p, 1700 - RAIL, 1100);
  });
});

describe('planWorkspace: side-by-side viewing (spec part 11)', () => {
  it('on a two-pane tablet, something opened beside the chat replaces the list, not the chat', () => {
    const p = plan(1000, 700, { hasMain: true, hasContext: true });
    expect(p.list.visible).toBe(false);
    expect(p.main.visible && p.context.visible).toBe(true);
    expect(p.context.width).toBeGreaterThanOrEqual(SIZES.minPane);
    expectSane(p, 1000 - RAIL, 700);
  });
  it('on a large tablet it opens as a third pane and the list stays', () => {
    const p = plan(1280, 800, { hasMain: true, hasContext: true });
    expect(p.shown).toBe(3);
  });
  it('a chat opened full screen (no list) gets the panel beside it', () => {
    const p = plan(1280, 800, { hasMain: true, hasContext: true, noList: true });
    expect(p.list.visible).toBe(false);
    expect(p.main.visible && p.context.visible).toBe(true);
  });
  it('a full-screen chat on a very wide window keeps the side panel next to it; a smaller tablet gives the chat all the room', () => {
    expect(plan(1700, 1100, { hasMain: true, noList: true }).context.visible).toBe(true);
    const tablet = plan(1280, 800, { hasMain: true, noList: true });
    expect(tablet.context.visible).toBe(false);
    expect(tablet.main.width).toBe(1280 - RAIL);
  });
  it('a full-screen chat in tabletop: the chat above the fold, its files below', () => {
    const p = plan(830, 690, { folds: [tabletop(345, 830)], hasMain: true, noList: true });
    expect(p.main.y + p.main.height).toBeLessThanOrEqual(345);
    expect(p.context.y).toBeGreaterThanOrEqual(345);
  });
  it('a phone has no room beside the chat, so the panel cannot sit next to it', () => {
    const p = plan(390, 844, { hasMain: true, hasContext: true });
    expect(p.main.visible && p.context.visible).toBe(false);
  });
});

describe('planWorkspace: foldables', () => {
  it('cover screen (Galaxy Z Fold, 360x780, no fold reported) is the phone layout', () => {
    expect(plan(360, 780)).toMatchObject({ mode: 'single', opensInPane: false });
  });
  it('unfolded flat with no separating fold lays out by width (Pixel Fold inner, 841x701)', () => {
    const flat: FoldFeature = { state: 'flat', orientation: 'vertical', isSeparating: false, bounds: { left: 420, top: 0, width: 0, height: 701 } };
    const p = plan(841, 701, { folds: [flat], hasMain: true });
    expect(p.mode).toBe('split');
    expect(p.hinge).toBeNull();
  });
  it('book posture splits exactly at the fold: list on the left half, chat on the right', () => {
    const fold = book(415, 0, 690);
    const p = plan(830, 690, { folds: [fold], hasMain: true });
    expect(p.mode).toBe('fold');
    expect(p.list.x + p.list.width).toBe(415 - RAIL);
    expect(p.main.x).toBe(415 - RAIL);
    expect(p.opensInPane).toBe(true);
  });
  it('a physical hinge (Surface Duo, 34dp) is left empty and no pane crosses it', () => {
    const fold = book(540, 34, 720);
    const p = plan(1114, 720, { folds: [fold], hasMain: true });
    expect(p.hinge).toEqual({ x: 540 - RAIL, y: 0, width: 34, height: 720 });
    for (const [, s] of shownSlots(p)) {
      expect(crossesFold({ x: s.x + RAIL, y: s.y, width: s.width, height: s.height }, fold)).toBe(false);
    }
  });
  it('with something opened beside, the chat takes the left half and the panel the right, never across the fold', () => {
    const fold = book(540, 34, 720);
    const p = plan(1114, 720, { folds: [fold], hasMain: true, hasContext: true });
    expect(p.list.visible).toBe(false);
    expect(p.main.x + p.main.width).toBeLessThanOrEqual(540 - RAIL);
    expect(p.context.x).toBeGreaterThanOrEqual(540 + 34 - RAIL);
  });
  it('a chat opened full screen in book posture sits on one side, never across the fold', () => {
    const fold = book(415, 0, 690);
    const p = plan(830, 690, { folds: [fold], hasMain: true, noList: true });
    for (const [, s] of shownSlots(p)) expect(crossesFold({ x: s.x + RAIL, y: s.y, width: s.width, height: s.height }, fold)).toBe(false);
  });
  it('tabletop: the chat above the fold and the list (controls) below', () => {
    const fold = tabletop(345, 830);
    const p = plan(830, 690, { folds: [fold], hasMain: true });
    expect(p.mode).toBe('tabletop');
    expect(p.main.y).toBe(0);
    expect(p.main.height).toBe(345);
    expect(p.list.y).toBe(345);
    expectSane(p, 830, 690);
  });
  it('tabletop with something opened beside: the content on top, the chat and its composer below', () => {
    const p = plan(830, 690, { folds: [tabletop(345, 830)], hasMain: true, hasContext: true });
    expect(p.context.y).toBe(0);
    expect(p.main.y).toBe(345);
  });
  it('a fold outside the box (it lies under the rail) is ignored', () => {
    expect(foldInBox(book(40), { x: 88, y: 0, width: 700, height: 600 })).toBeNull();
  });
});

describe('planWorkspace: state is kept through every transition', () => {
  it('fold, unfold, rotate and resize only move the slots: the open chat is shown in every layout', () => {
    const sizes: Array<[number, number, FoldFeature[]?]> = [
      [1280, 800], [800, 1280], [360, 780], [830, 690, [book(415, 0, 690)]], [830, 690, [tabletop(345, 830)]], [1700, 1100], [390, 844],
    ];
    for (const [w, h, folds] of sizes) expect(plan(w, h, { hasMain: true, folds }).main.visible).toBe(true);
  });
});
