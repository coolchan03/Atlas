import { agoText, watcherRows, whenText } from '../../../src/watchers/watchers';
import type { ScheduledTask } from '../../../src/schedule/store';

const task = (p: Partial<ScheduledTask>): ScheduledTask => ({ id: 'x', name: 'n', kind: 'prompt', prompt: '', repeat: 'daily', hour: 8, minute: 5, enabled: true, createdAt: 0, ...p });

describe('watchers list', () => {
  it('keeps only watch kinds and describes each', () => {
    const rows = watcherRows([
      task({ id: 'a', name: 'Prices', kind: 'watch', url: 'https://example.com/prices', lastRunAt: 0 }),
      task({ id: 'b', name: 'Brief', kind: 'briefing' }),
      task({ id: 'c', name: 'Channel', kind: 'youtube', url: 'https://youtube.com/@x', enabled: false }),
    ], 3 * 3600_000);
    expect(rows.map((r) => r.id)).toEqual(['a', 'c']);
    expect(rows[0]).toMatchObject({ kind: 'Web page', target: 'https://example.com/prices', when: 'Every day at 08:05', lastChecked: 'Checked 3 hours ago' });
    expect(rows[1].lastChecked).toBe('Not checked yet');
  });

  it('words the schedule and the time since the last check', () => {
    expect(whenText({ repeat: 'weekly', weekday: 1, hour: 9, minute: 0 })).toBe('Mondays at 09:00');
    expect(agoText(30_000)).toBe('Checked just now');
    expect(agoText(3 * 86_400_000)).toBe('Checked 3 days ago');
  });
});
