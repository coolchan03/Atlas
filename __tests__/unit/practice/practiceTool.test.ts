import { runPracticeTool, findClient } from '../../../src/practice/practiceTool';
import { usePractice } from '../../../src/practice/practiceStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { newClient } from '../../../src/practice/clients';

beforeEach(() => usePractice.setState({ clients: [], records: [] }));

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

it('keeps business project clients in that project and does not mix them with personal practice', async () => {
  useProjectStore.setState({ projects: [
    { id: 'biz-one', name: 'Northstar', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' },
    { id: 'biz-two', name: 'Harbor', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' },
  ] as never });
  await runPracticeTool({ action: 'add', client: 'Northstar lead' }, 'biz-one');
  await runPracticeTool({ action: 'add', client: 'Personal client' });
  expect(useProjectStore.getState().getProject('biz-one')?.practiceWorkspace?.clients.map((c) => c.name)).toEqual(['Northstar lead']);
  expect(useProjectStore.getState().getProject('biz-two')?.practiceWorkspace).toBeUndefined();
  expect(usePractice.getState().clients.map((c) => c.name)).toEqual(['Personal client']);
  expect(await runPracticeTool({ action: 'list' }, 'biz-two')).toBe('No clients saved yet.');
});

it('saves a dated post or task in the business calendar and lists it as due', async () => {
  const soon = new Date(Date.now() + 86400000);
  const date = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
  expect(await runPracticeTool({ action: 'plan', what: 'Spring promo post', date, kind: 'post' })).toContain('business calendar');
  expect(await runPracticeTool({ action: 'plan', what: 'Send rent receipt', date, kind: 'task' })).toContain('business calendar');
  expect(await runPracticeTool({ action: 'due' })).toMatch(/Spring promo post[\s\S]*Send rent receipt|Send rent receipt[\s\S]*Spring promo post/);
  expect(usePractice.getState().records?.map((r) => r.kind)).toEqual(expect.arrayContaining(['post', 'admin']));
});

it('refuses incomplete plans and invalid time or deadline entries without saving them', async () => {
  await runPracticeTool({ action: 'add', client: 'Lakeside Diner', what: 'Bookkeeping' });
  await expect(runPracticeTool({ action: 'plan', what: 'Post', date: '2026-02-31', kind: 'post' })).rejects.toThrow(/YYYY-MM-DD/);
  await expect(runPracticeTool({ action: 'plan', what: 'Post', date: '2026-03-02', kind: 'meeting' })).rejects.toThrow(/post or task/);
  await expect(runPracticeTool({ action: 'plan', date: '2026-03-02', kind: 'post' })).rejects.toThrow(/what/);
  await expect(runPracticeTool({ action: 'time', client: 'Lakeside', minutes: 'abc', what: 'Reconcile' })).rejects.toThrow(/minutes/);
  await expect(runPracticeTool({ action: 'time', client: 'Lakeside', minutes: 0, what: 'Reconcile' })).rejects.toThrow(/minutes/);
  await expect(runPracticeTool({ action: 'time', client: 'Lakeside', minutes: 15 })).rejects.toThrow(/what/);
  await expect(runPracticeTool({ action: 'deadline', client: 'Lakeside', date: '2026-03-02' })).rejects.toThrow(/what/);
  expect(usePractice.getState().records).toEqual([]);
  expect(usePractice.getState().clients[0].deadlines).toEqual([]);
  expect(usePractice.getState().clients[0].hours).toEqual([]);
});

it('does not write practice records into a locked protected project', async () => {
  useProjectStore.setState({ projects: [{ id: 'locked-business', name: 'Locked', description: '', systemPrompt: '', kind: 'business', pinVerifier: 'hash', protectedBlob: 'blob', createdAt: '', updatedAt: '' }] as never });
  await expect(runPracticeTool({ action: 'add', client: 'Private lead' }, 'locked-business')).rejects.toThrow(/Unlock this project/);
});
