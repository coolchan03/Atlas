import { pressureTrend } from '../src/atlasTools/pressureTrend';
import { NETWORK_TOOLS } from '../src/atlasTools/offGridState';

const HOUR = 3_600_000;
const NOW = 10 * HOUR;

describe('bug hunt: pressure trend with few readings', () => {
  it('works out a change from two readings an hour apart', () => {
    const trend = pressureTrend([
      { at: NOW - HOUR, hpa: 1012 },
      { at: NOW, hpa: 1011 },
    ], NOW);
    expect(trend).not.toBeNull();
    expect(Number.isFinite(trend!.change3h)).toBe(true);
    expect(trend!.change3h).toBeCloseTo(-3, 1);
    expect(trend!.label).toBe('falling');
  });

  it('works out a change from three readings instead of reporting a steady, undefined change', () => {
    const trend = pressureTrend([
      { at: NOW - HOUR, hpa: 1012 },
      { at: NOW - HOUR / 2, hpa: 1011.5 },
      { at: NOW, hpa: 1011 },
    ], NOW);
    expect(Number.isFinite(trend!.change3h)).toBe(true);
    expect(trend!.change3h).toBeCloseTo(-3, 1);
    expect(trend!.label).toBe('falling');
  });
});

describe('bug hunt: off-grid network tools', () => {
  it('blocks the remaining GitHub transfer tools and live standards check while off-grid', () => {
    for (const id of ['github_download', 'github_pull', 'github_upload', 'github_publish', 'standards_check']) {
      expect(NETWORK_TOOLS).toContain(id);
    }
  });
});
