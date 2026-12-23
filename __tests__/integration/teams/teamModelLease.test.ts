import { modelTargetKey, withFrozenAgentModel, type ModelWorld } from '../../../src/agents/agentModel';
import { parallelLimitForTeam } from '../../../src/teams/runner';
import type { Agent } from '../../../src/stores/agentStore';
import type { Team } from '../../../src/teams/types';

const world = (over: Partial<ModelWorld> = {}): ModelWorld => ({
  localModels: [{ id: 'local-1' }, { id: 'local-2' }],
  currentLocalModelId: 'local-1',
  activeRemoteModelId: null,
  servers: [{ id: 's1' }, { id: 's2' }],
  discoveredModels: { s1: [{ id: 'r1' }], s2: [{ id: 'r2' }] },
  ...over,
});
const agent = (id: string, modelId: string): Pick<Agent, 'id' | 'name' | 'modelId'> => ({ id, name: id, modelId });
const member = (id: string, agentId?: string) => ({ id, name: id, rolePrompt: 'work', tools: [], ...(agentId ? { agentId } : {}) });

describe('N03 frozen per-member model routing', () => {
  it('serializes model turns and applies each worker model before its own work', async () => {
    const active = { value: '' };
    let running = 0;
    let maxRunning = 0;
    const log: string[] = [];
    const workers = [agent('w1', 'local-1'), agent('w2', 'local-2'), agent('w3', 'r2')].map((a) => ({ agent: a, worker: member(a.id, a.id) }));
    const results = await Promise.all(workers.map(({ agent: a, worker }) => withFrozenAgentModel(a, async (plan) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      const expected = a.modelId as string;
      log.push(`${worker.id}:${expected}:${active.value}`);
      expect(plan?.preferredModelId).toBe(expected);
      // No other turn may swap the active model while this one runs.
      await new Promise((resolve) => setTimeout(resolve, 15));
      expect(active.value).toBe(expected);
      running -= 1;
      return expected;
    }, {
      world: world({ activeRemoteModelId: 'r2' }),
      setLocal: (id) => { active.value = id; },
      setRemote: async (_serverId, id) => { active.value = id; },
    })));
    expect(results).toEqual(['local-1', 'local-2', 'r2']);
    expect(maxRunning).toBe(1);
    expect(log).toEqual(['w1:local-1:local-1', 'w2:local-2:local-2', 'w3:r2:r2']);
  });

  it('clamps parallel concurrency for local inference and different remote models', () => {
    const team = (members: Team['members'], maxParallel?: number): Pick<Team, 'members' | 'maxParallel'> => ({ members, maxParallel });
    const agents = [agent('localA', 'local-1') as Agent, agent('localB', 'local-2') as Agent, agent('remoteA', 'r1') as Agent, agent('remoteB', 'r2') as Agent];
    expect(parallelLimitForTeam(team([member('a')]), agents)).toBe(1);
    expect(modelTargetKey('remoteA', world(), agents)).toBe('remote:s1:r1');
    expect(parallelLimitForTeam(team([member('a', 'remoteA'), member('b', 'remoteA')], 3), agents, world())).toBe(3);
    expect(parallelLimitForTeam(team([member('a', 'remoteA'), member('b', 'remoteB')], 3), agents, world())).toBe(1);
    expect(parallelLimitForTeam(team([member('a', 'localA'), member('b', 'localB')], 3), agents, world())).toBe(1);
    expect(parallelLimitForTeam(team([member('a'), member('b')], 2), agents, world({ activeRemoteModelId: 'r1' }))).toBe(2);
  });
});
