import {
  DENSE_GAP, DENSE_ROW_MIN_HEIGHT, DIVIDER_KEY_STEP, SPACE, TABULAR_NUMS, bentoCellBasis, desktopBentoColumns, stepPaneWidth,
} from '../../../src/design/platformMetrics';

describe('platform visual metrics', () => {
  it('keeps standard spacing on the 8-point rhythm', () => {
    for (const value of Object.values(SPACE)) expect(value % 8).toBe(0);
    expect(DENSE_GAP).toBe(4);
    expect(DIVIDER_KEY_STEP % 8).toBe(0);
    expect(DENSE_ROW_MIN_HEIGHT).toBe(32);
  });

  it('uses tabular numerals for aligned numbers', () => {
    expect(TABULAR_NUMS.fontVariant).toEqual(['tabular-nums']);
  });

  it('reflows the desktop dashboard into 1, 2 and 3 columns by window width', () => {
    expect(desktopBentoColumns(390)).toBe(1);
    expect(desktopBentoColumns(1024)).toBe(1);
    expect(desktopBentoColumns(1200)).toBe(2);
    expect(desktopBentoColumns(1599)).toBe(2);
    expect(desktopBentoColumns(1600)).toBe(3);
    expect(bentoCellBasis(1).flexBasis).toBe('100%');
    expect(bentoCellBasis(2).flexBasis).toBe('46%');
    expect(bentoCellBasis(3).flexBasis).toBe('30%');
  });

  it('steps a pane width in the right direction for left and right panes', () => {
    expect(stepPaneWidth(300, 1, false)).toBe(316);
    expect(stepPaneWidth(300, -1, false)).toBe(284);
    expect(stepPaneWidth(300, 1, true)).toBe(284);
    expect(stepPaneWidth(300, -1, true)).toBe(316);
  });
});
