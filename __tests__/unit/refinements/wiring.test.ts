import { findingsFromReview, hintsFromStoryBible } from '../../../src/book/authorControls';
import { reusableSkillToHelper } from '../../../src/workflows/reusable';
import { useLocalProfiles } from '../../../src/services/performance/localProfileStore';
import { useMessageBookmarks } from '../../../src/chatTools/bookmarkStore';
import { characterPrefsFromAppearance } from '../../../src/characters/useCharacterPrefs';

describe('wiring helpers', () => {
  it('reads characters, timeline entries, open threads and review findings from plain text', () => {
    const bible = hintsFromStoryBible([
      '# Characters', '- **Mara**: captain', '- Ivo', '',
      '## Timeline', '- Day 1: Mara arrives in Paris', '- Day 2: the key is lost', '',
      '## Open threads', '- Who took the key?', '- Closed: the letter',
    ].join('\n'));
    expect(bible.characters).toEqual(['Mara', 'Ivo']);
    expect(bible.timeline).toEqual(['Mara arrives in Paris', 'the key is lost']);
    expect(bible.threads).toEqual(['Who took the key?', 'Open: Closed: the letter']);

    const findings = findingsFromReview([
      'Critic report (separate from continuity):',
      '- [blocking] Plot hole in chapter two',
      '1. Mara forgot the key',
      '* Overused word',
      'plain text without a bullet',
    ].join('\n'));
    expect(findings).toEqual([
      { severity: 'blocking', problem: 'Plot hole in chapter two' },
      { severity: 'minor', problem: 'Mara forgot the key' },
      { severity: 'minor', problem: 'Overused word' },
    ]);
  });

  it('turns an edited reusable skill into a saved helper draft with field steps', () => {
    const helper = reusableSkillToHelper({
      id: 'skill-repair', title: ' Fix boiler ', summary: ' Steps from a finished run. ',
      instructions: 'First read the notes. Then list the parts. Check the pressure.',
      inputs: ['input', 'site', 'model'], permissions: ['read_input', 'model_call'],
    }, 'custom-run-1');
    expect(helper.id).toBe('custom-run-1');
    expect(helper.title).toBe('Fix boiler');
    expect(helper.steps).toContain('field: site');
    expect(helper.steps).toContain('field: model');
    expect(helper.steps).toContain('ai: First read the notes.');
    expect(helper.steps).not.toContain('http');
  });

  it('saves, overrides and forgets a measured local profile in the store', async () => {
    await Promise.resolve();
    useLocalProfiles.setState({ profiles: [], trials: {} });
    const trials = [
      { configId: 'cpu4', tokensPerSec: 10, samples: [10, 11, 9] },
      { configId: 'gpu', tokensPerSec: 20, samples: [20, 19, 21] },
      { configId: 'cpu6', tokensPerSec: 14, samples: [14, 15, 13] },
    ];
    const saved = useLocalProfiles.getState().recordTuning({ deviceId: 'pixel', modelId: 'gemma', engineVersion: 'v1', trials, now: 5 });
    expect(saved).toMatchObject({ key: 'pixel|gemma|v1', configId: 'gpu', median: 20, worst: 19 });
    const overridden = useLocalProfiles.getState().setOverride(saved!.key, 'cpu4');
    expect(overridden).toMatchObject({ configId: 'cpu4', overridden: true });
    expect(useLocalProfiles.getState().profiles).toHaveLength(1);
    useLocalProfiles.getState().forget(saved!.key);
    expect(useLocalProfiles.getState().profiles).toEqual([]);
    expect(useLocalProfiles.getState().trials[saved!.key]).toBeUndefined();
  });

  it('adds and removes message bookmarks in the store', async () => {
    await Promise.resolve();
    useMessageBookmarks.setState({ bookmarks: [] });
    const bookmark = { conversationId: 'c1', messageId: 'm1', label: 'Hello', at: 1 };
    expect(useMessageBookmarks.getState().toggle(bookmark)).toBe(true);
    expect(useMessageBookmarks.getState().isBookmarked('c1', 'm1')).toBe(true);
    expect(useMessageBookmarks.getState().toggle({ ...bookmark, at: 2 })).toBe(false);
    expect(useMessageBookmarks.getState().bookmarks).toEqual([]);
  });

  it('maps hidden and full mascot modes into character preferences', () => {
    expect(characterPrefsFromAppearance(undefined)).toMatchObject({ mascotMode: 'full', mascotVisible: true, mode: 'standard' });
    expect(characterPrefsFromAppearance({ mascotMode: 'hidden' })).toMatchObject({ mascotMode: 'hidden', mascotVisible: false, mode: 'minimal' });
    expect(characterPrefsFromAppearance({ mascotMode: 'full', mascotVisible: false })).toMatchObject({ mascotMode: 'full', mascotVisible: true });
    expect(characterPrefsFromAppearance({ mascotVisible: false })).toMatchObject({ mascotMode: 'minimal', mascotVisible: false });
  });
});
