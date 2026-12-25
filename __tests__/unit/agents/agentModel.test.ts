import { agentModelFallback, agentModelPlan, applyAgentModel, planAgentModel, useAgentModelFallbacks, type ModelWorld } from '../../../src/agents/agentModel';
import type { Agent } from '../../../src/stores/agentStore';

const world = (over: Partial<ModelWorld> = {}): ModelWorld => ({
  localModels: [{ id: 'local-1', name: 'Local One' }],
  currentLocalModelId: 'local-1',
  activeRemoteModelId: null,
  servers: [{ id: 'srv', name: 'Work server' }],
  discoveredModels: { srv: [{ id: 'remote-1', name: 'Remote One' }] },
  ...over,
});
const ref = (id: string, over: Partial<Agent> = {}) => ({ id, name: id, ...over }) as Pick<Agent, 'id' | 'name' | 'modelId'>;

describe('per-agent preferred model (AG08)', () => {
  beforeEach(() => useAgentModelFallbacks.setState({ fallbacks: {} }));

  it('keeps the current model when the agent has no preference', () => {
    const plan = planAgentModel(ref('plain'), world());
    expect(plan).toMatchObject({ kind: 'none', available: true, fallbackMessage: null, preferredModelId: null });
  });

  it('finds a downloaded local model and a remote model on a connected server', () => {
    expect(planAgentModel(ref('local', { modelId: 'local-1' }), world())).toMatchObject({ kind: 'local', available: true, remoteServerId: null });
    expect(planAgentModel(ref('remote', { modelId: 'remote-1' }), world())).toMatchObject({ kind: 'remote', available: true, remoteServerId: 'srv' });
  });

  it('explains a missing preferred model instead of pretending it loaded', () => {
    const plan = planAgentModel(ref('accountant', { modelId: 'gone-model' }), world());
    expect(plan.kind).toBe('missing');
    expect(plan.available).toBe(false);
    expect(plan.fallbackMessage).toContain('gone-model');
    expect(plan.fallbackMessage).toContain('accountant');
    expect(plan.fallbackMessage).toContain('local-1');
  });

  it('applies a local model through the injected setter and clears an older fallback', async () => {
    useAgentModelFallbacks.getState().setFallback('accountant', 'old failure');
    const local: string[] = [];
    const plan = await applyAgentModel(ref('accountant', { modelId: 'local-1' }), { world: world(), setLocal: (id) => local.push(id) });
    expect(plan?.kind).toBe('local');
    expect(local).toEqual(['local-1']);
    expect(agentModelFallback('accountant')).toBeNull();
  });

  it('loads a remote model through the remote setter', async () => {
    const calls: string[] = [];
    const plan = await applyAgentModel(ref('remote', { modelId: 'remote-1' }), {
      world: world(), setRemote: async (serverId, modelId) => { calls.push(`${serverId}:${modelId}`); },
    });
    expect(plan?.kind).toBe('remote');
    expect(calls).toEqual(['srv:remote-1']);
    expect(useAgentModelFallbacks.getState().fallbacks.remote).toBeUndefined();
  });

  it('records a visible fallback when the model is missing or a remote load fails', async () => {
    const local: string[] = [];
    await applyAgentModel(ref('a1', { name: 'Alpha', modelId: 'gone' }), { world: world(), setLocal: (id) => local.push(id) });
    expect(local).toEqual([]);
    expect(agentModelFallback('a1')).toContain('not downloaded');
    await applyAgentModel(ref('a2', { name: 'Beta', modelId: 'remote-1' }), {
      world: world(), setRemote: async () => { throw new Error('server refused'); },
    });
    expect(agentModelFallback('a2')).toContain('could not be loaded');
    expect(agentModelFallback('a2')).toContain('server refused');
  });

  it('resolves a plan by agent id and returns null for an unknown agent', () => {
    const list = [{ id: 'a1', name: 'Alpha', modelId: 'local-1' } as Agent];
    expect(agentModelPlan('a1', world(), list)?.kind).toBe('local');
    expect(agentModelPlan('missing', world(), list)).toBeNull();
    expect(agentModelPlan(ref('a3'), world())?.kind).toBe('none');
  });
});
