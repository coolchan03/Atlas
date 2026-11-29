/** The story engine as the model uses it: state kept by code, dice that cannot be re-rolled, and changes that are checked. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { call: async (name: string, args: object): Promise<any> => tools.callTool(name, args), store: require('../../src/artifacts/store').useArtifacts };
}

it('keeps state, checks changes and refuses what cannot be', async () => {
  const { call } = setup();
  const s = await call('story_new', { title: 'Lost Mine', premise: 'A cave with a sleeping dragon.', location: 'Cave mouth', stats: { strength: 2, wit: 1 }, maxHp: 10 });
  const id = s.result.id;
  expect(s.result.state).toContain('Health 10/10');
  const u1 = await call('story_update', { id, addItems: ['torch', 'rope', 'Torch'], location: 'Tunnel', hp: -4, addQuests: ['Find the gem'], flags: { dragon: 'asleep' }, note: 'Entered the tunnel.' });
  expect(u1.result.notes).toEqual(['Already carrying Torch.']);
  expect(u1.result.state).toContain('Carrying: torch, rope');
  expect(u1.result.state).toContain('Health 6/10');
  expect(u1.result.state).toContain('[open] 1. Find the gem');
  expect((await call('story_update', { id, removeItems: ['sword'] })).error).toMatch(/does not have "sword". They carry: torch, rope/);
  expect((await call('story_update', { id, completeQuests: [5] })).error).toMatch(/no quest 5/);
  expect((await call('story_state', { id })).result.state).toContain('Entered the tunnel');
  const down = await call('story_update', { id, hp: -50 });
  expect(down.result.notes).toEqual(['The player is down.']);
  expect((await call('story_update', { id, hp: 5 })).error).toMatch(/player is down/);
  expect((await call('story_update', { id, removeItems: ['rope'], location: 'Cave' })).result.state).toContain('Carrying: torch');
});

it('rolls the same numbers for the same story, in order, and uses stats and difficulty', async () => {
  const eng = (() => { jest.resetModules(); return require('../../src/story/engine'); })();
  const make = () => eng.newStory({ title: 'T', premise: 'p', stats: { strength: 3 }, seed: 12345 });
  const rollAll = (): number[] => { let s = make(); const out: number[] = []; for (let i = 0; i < 6; i++) { const r = eng.roll(s, { stat: 'strength', difficulty: 11 }); out.push(r.die); s = r.story; } return out; };
  const a = rollAll();
  expect(rollAll()).toEqual(a);
  expect(new Set(a).size).toBeGreaterThan(2);
  expect(a.every((d) => d >= 1 && d <= 20)).toBe(true);
  const r = eng.roll(make(), { stat: 'strength', difficulty: 11 });
  expect(r.total).toBe(r.die + 3);
  expect(r.outcome).toBe(r.die === 20 ? 'critical success' : r.die === 1 ? 'critical failure' : r.total >= 11 ? 'success' : 'failure');
  expect(eng.roll(make(), { stat: 'luck' }).error).toMatch(/no stat "luck"/);
  expect(eng.roll(make(), { sides: 1 }).error).toMatch(/between 2 and 100/);
});

it('rolls through the tool and cannot be re-rolled by asking again', async () => {
  const { call, store } = setup();
  const id = (await call('story_new', { title: 'D', premise: 'p', stats: { wit: 1 } })).result.id;
  const first = (await call('story_roll', { id, stat: 'wit', difficulty: 12 })).result;
  expect(first).toMatchObject({ sides: 20, modifier: 1, difficulty: 12 });
  expect(JSON.parse(store.getState().get(id).data).rolls).toBe(1);
  const second = (await call('story_roll', { id, stat: 'wit', difficulty: 12 })).result;
  expect(JSON.parse(store.getState().get(id).data).rolls).toBe(2); // a new roll is the NEXT number, not a replay of the first
  expect((await call('story_roll', { id, stat: 'luck' })).error).toMatch(/no stat/);
  expect([first.die, second.die].every((d) => d >= 1 && d <= 20)).toBe(true);
});
