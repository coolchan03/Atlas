import { briefingItems, readBuildNote, recordBuild, useMiniAppResults, RECENT_MS } from '../../../src/miniapp/miniAppResults';

describe('overnight mini-apps in the briefing', () => {
  beforeEach(() => useMiniAppResults.setState({ results: [] }));

  it('reads the saved page and whether it passed', () => {
    const note = 'The page passed the checks. Saved.\nThe file is saved and a preview was requested. Path: /ws/Sites/tip/index.html';
    expect(readBuildNote('Tip', note, 5)).toEqual({ name: 'Tip', path: '/ws/Sites/tip/index.html', passed: true, at: 5 });
    expect(readBuildNote('Tip', 'The page still has problems after one fix. Path: /a.html', 5)?.passed).toBe(false);
    expect(readBuildNote('Tip', 'The user declined.', 5)).toBeNull();
  });

  it('adds last night pages to the briefing and leaves older ones out', () => {
    const now = 10 * RECENT_MS;
    recordBuild('Old', 'x Path: /old.html', now - RECENT_MS - 1);
    expect(briefingItems(4, now)).toEqual([]);
    recordBuild('Timer', 'The page passed the checks. Path: /t.html', now - 1000);
    const [item] = briefingItems(4, now);
    expect(item.topic).toBe('Mini-apps built overnight');
    expect(item.sources[0].n).toBe(4);
    expect(item.sources[0].text).toContain('Timer: built and passed its checks');
    expect(item.sources[0].text).not.toContain('Old');
  });
});
