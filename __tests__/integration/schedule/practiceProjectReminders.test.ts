/**
 * Practice deadlines saved in a Business project get phone reminders, like My Practice ones, and moving records into a
 * project keeps them. A PIN-protected project's clients never reach the phone. The stores and alarm builder are real;
 * only the phone's alarm service is faked.
 */
import { NativeModules, Platform } from 'react-native';
import { installNativeBoundary } from '../../harness/nativeBoundary';

const at = (day: number, h = 8) => new Date(2026, 11, day, h, 0).getTime();

function load() {
  installNativeBoundary({ fs: true });
  (Platform as any).OS = 'android';
  const setAlarms = jest.fn(async (_json: string) => undefined);
  (NativeModules as any).AtlasTaskAlarms = { setAlarms, notificationsEnabled: async () => true };
  const { usePractice } = require('../../../src/practice/practiceStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { newClient, addDeadline } = require('../../../src/practice/clients');
  const { runPracticeTool } = require('../../../src/practice/practiceTool');
  usePractice.setState({ clients: [] });
  useProjectStore.setState({ projects: [
    { id: 'biz', name: 'Northstar', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' },
    { id: 'locked', name: 'Private books', description: '', systemPrompt: '', kind: 'business', pinVerifier: 'v', protectedBlob: 'sealed', createdAt: '', updatedAt: '' },
  ] });
  const titles = () => (JSON.parse(setAlarms.mock.calls[setAlarms.mock.calls.length - 1][0]) as Array<{ title: string }>).map((a) => a.title);
  return { alarms: require('../../../src/schedule/alarms'), usePractice, useProjectStore, newClient, addDeadline, runPracticeTool, titles };
}

it('reminds about a Business project client\'s deadline, and still does after records move into the project', async () => {
  const { alarms, usePractice, useProjectStore, newClient, addDeadline, titles } = load();
  usePractice.getState().add(addDeadline(newClient('Lakeside'), 'Sales tax', at(20, 0)));
  usePractice.getState().add(addDeadline(newClient('Harbor'), 'Payroll', at(21, 0)), 'biz');
  await alarms.syncAlarms(at(10));
  expect(titles()).toEqual(expect.arrayContaining(['Lakeside: Sales tax', 'Harbor: Payroll']));

  usePractice.getState().moveDeviceRecordsTo('biz');
  expect(usePractice.getState().clients).toEqual([]);
  await alarms.syncAlarms(at(10));
  expect(titles()).toEqual(expect.arrayContaining(['Lakeside: Sales tax', 'Harbor: Payroll']));
  expect(useProjectStore.getState().getProject('biz').practiceWorkspace.clients).toHaveLength(2);
});

it('never puts a PIN-protected project\'s clients in a phone reminder', async () => {
  const { alarms, useProjectStore, newClient, addDeadline, titles } = load();
  useProjectStore.setState({ projects: useProjectStore.getState().projects.map((p: any) => (p.id === 'locked'
    ? { ...p, practiceWorkspace: { clients: [addDeadline(newClient('Secret client'), 'Audit', at(20, 0))], business: '', letterTemplate: '', setupDone: [], idealClient: '' } }
    : p)) });
  await alarms.syncAlarms(at(10));
  expect(titles().some((t) => t.includes('Secret client'))).toBe(false);
});

it('resyncs when a project\'s deadlines change while the app runs', async () => {
  const { alarms, usePractice, newClient, addDeadline } = load();
  const native = (NativeModules as any).AtlasTaskAlarms.setAlarms as jest.Mock;
  const stop = alarms.startAlarmSync();
  await Promise.resolve();
  const before = native.mock.calls.length;
  usePractice.getState().add(addDeadline(newClient('Harbor'), 'Payroll', Date.now() + 5 * 86400000), 'biz');
  await Promise.resolve();
  expect(native.mock.calls.length).toBeGreaterThan(before);
  stop();
});

it('says a locked project must be unlocked instead of showing an empty client list', async () => {
  const { runPracticeTool } = load();
  await expect(runPracticeTool({ action: 'list' }, 'locked')).rejects.toThrow(/Unlock this project with its PIN/);
  expect(await runPracticeTool({ action: 'list' }, 'biz')).toBe('No clients saved yet.');
});

it('moves My Practice records only into a Business project', () => {
  const { usePractice, useProjectStore } = load();
  useProjectStore.setState({ projects: [...useProjectStore.getState().projects, { id: 'school', name: 'Biology', description: '', systemPrompt: '', kind: 'school', createdAt: '', updatedAt: '' }] });
  expect(() => usePractice.getState().moveDeviceRecordsTo('school')).toThrow(/Business project/);
});
