import { capOlderMessages, OLDER_MESSAGE_CHARS } from '../../../src/services/contextWindow';

describe('capOlderMessages', () => {
  it('shortens an earlier long message but keeps its start and end', () => {
    const long = `START${'x'.repeat(OLDER_MESSAGE_CHARS * 3)}END`;
    const out = capOlderMessages([
      { role: 'user', content: long },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'now' },
    ]);
    expect(out[0].content.length).toBeLessThan(long.length);
    expect(out[0].content.startsWith('START')).toBe(true);
    expect(out[0].content).toContain('characters of this earlier message omitted');
    expect(out[0].content.endsWith(long.slice(-OLDER_MESSAGE_CHARS / 2))).toBe(true);
  });

  it('leaves the newest message and short messages alone', () => {
    const long = 'y'.repeat(OLDER_MESSAGE_CHARS + 500);
    const out = capOlderMessages([{ role: 'user', content: 'hi' }, { role: 'user', content: long }]);
    expect(out[0].content).toBe('hi');
    expect(out[1].content).toBe(long);
  });
});
