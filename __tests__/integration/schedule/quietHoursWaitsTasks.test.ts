/**
 * Quiet hours: a scheduled task that comes due inside the quiet window does not run. The window is a daily range that may
 * cross midnight. Outside it, the same due task is attempted. The task store and runner are real; the model is not reached.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function load() {
  installNativeBoundary({ fs: true });
  return {
    useSchedule: require('../../../src/schedule/store').useSchedule,
    runDueTasks: require('../../../src/schedule/runner').runDueTasks,
    quiet: require('../../../src/schedule/quietHours'),
  };
}

const at = (h: number, m: number) => new Date(2026, 11, 10, h, m).getTime();

describe('inQuietHours', () => {
  it('handles a window that crosses midnight, and a window that does not', () => {
    const overnight = { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 };
    const day = { enabled: true, startMinute: 13 * 60, endMinute: 14 * 60 };
    const { quiet } = load();
    expect(quiet.inQuietHours(overnight, 23 * 60 + 30)).toBe(true);
    expect(quiet.inQuietHours(overnight, 3 * 60)).toBe(true);
    expect(quiet.inQuietHours(overnight, 12 * 60)).toBe(false);
    expect(quiet.inQuietHours(day, 13 * 60 + 30)).toBe(true);
    expect(quiet.inQuietHours({ ...day, enabled: false }, 13 * 60 + 30)).toBe(false);
  });
});

it('a task due inside quiet hours waits and is not attempted', async () => {
  const { useSchedule, runDueTasks, quiet } = load();
  quiet.useQuietHours.setState({ quiet: { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 } });
  const id = useSchedule.getState().add({ name: 'Morning news', kind: 'prompt', prompt: 'news', repeat: 'daily', hour: 23, minute: 30 });

  await runDueTasks(at(23, 45));

  expect(useSchedule.getState().tasks.find((t: { id: string }) => t.id === id)?.lastTriedAt).toBeUndefined();
});

it('the same task is attempted outside quiet hours, so the wait above is the window and not the schedule', async () => {
  const { useSchedule, runDueTasks, quiet } = load();
  quiet.useQuietHours.setState({ quiet: { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 } });
  // Created the day before, so today's 09:00 occurrence is after the task was made and is due.
  const created = jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 9, 12).getTime());
  const id = useSchedule.getState().add({ name: 'Morning news', kind: 'prompt', prompt: 'news', repeat: 'daily', hour: 9, minute: 0 });
  created.mockRestore();

  await runDueTasks(at(9, 5));

  expect(useSchedule.getState().tasks.find((t: { id: string }) => t.id === id)?.lastTriedAt).toBeDefined();
});
