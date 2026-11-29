/** Running an approved plan: steps in order, a tool used through the real registry, a failure that stops and can be resumed, steps skipped, and Stop. Only the model's answers are scripted. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup(script: Array<string | Error>) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const registry = require('../../src/aitools/registry');
  registry.resetToolGuards();
  const { newPlan, setInclude } = require('../../src/agent/plan');
  const { runPlan } = require('../../src/agent/runner');
  const asked: string[] = [];
  const queue = [...script];
  const deps = (extra: object = {}) => ({
    ask: async (_s: string, user: string) => { asked.push(user); const next = queue.shift(); if (next instanceof Error) throw next; return next ?? 'done'; },
    callTool: registry.callTool, onChange: () => undefined, ...extra,
  });
  return { newPlan, setInclude, runPlan, asked, deps, queue };
}
const PLAN = ['Work out the average of the sales', 'Write one sentence about it'];

it('does each step in order, passes earlier results on, and uses a tool through the registry', async () => {
  const { newPlan, runPlan, asked, deps } = setup([
    '{"tool": "stats", "args": {"operation": "describe", "values": [10, 20, 30]}}', 'The average is 20.', 'Sales averaged 20.',
  ]);
  const seen: string[] = [];
  const plan = await runPlan(newPlan('Report', PLAN), deps({ onChange: (p: any) => seen.push(p.steps.map((s: any) => s.status[0]).join('')) }));
  expect(plan.state).toBe('done');
  expect(plan.steps.map((s: any) => s.status)).toEqual(['done', 'done']);
  expect(plan.steps[0]).toMatchObject({ result: 'The average is 20.' });
  expect(plan.steps[0].used?.[0]).toMatch(/^stats -> .*"mean":20/);
  expect(asked[0]).toMatch(/Tools that may help:[\s\S]*\nstats: /); // the tool fits the step, so the model is told about it
  expect(asked[1]).toMatch(/Tool results so far in this step:\nstats -> /); // and gets the result back
  expect(asked[2]).toMatch(/Done so far:\n- Work out the average of the sales: The average is 20\./);
  expect(seen[0]).toBe('ww'); expect(seen).toContain('rw'); expect(seen.at(-1)).toBe('dd');
});

it('does not run a step the person skipped, and says what was skipped', async () => {
  const { newPlan, setInclude, runPlan, asked, deps } = setup(['only the second']);
  const plan = await runPlan(setInclude(newPlan('Report', PLAN), 1, false), deps());
  expect(asked).toHaveLength(1);
  expect(plan.steps.map((s: any) => s.status)).toEqual(['skipped', 'done']);
  expect(plan.state).toBe('done');
});

it('stops at a failed step, keeps what was done, and resumes from the failed step', async () => {
  const { newPlan, runPlan, asked, deps } = setup(['first result', new Error('The model is busy.'), 'second result now']);
  const stopped = await runPlan(newPlan('Report', PLAN), deps());
  expect(stopped.state).toBe('stopped');
  expect(stopped.steps.map((s: any) => s.status)).toEqual(['done', 'failed']);
  expect(stopped.steps[1].error).toMatch(/model is busy/);
  const resumed = await runPlan(stopped, deps());
  expect(resumed.state).toBe('done');
  expect(asked).toHaveLength(3); // the first step was not done again
  expect(resumed.steps[1].error).toBeUndefined();
});

it('stops when asked, between steps, and treats a step left running as interrupted', async () => {
  const { newPlan, runPlan, deps } = setup(['one', 'two']);
  let calls = 0;
  const plan = await runPlan(newPlan('Report', PLAN), deps({ shouldStop: () => calls++ >= 1 }));
  expect(plan.state).toBe('stopped');
  expect(plan.steps.map((s: any) => s.status)).toEqual(['done', 'waiting']);
  const interrupted = { ...plan, steps: plan.steps.map((s: any, i: number) => (i === 1 ? { ...s, status: 'running' } : s)) };
  expect((await runPlan(interrupted, deps())).steps[1].status).toBe('done');
});

it('reports a tool that failed back to the model instead of pretending, and gives up after three tool calls', async () => {
  const { newPlan, runPlan, asked, deps } = setup(['{"tool": "no_such_tool", "args": {}}', 'It is not available, so I could not do it.']);
  const plan = await runPlan(newPlan('Report', [PLAN[0], PLAN[1]]), deps());
  expect(asked[1]).toMatch(/no_such_tool failed: There is no tool called/);
  expect(plan.steps[0].result).toMatch(/not available/);
  const loop = setup(Array.from({ length: 6 }, () => '{"tool": "stats", "args": {"operation": "describe", "values": [1]}}'));
  const stuck = await loop.runPlan(loop.newPlan('Report', ['Keep calling the tool forever']), loop.deps());
  expect(stuck.state).toBe('stopped');
  expect(stuck.steps[0].error).toMatch(/more than 3 tool calls/);
});
