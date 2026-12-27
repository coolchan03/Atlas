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

  it('folds repeated lines in older tool output before sending, and leaves the newest turn exact', () => {
    const repeated = Array.from({ length: 80 }, () => 'tool output line').join('\n');
    const out = capOlderMessages([{ role: 'tool', content: repeated }, { role: 'user', content: 'now' }]);
    expect(out[0].content).toContain('(repeated 80 times)');
    expect(out[1].content).toBe('now');
  });
});

describe('capNewestMessage', () => {
  const { capNewestMessage } = require('../../../src/services/contextWindow');

  it('cuts a huge newest message to a ceiling and keeps both ends', () => {
    const huge = `BEGIN${'z'.repeat(900000)}FINISH`;
    const out = capNewestMessage([{ role: 'system', content: 'rules' }, { role: 'user', content: huge }], 8192);
    expect(out[1].content.length).toBeLessThan(8192 * 8 + 100);
    expect(out[1].content.startsWith('BEGIN')).toBe(true);
    expect(out[1].content.endsWith('FINISH')).toBe(true);
    expect(out[0].content).toBe('rules');
  });

  it('returns the same messages when the newest one is normal', () => {
    const msgs = [{ role: 'user', content: 'hello' }];
    expect(capNewestMessage(msgs, 8192)).toBe(msgs);
  });
});
