import { howToText, HOW_TO_TOPICS } from '../../../src/howto/howToGuide';
import { EXTRA_TRIGGERS, runExtraTool } from '../../../src/services/tools/extraTools';

describe('how-to steps', () => {
  it('gives one topic, or all when none matches', () => {
    expect(howToText('build-apk')).toContain('Atlantis APK');
    expect(howToText('build-apk')).not.toContain('Push and pull');
    expect(howToText('apk')).toContain('Build the Android APK');
    expect(howToText()).toContain(HOW_TO_TOPICS[HOW_TO_TOPICS.length - 1].title);
  });

  it('is offered for how-to questions and answers through the tool', async () => {
    expect(EXTRA_TRIGGERS.how_to.test('how do I push my changes')).toBe(true);
    expect(EXTRA_TRIGGERS.how_to.test('build the apk for me')).toBe(true);
    expect(EXTRA_TRIGGERS.how_to.test('what is the weather')).toBe(false);
    expect(await runExtraTool('how_to', { topic: 'publish-site' })).toContain('GitHub Pages');
  });
});
