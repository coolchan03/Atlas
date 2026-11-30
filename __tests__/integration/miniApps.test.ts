/** Mini-apps as the model builds them: saved only when their tests pass, run with checked inputs, shown through a template. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { call: async (name: string, args: object): Promise<any> => tools.callTool(name, args), store: require('../../src/artifacts/store').useArtifacts };
}
const SPLIT = {
  title: 'Bill splitter', description: 'Splits a bill with tip between people.', inputs: { bill: 'number', people: 'integer', tipPercent: 'number?' },
  code: 'const total = input.bill * (1 + (input.tipPercent ?? 0) / 100); return { total, share: total / input.people };',
  template: 'Total {{total}}, each pays {{share}}', tests: [{ input: { bill: 100, people: 4, tipPercent: 20 }, expected: { total: 120, share: 30 } }],
};

it('saves a tested app, runs it with checked inputs and shows the result through its template', async () => {
  const { call } = setup();
  const made = await call('app_create', SPLIT);
  expect(made.result).toMatchObject({ title: 'Bill splitter', version: 1 });
  const run = await call('app_run', { id: made.result.id, input: { bill: 90, people: 3 } });
  expect(run.result).toEqual({ value: { total: 90, share: 30 }, text: 'Total 90, each pays 30' });
  expect((await call('app_run', { id: made.result.id, input: { bill: 'lots', people: 3 } })).error).toMatch(/bill/);
  expect((await call('app_list', {})).result).toEqual([{ id: made.result.id, title: 'Bill splitter', description: SPLIT.description, inputs: { bill: 'number', people: 'integer', tipPercent: 'number?' } }]);
});

it('does not save an app whose tests fail, has none, or whose code is broken', async () => {
  const { call, store } = setup();
  expect((await call('app_create', { ...SPLIT, tests: [{ input: { bill: 100, people: 4 }, expected: { total: 1, share: 1 } }] })).error).toMatch(/Test 1: .* should give/);
  expect((await call('app_create', { ...SPLIT, tests: [] })).error).toMatch(/at least one test/);
  expect((await call('app_create', { ...SPLIT, code: 'return input.bill.nope.x;' })).error).toMatch(/failed/);
  expect(store.getState().artifacts).toHaveLength(0);
});

it('keeps the earlier version when an app of the same title is improved', async () => {
  const { call, store } = setup();
  await call('app_create', SPLIT);
  const v2 = await call('app_create', { ...SPLIT, code: 'const total = input.bill * (1 + (input.tipPercent ?? 0) / 100); return { total, share: Math.round(total / input.people * 100) / 100 };' });
  expect(v2.result.version).toBe(2);
  expect(store.getState().artifacts).toHaveLength(1);
  expect(store.getState().artifacts[0].versions).toHaveLength(1);
});

it('leaves an unknown placeholder visible instead of hiding it', () => {
  jest.resetModules();
  const { renderTemplate } = require('../../src/miniapps/apps');
  expect(renderTemplate('A {{a}} B {{b}}', { a: 1 })).toBe('A 1 B {{b}}');
  expect(renderTemplate('', { a: 1 })).toContain('"a": 1');
  expect(renderTemplate('Answer {{result}}', 42)).toBe('Answer 42');
});
