/**
 * Quiet hours also pause notifications: a notification due inside the window is handed to the phone for the moment the
 * window ends. The task store, alarm builder and quiet-hours store are real; only the phone's alarm service is faked.
 */
import { NativeModules, Platform } from 'react-native';
import { installNativeBoundary } from '../../harness/nativeBoundary';

const at = (h: number, m: number, day = 10) => new Date(2026, 11, day, h, m).getTime();

function load() {
  installNativeBoundary({ fs: true });
  (Platform as any).OS = 'android';
  const setAlarms = jest.fn(async (_json: string) => undefined);
  (NativeModules as any).AtlasTaskAlarms = { setAlarms, notificationsEnabled: async () => true };
  return {
    setAlarms,
    useSchedule: require('../../../src/schedule/store').useSchedule,
    quiet: require('../../../src/schedule/quietHours'),
    alarms: require('../../../src/schedule/alarms'),
  };
}

it('holds a notification due inside quiet hours until the window ends', async () => {
  const { setAlarms, useSchedule, quiet, alarms } = load();
  quiet.useQuietHours.setState({ quiet: { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 } });
  useSchedule.getState().add({ name: 'Late check', kind: 'prompt', prompt: 'check', repeat: 'daily', hour: 23, minute: 30 });

  expect(await alarms.syncAlarms(at(20, 0))).toBe(true);

  const sent = JSON.parse(setAlarms.mock.calls[0][0]) as Array<{ at: number; title: string }>;
  const late = sent.filter((a) => a.title === 'Late check');
  expect(late.length).toBeGreaterThan(0);
  expect(late[0].at).toBe(at(7, 0, 11));
  const window = { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 };
  const minuteOf = (t: number) => new Date(t).getHours() * 60 + new Date(t).getMinutes();
  expect(sent.some((a) => quiet.inQuietHours(window, minuteOf(a.at)))).toBe(false);
});

it('leaves a notification outside quiet hours on its own time', async () => {
  const { setAlarms, useSchedule, quiet, alarms } = load();
  quiet.useQuietHours.setState({ quiet: { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60 } });
  useSchedule.getState().add({ name: 'Morning news', kind: 'prompt', prompt: 'news', repeat: 'daily', hour: 9, minute: 0 });

  await alarms.syncAlarms(at(8, 0));

  const sent = JSON.parse(setAlarms.mock.calls[0][0]) as Array<{ at: number }>;
  expect(sent[0].at).toBe(at(9, 0));
});
