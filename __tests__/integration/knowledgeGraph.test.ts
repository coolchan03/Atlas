/** The knowledge graph tools, called as the model calls them: remember facts, ask, connect, and merge duplicates. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { call: async (name: string, args: object, ctx = {}): Promise<any> => tools.callTool(name, args, ctx), tools };
}
const FACTS = [
  { subject: 'Maria Lopez', relation: 'works at', object: 'Acme Corp', subjectType: 'person', objectType: 'company' },
  { subject: 'Acme Corp', relation: 'is based in', object: 'Lisbon', objectType: 'place' },
  { subject: 'Joao', relation: 'is married to', object: 'Maria Lopez' },
];

it('remembers facts once, finds a thing however it is spelled, and walks from one thing to another', async () => {
  const { call } = setup();
  const added = await call('graph_add', { facts: [...FACTS, { subject: 'maria  lopez', relation: 'Works At', object: 'the Acme corp' }] });
  expect(added.result).toMatchObject({ added: 3, alreadyKnown: 1, things: 4, facts: 3 });
  const about = await call('graph_query', { operation: 'about', name: 'MARIA LOPEZ' });
  expect(about.result.facts).toEqual(expect.arrayContaining(['Maria Lopez works at Acme Corp', 'Joao is married to Maria Lopez']));
  expect(about.result.type).toBe('person');
  const path = await call('graph_query', { operation: 'path', name: 'Joao', other: 'Lisbon' });
  expect(path.result).toEqual({ connected: true, steps: ['Joao is married to Maria Lopez', 'Maria Lopez works at Acme Corp', 'Acme Corp is based in Lisbon'] });
  await call('graph_add', { facts: [{ subject: 'Rui', relation: 'knows', object: 'Ana' }] });
  expect((await call('graph_query', { operation: 'path', name: 'Rui', other: 'Lisbon' })).result).toEqual({ connected: false });
  expect((await call('graph_query', { operation: 'find', text: 'lisbon' })).result[0].name).toBe('Lisbon');
  expect((await call('graph_query', { operation: 'about', name: 'Nobody' })).error).toMatch(/Nothing is known as "Nobody"/);
});

it('spots and merges duplicates, keeping the facts of both', async () => {
  const { call } = setup();
  await call('graph_add', { facts: [{ subject: 'Dr. Chen', relation: 'teaches', object: 'Physics' }, { subject: 'Chen Dr', relation: 'lives in', object: 'Porto' }] });
  const stats = await call('graph_query', { operation: 'stats' });
  expect(stats.result.possibleDuplicates).toEqual([['Dr. Chen', 'Chen Dr']]);
  const denied = await call('graph_edit', { operation: 'merge', name: 'Dr. Chen', other: 'Chen Dr' });
  expect(denied.error).toMatch(/needs the person's permission/); // changing existing facts asks first
  const merged = await call('graph_edit', { operation: 'merge', name: 'Dr. Chen', other: 'Chen Dr' }, { confirm: async () => true });
  expect(merged.result).toEqual({ things: 3, facts: 2 });
  expect((await call('graph_query', { operation: 'about', name: 'Chen Dr' })).result.facts).toHaveLength(2); // found by its old name
});

it('refuses a fact with no relation and keeps nothing from the bad batch', async () => {
  const { call } = setup();
  const r = await call('graph_add', { facts: [{ subject: 'A', relation: 'knows', object: 'B' }, { subject: 'C', relation: ' ', object: 'D' }] });
  expect(r.error).toMatch(/needs a relation/);
  expect((await call('graph_query', { operation: 'stats' })).result.things).toBe(0);
});

it('remembers and finds names in any script', async () => {
  const { call } = setup();
  await call('graph_add', { facts: [{ subject: 'Мария', relation: 'works at', object: '東京商事' }, { subject: 'María', relation: 'knows', object: 'Мария' }] });
  expect((await call('graph_query', { operation: 'about', name: '東京商事' })).result.facts).toEqual(['Мария works at 東京商事']);
  expect((await call('graph_query', { operation: 'about', name: 'МАРИЯ' })).result.name).toBe('Мария');
  expect((await call('graph_query', { operation: 'find', text: 'maria' })).result.map((n: any) => n.name)).toContain('María'); // accents ignored
});
