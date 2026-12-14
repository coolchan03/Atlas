import { runPracticeTool, findClient } from '../../../src/practice/practiceTool';
import { usePractice } from '../../../src/practice/practiceStore';
import { newClient } from '../../../src/practice/clients';

beforeEach(() => usePractice.setState({ clients: [] }));

it('adds a client, a deadline and time, then lists what is due', async () => {
  expect(await runPracticeTool({ action: 'add', client: 'Lakeside Diner', what: 'Bookkeeping' })).toContain('Saved Lakeside Diner');
  expect(await runPracticeTool({ action: 'add', client: 'lakeside diner' })).toContain('already saved');
  const soon = new Date(Date.now() + 3 * 86400000);
  const date = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
  expect(await runPracticeTool({ action: 'deadline', client: 'Lakeside', what: 'Sales tax', date })).toContain('saved');
  expect(await runPracticeTool({ action: 'time', client: 'Lakeside', minutes: 75, what: 'Reconcile' })).toContain('1 h 15 min');
  expect(await runPracticeTool({ action: 'due' })).toContain('Lakeside Diner: Sales tax due in 3 days');
  expect(await runPracticeTool({ action: 'show', client: 'Lakeside Diner' })).toContain('Unbilled time: 1 h 15 min');
  expect(await runPracticeTool({ action: 'stage', client: 'Lakeside Diner', stage: 'active' })).toContain('now active');
});

it('refuses bad input and unclear names', async () => {
  usePractice.setState({ clients: [newClient('Acme East'), newClient('Acme West')] });
  expect(await runPracticeTool({ action: 'show', client: 'Acme' })).toContain('No single client');
  await expect(runPracticeTool({ action: 'deadline', client: 'Acme East', what: 'x', date: 'soon' })).rejects.toThrow('YYYY-MM-DD');
  await expect(runPracticeTool({ action: 'stage', client: 'Acme East', stage: 'won' })).rejects.toThrow('stage must be');
  await expect(runPracticeTool({ action: 'show' })).rejects.toThrow('client');
  expect(findClient(usePractice.getState().clients, 'acme west')?.name).toBe('Acme West');
  expect(await runPracticeTool({})).toBe('Nothing is due in the next two weeks.');
});
