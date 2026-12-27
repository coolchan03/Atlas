/**
 * Audit A04: screen tool observations and leases are per task/session; a second agent never reuses another
 * agent's look, and cancel/release stop the right lease without sending renderer approval flags.
 */
import {
  cancelScreenLease, describeLook, releaseScreenLease, resetScreenObservation, runScreenTool,
  runScreenToolOutput, screenLeaseStatus,
} from '../../../src/windowsHost/screenTools';
import { useDesktopSettings } from '../../../src/windowsHost/desktopSettings';

const calls: Array<[string, Record<string, any>]> = [];
const look = (id: string) => ({
  window: 'Notepad', screen: { w: 1920, h: 1080 }, windows: [], elements: [],
  observationId: id, leaseId: id === 'obs-a' ? 'task-a' : 'task-b',
});

beforeEach(() => {
  calls.length = 0;
  resetScreenObservation();
  useDesktopSettings.setState({ screenControl: true });
  (globalThis as any).atlasHost = {
    ext: async (name: string, req: Record<string, any>) => {
      calls.push([name, req]);
      if (name === 'screen:look') {
        const id = req.leaseId === 'task-b' ? 'obs-b' : req.leaseId === 'task-a' ? 'obs-a' : 'obs-legacy';
        return look(id);
      }
      if (name === 'screen:click') return { clicked: 'Button "Save"', x: 1, y: 2, button: 'left', times: 1 };
      if (name === 'screen:cancel') return { cancelled: true, leaseId: req.leaseId, observationRequired: true };
      if (name === 'screen:release') return { released: true, leaseId: req.leaseId, observationRequired: true };
      if (name === 'screen:lease:status') return { active: true, leaseId: 'task-a', expiresAt: 99 };
      throw new Error(`unexpected ${name}`);
    },
  };
});
afterEach(() => { delete (globalThis as any).atlasHost; });

it('keeps one observation per task and adds that task lease id to look and action requests', async () => {
  await runScreenToolOutput('screen_look', {}, { sessionId: 'task-a' });
  await runScreenToolOutput('screen_look', {}, { sessionId: 'task-b' });
  expect(calls[0]).toEqual(['screen:look', { leaseId: 'task-a' }]);
  expect(calls[1]).toEqual(['screen:look', { leaseId: 'task-b' }]);

  await runScreenToolOutput('screen_click', { element: 1 }, { sessionId: 'task-a' });
  expect(calls[2]).toEqual(['screen:click', { leaseId: 'task-a', observationId: 'obs-a', element: 1 }]);
  expect(calls[2][1]).not.toHaveProperty('approved');
  expect(calls[2][1]).not.toHaveProperty('enabled');

  // Task A's look is used up; task B's look is still current and separate.
  await runScreenToolOutput('screen_click', { element: 1 }, { sessionId: 'task-a' });
  expect(calls[3][1]).toEqual({ leaseId: 'task-a', element: 1 });
  expect(calls[3][1]).not.toHaveProperty('observationId');
  await runScreenToolOutput('screen_click', { element: 1 }, { sessionId: 'task-b' });
  expect(calls[4][1]).toEqual({ leaseId: 'task-b', observationId: 'obs-b', element: 1 });
});

it('prefers a task id over a session id and keeps legacy calls unchanged', async () => {
  await runScreenToolOutput('screen_look', {}, { sessionId: 'chat-1', taskId: 'task-9' });
  expect(calls[0][1]).toEqual({ leaseId: 'task-9' });
  await runScreenTool('screen_click', { element: 2 }, { taskId: 'task-9' });
  expect(calls[1]).toEqual(['screen:click', { leaseId: 'task-9', observationId: 'obs-legacy', element: 2 }]);
  // runScreenTool output uses the task-9 lease and mock id; no other session was touched.
  await runScreenToolOutput('screen_click', { element: 3 }, { sessionId: 'task-other' });
  expect(calls[2][1]).toEqual({ leaseId: 'task-other', element: 3 });
});

it('cancels and releases only the caller task lease, clearing its observation first', async () => {
  await runScreenToolOutput('screen_look', {}, { sessionId: 'task-a' });
  const cancelled = await cancelScreenLease({ sessionId: 'task-a' });
  expect(cancelled).toEqual({ cancelled: true, leaseId: 'task-a', observationRequired: true });
  expect(calls[1]).toEqual(['screen:cancel', { leaseId: 'task-a' }]);
  await runScreenToolOutput('screen_click', { element: 1 }, { sessionId: 'task-a' });
  expect(calls[2][1]).not.toHaveProperty('observationId');

  await runScreenToolOutput('screen_look', {}, { sessionId: 'task-b' });
  const released = await releaseScreenLease({ sessionId: 'task-b' });
  expect(released).toEqual({ released: true, leaseId: 'task-b', observationRequired: true });
  expect(calls[4]).toEqual(['screen:release', { leaseId: 'task-b' }]);
  await releaseScreenLease({ sessionId: 'task-b' });
  expect(calls[5]).toEqual(['screen:release', { leaseId: 'task-b' }]);

  expect(await screenLeaseStatus()).toEqual({ active: true, leaseId: 'task-a', expiresAt: 99 });
  expect(calls[6]).toEqual(['screen:lease:status', {}]);
});

it('passes the tool task id through runExtraTool instead of using the legacy lease', async () => {
  const { runExtraTool } = require('../../../src/services/tools/extraTools');
  await runExtraTool('screen_look', {}, { taskId: 'task-z', conversationId: 'chat-1' });
  expect(calls[0]).toEqual(['screen:look', { leaseId: 'task-z' }]);
});

it('describes the lease in the look text when the host returns one', () => {
  const text = describeLook({ ...look('obs-a'), leaseId: 'task-a' } as any);
  expect(text).toContain('Observation id: obs-a.');
  expect(text).toContain('Lease: task-a.');
});
