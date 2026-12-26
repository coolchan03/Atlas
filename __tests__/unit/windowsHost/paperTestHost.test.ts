/** Audit A06: typed paper-test bridge calls the trusted host channels and passes no trust flags. */
import { paperTestHost, paperTestHostAvailable } from '../../../src/windowsHost/paperTestHost';

const calls: Array<[string, Record<string, any>]> = [];
const replies: Record<string, unknown> = {};

beforeEach(() => {
  calls.length = 0;
  for (const key of Object.keys(replies)) delete replies[key];
  (globalThis as any).atlasHost = {
    ext: async (name: string, req: Record<string, any>) => {
      calls.push([name, req]);
      if (replies[name] instanceof Error) throw replies[name];
      return replies[name];
    },
  };
});
afterAll(() => { delete (globalThis as any).atlasHost; });

it('reports host availability and returns status/config from the trusted host', async () => {
  expect(paperTestHostAvailable()).toBe(true);
  replies['paper:status'] = { available: true, configured: false, task: { supported: true, registered: false } };
  replies['paper:config:get'] = { configured: false, experiment: null, taskName: 'Atlantis Paper Test', observationCount: 0, truthCount: 0 };
  await expect(paperTestHost.status()).resolves.toMatchObject({ available: true, configured: false });
  await expect(paperTestHost.getConfig()).resolves.toMatchObject({ configured: false, taskName: 'Atlantis Paper Test' });
  expect(calls).toEqual([['paper:status', {}], ['paper:config:get', {}]]);
});

it('sends validated config and schedule changes without ready/approved flags', async () => {
  replies['paper:config:save'] = { configured: true, experiment: { id: 'exp' }, taskName: 'T', observationCount: 1, truthCount: 0 };
  replies['paper:schedule:set'] = { schedule: { enabled: true, paused: false, timezone: 'UTC', runAtLocal: '09:00' }, status: {} };
  const input = { experiment: { id: 'exp' }, schedule: { timezone: 'UTC', runAtLocal: '09:00' }, observations: [{ a: 1 }] };
  await expect(paperTestHost.saveConfig(input)).resolves.toMatchObject({ configured: true });
  await expect(paperTestHost.setSchedule({ mode: 'on', runAtLocal: '09:00' })).resolves.toMatchObject({ schedule: { paused: false } });
  expect(calls[0]).toEqual(['paper:config:save', input]);
  expect(calls[0][1]).not.toHaveProperty('approved');
  expect(calls[0][1]).not.toHaveProperty('enabled');
  expect(calls[1]).toEqual(['paper:schedule:set', { mode: 'on', runAtLocal: '09:00' }]);
});

it('asks the host to register, unregister and run now through grant-checked channels', async () => {
  replies['paper:task:register'] = { registered: true, taskName: 'Atlantis Paper Test' };
  replies['paper:task:unregister'] = { registered: false };
  replies['paper:run:now'] = { result: { ran: true, addedPredictions: 1, addedScores: 1 }, status: { configured: true } };
  await expect(paperTestHost.registerTask()).resolves.toMatchObject({ registered: true });
  await expect(paperTestHost.unregisterTask()).resolves.toMatchObject({ registered: false });
  await expect(paperTestHost.runNow()).resolves.toMatchObject({ result: { ran: true, addedPredictions: 1 } });
  expect(calls.map(([name]) => name)).toEqual(['paper:task:register', 'paper:task:unregister', 'paper:run:now']);
  for (const [, req] of calls) expect(req).toEqual({});
});

it('propagates the host refusal and reports unavailable off the desktop host', async () => {
  replies['paper:task:register'] = new Error('Access is denied');
  await expect(paperTestHost.registerTask()).rejects.toThrow('Access is denied');
  delete (globalThis as any).atlasHost;
  expect(paperTestHostAvailable()).toBe(false);
  await expect(paperTestHost.status()).rejects.toThrow('This only works in the Windows app.');
});
