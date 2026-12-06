import { keepRecent, RETAIN_MS } from '../../../src/utils/appLog';

describe('the app log keeps the last half hour', () => {
  const now = Date.parse('2026-12-06T12:00:00.000Z');
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

  it('drops lines older than the retention window and keeps the rest with their continuation lines', () => {
    const text = [
      `${at(45)} [log] too old`,
      `${at(20)} [warn] kept, with a second line`,
      'continuation of that message',
      `===== session start ${at(10)} =====`,
      `${at(2)} [error] recent crash`,
    ].join('\n');
    const kept = keepRecent(text, now);
    expect(kept).not.toContain('too old');
    expect(kept).toContain('kept, with a second line\ncontinuation of that message');
    expect(kept).toContain('recent crash');
    expect(RETAIN_MS).toBe(30 * 60_000);
  });
});
