import { planPanes } from '../../../src/layout/panePlanner';

describe('two or three panes planner', () => {
  it('puts wide windows side by side and tall windows stacked', () => {
    expect(planPanes(1200, 800, { count: 2 })).toEqual({ axis: 'row', count: 2, sizes: [600, 600] });
    expect(planPanes(800, 1200, { count: 2 })).toEqual({ axis: 'column', count: 2, sizes: [600, 600] });
  });
  it('gives the remainder to the last pane so sizes sum to the window', () => {
    const plan = planPanes(1001, 800, { count: 3 });
    expect(plan.sizes).toEqual([333, 333, 335]);
    expect(plan.sizes.reduce((a, b) => a + b, 0)).toBe(1001);
  });
  it('drops panes when the window is too small', () => {
    expect(planPanes(700, 500, { count: 3 }).count).toBe(2);
    expect(planPanes(300, 500, { count: 3 }).count).toBe(1);
  });
  it('sizes the trailing pane by ratio and keeps both panes at the minimum', () => {
    expect(planPanes(1200, 800, { count: 2, trailingRatio: 0.34 }).sizes).toEqual([792, 408]);
    expect(planPanes(1200, 800, { count: 2, trailingRatio: 0.9 }).sizes).toEqual([320, 880]);
    expect(planPanes(1200, 800, { count: 2, trailingRatio: 0.01 }).sizes).toEqual([880, 320]);
  });
});
