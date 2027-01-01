import { resolveSwarmConfig } from '../../../src/swarm/config';

const tasks = [{ id: 'a' }, { id: 'b', dependsOn: ['a'] }];

it('resolves defaults, agents and tasks', () => {
  const config = resolveSwarmConfig({ runId: 'run-1', tasks, defaultModel: 'local-1', defaultTools: ['search', 'search'] });
  expect(config.runId).toBe('run-1');
  expect(config.limits).toEqual({ maxWorkers: 2, maxDepth: 4, maxTasks: 200, taskTimeoutMs: 600000 });
  expect(config.agents).toHaveLength(1);
  expect(config.agents[0]).toMatchObject({ id: 'default', model: 'local-1', allowedTools: ['search'], depth: 0 });
  expect(config.tasks[1]).toMatchObject({ id: 'b', title: 'b', agentId: 'default', dependsOn: ['a'] });
});

it('refuses invalid limits, budgets, agents and tasks', () => {
  expect(() => resolveSwarmConfig({ tasks: [] })).toThrow(/at least one task/);
  expect(() => resolveSwarmConfig({ tasks, limits: { maxWorkers: 0 } })).toThrow(/maxWorkers/);
  expect(() => resolveSwarmConfig({ tasks, limits: { maxDepth: -1 } })).toThrow(/maxDepth/);
  expect(() => resolveSwarmConfig({ tasks, limits: { maxTasks: 1 } })).toThrow(/maxTasks/);
  expect(() => resolveSwarmConfig({ tasks, limits: { taskTimeoutMs: 0 } })).toThrow(/taskTimeoutMs/);
  expect(() => resolveSwarmConfig({ tasks, budget: { tokens: 0 } })).toThrow(/positive/);
  expect(() => resolveSwarmConfig({ tasks, retries: { maxRetries: -1 } })).toThrow(/maxRetries/);
  expect(() => resolveSwarmConfig({ tasks, agents: [{ id: 'a', name: 'A', prompt: 'p' }, { id: 'a', name: 'B', prompt: 'q' }] })).toThrow(/more than once/);
  expect(() => resolveSwarmConfig({ tasks, agents: [{ id: 'a', name: 'A', prompt: '' }] })).toThrow(/needs a prompt/);
  expect(() => resolveSwarmConfig({ tasks, agents: [{ id: 'a', name: 'A', prompt: 'p', depth: 5 }], limits: { maxDepth: 2 } })).toThrow(/maxDepth/);
  expect(() => resolveSwarmConfig({ tasks: [{ id: 'a', timeoutMs: 0 }] })).toThrow(/timeout/);
  expect(() => resolveSwarmConfig({ tasks: [{ id: 'a', retries: -1 }] })).toThrow(/retry/);
});
