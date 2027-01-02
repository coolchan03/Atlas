import { boundedValue, clampValue, formatContextValue } from '../../../../src/screens/ModelSettingsScreen/modelValues';

describe('Model Settings value helpers', () => {
  it('clamps values into the allowed range', () => {
    expect(clampValue(5, 0.1, 1)).toBe(1);
    expect(clampValue(0, 0.1, 1)).toBe(0.1);
    expect(clampValue(0.5, 0.1, 1)).toBe(0.5);
  });

  it('falls back for missing or invalid values and clamps stored values', () => {
    const bounds = { min: 64, max: 8192 };
    expect(boundedValue(undefined, 512, bounds)).toBe(512);
    expect(boundedValue(null, 512, bounds)).toBe(512);
    expect(boundedValue(Number.NaN, 512, bounds)).toBe(512);
    expect(boundedValue(Number.POSITIVE_INFINITY, 512, bounds)).toBe(512);
    expect(boundedValue(16, 512, bounds)).toBe(64);
    expect(boundedValue(16384, 512, bounds)).toBe(8192);
    expect(boundedValue(1024, 512, bounds)).toBe(1024);
  });

  it('formats context sizes without rounding 1.5K up to 2K', () => {
    expect(formatContextValue(512)).toBe('512');
    expect(formatContextValue(1024)).toBe('1K');
    expect(formatContextValue(1536)).toBe('1.5K');
    expect(formatContextValue(2048)).toBe('2K');
    expect(formatContextValue(4096)).toBe('4K');
    expect(formatContextValue(32768)).toBe('32K');
  });
});
