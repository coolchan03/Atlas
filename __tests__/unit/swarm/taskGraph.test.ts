import { buildTaskWaves, taskGraphProblem, validateTaskGraph } from '../../../src/swarm/taskGraph';
import { SwarmGraphError } from '../../../src/swarm/errors';

it('validates duplicate ids, missing dependencies, self dependencies and cycles', () => {
  expect(taskGraphProblem([])).toMatch(/at least one/i);
  expect(taskGraphProblem([{ id: 'a' }, { id: 'a' }])).toMatch(/more than once/i);
  expect(taskGraphProblem([{ id: 'a', dependsOn: ['missing'] }])).toMatch(/unknown task/i);
  expect(taskGraphProblem([{ id: 'a', dependsOn: ['a'] }])).toMatch(/cannot depend on itself/i);
  expect(taskGraphProblem([{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }])).toMatch(/cycle/i);
  expect(taskGraphProblem([{ id: 'a' }, { id: 'b', dependsOn: ['a'] }])).toBeNull();
  expect(() => validateTaskGraph([{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }])).toThrow(SwarmGraphError);
});

it('builds deterministic waves from task order and dependencies', () => {
  const tasks = [
    { id: 'c', dependsOn: ['a', 'b'] },
    { id: 'b', dependsOn: ['a'] },
    { id: 'a' },
    { id: 'd' },
  ];
  expect(buildTaskWaves(tasks)).toEqual({ waves: [['a', 'd'], ['b'], ['c']], order: ['a', 'd', 'b', 'c'] });
});
