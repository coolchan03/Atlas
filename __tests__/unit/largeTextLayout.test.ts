import { adjustTextStyle, textAppearanceFor } from '../../src/theme/globalText';
import { tabBarGrowth } from '../../src/navigation/tabBarSize';

const large = textAppearanceFor({ textSize: 'xlarge' } as any);

describe('larger text keeps its layout', () => {
  it('uses a scale above 1 for the large size (guards the tests below)', () => {
    expect(large.scale).toBeGreaterThan(1);
  });
  it('lets a text in a row shrink and wrap, unless the style already decides its width', () => {
    expect((adjustTextStyle({ fontSize: 14 }, large) as any).flexShrink).toBe(1);
    expect((adjustTextStyle({ fontSize: 14, flex: 1 }, large) as any).flexShrink).toBeUndefined();
    expect((adjustTextStyle({ fontSize: 14, width: 90 }, large) as any).flexShrink).toBeUndefined();
  });
  it('never leaves a line height smaller than the text', () => {
    const out = adjustTextStyle({ fontSize: 20, lineHeight: 14 }, large) as any;
    expect(out.lineHeight).toBeGreaterThanOrEqual(out.fontSize * 1.1);
  });
  it('grows the bottom bar with the text, never shrinks it, and stops growing at twice the size', () => {
    expect(tabBarGrowth(1)).toBe(0);
    expect(tabBarGrowth(0.8)).toBe(0);
    expect(tabBarGrowth(1.5)).toBeGreaterThan(0);
    expect(tabBarGrowth(5)).toBe(tabBarGrowth(2));
  });
});
