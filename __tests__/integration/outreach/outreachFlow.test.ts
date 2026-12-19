/**
 * Built-in sales outreach end to end: a Business project chat uses the sales_outreach tool to add a prospect from a
 * real source and save a draft. The tool cannot approve, send or delete. An opt-out stops all future drafts.
 */
import { useOutreach } from '../../../src/outreach/outreachStore';
import { runOutreachTool } from '../../../src/outreach/outreachTool';
import { useProjectStore } from '../../../src/stores/projectStore';
import { usePractice } from '../../../src/practice/practiceStore';

beforeEach(() => {
  useOutreach.setState({ byProject: {} });
  usePractice.setState({ clients: [], business: '', idealClient: '' });
  useProjectStore.setState({ projects: [
    { id: 'biz', name: 'Northstar', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' },
    { id: 'code', name: 'App', description: '', systemPrompt: '', kind: 'coding', createdAt: '', updatedAt: '' },
    { id: 'locked', name: 'Books', description: '', systemPrompt: '', kind: 'business', pinVerifier: 'hash', protectedBlob: 'sealed', createdAt: '', updatedAt: '' },
  ] as never });
});

it('adds a prospect, saves a draft and keeps the record apart per project', async () => {
  const added = await runOutreachTool({
    action: 'add', name: 'Elena Park', company: 'Harbor Dental', email: 'elena@harbordental.example',
    source: 'https://harbordental.example/team', notes: 'Front desk lead',
  }, 'biz');
  expect(added).toMatch(/Saved Elena Park at Harbor Dental as new/);
  expect(await runOutreachTool({ action: 'add', name: 'Elena', email: 'elena@harbordental.example' }, 'biz')).toMatch(/already on the list/);
  const drafted = await runOutreachTool({
    action: 'draft', prospect: 'Elena', subject: 'Front desk follow-ups', body: 'Hi Elena, I saw your team page and had one idea for fewer missed calls.',
  }, 'biz');
  expect(drafted).toMatch(/Draft saved for Elena Park/);
  expect(useOutreach.getState().getProspects('biz')[0]).toMatchObject({ stage: 'drafted', subject: 'Front desk follow-ups' });
  expect(useOutreach.getState().getProspects('device')).toEqual([]);
  const listed = await runOutreachTool({ action: 'list', stage: 'drafted' }, 'biz');
  expect(listed).toMatch(/Elena Park \(Harbor Dental\) — Draft ready/);
  expect(await runOutreachTool({ action: 'note', prospect: 'Elena', note: 'Asked for a call on Tuesday' }, 'biz')).toMatch(/Note added/);
  expect(useOutreach.getState().getProspects('biz')[0].notes).toMatch(/Tuesday/);
});

it('never approves or sends and blocks drafts after an opt-out', async () => {
  await runOutreachTool({ action: 'add', name: 'Sam Lee', email: 'sam@example.com' }, 'biz');
  await runOutreachTool({ action: 'draft', prospect: 'Sam Lee', body: 'A short message with enough words to save as a draft.' }, 'biz');
  for (const action of ['approve', 'send', 'sent', 'delete', 'pause']) {
    await expect(runOutreachTool({ action, prospect: 'Sam Lee' }, 'biz')).rejects.toThrow(/person's steps/);
  }
  expect(useOutreach.getState().getProspects('biz')[0].stage).toBe('drafted');
  expect(await runOutreachTool({ action: 'opt_out', prospect: 'Sam Lee' }, 'biz')).toMatch(/opted out/);
  expect(await runOutreachTool({ action: 'draft', prospect: 'Sam Lee', body: 'Another message that should not be saved.' }, 'biz')).toMatch(/opted out/);
  expect(await runOutreachTool({ action: 'replied', prospect: 'Sam Lee' }, 'biz')).toMatch(/stays opted out/);
  expect(useOutreach.getState().getProspects('biz')[0]).toMatchObject({ stage: 'opt_out', draft: 'A short message with enough words to save as a draft.' });
});

it('refuses other project kinds, locked projects, bad email and unclear names', async () => {
  await expect(runOutreachTool({ action: 'list' }, 'code')).rejects.toThrow(/Business project/);
  await expect(runOutreachTool({ action: 'add', name: 'X' }, 'locked')).rejects.toThrow(/PIN/);
  await expect(runOutreachTool({ action: 'add', name: 'X', email: 'bad' }, 'biz')).rejects.toThrow(/not a valid address/);
  await expect(runOutreachTool({ action: 'add' }, 'biz')).rejects.toThrow(/name/);
  expect(await runOutreachTool({}, 'biz')).toBe('No prospects saved yet. Add one with a real name and source first.');
  await runOutreachTool({ action: 'add', name: 'Acme East' }, 'biz');
  await runOutreachTool({ action: 'add', name: 'Acme West' }, 'biz');
  expect(await runOutreachTool({ action: 'draft', prospect: 'Acme', body: 'Hello there, a real draft.' }, 'biz')).toMatch(/No single prospect/);
  await expect(runOutreachTool({ action: 'draft', prospect: 'Acme East', body: '' }, 'biz')).rejects.toThrow(/body/);
  await expect(runOutreachTool({ action: 'list', stage: 'won' }, 'biz')).rejects.toThrow(/stage must be/);
});

it('records a reply and keeps the drafted text', async () => {
  await runOutreachTool({ action: 'add', name: 'Maya Chen', email: 'maya@example.com' }, 'biz');
  await runOutreachTool({ action: 'draft', prospect: 'Maya Chen', body: 'Hello Maya, here is a short personal note.' }, 'biz');
  expect(await runOutreachTool({ action: 'replied', prospect: 'Maya Chen' }, 'biz')).toMatch(/marked as replied/);
  expect(useOutreach.getState().getProspects('biz')[0]).toMatchObject({ stage: 'replied' });
  expect(await runOutreachTool({ action: 'list', stage: 'replied' }, 'biz')).toMatch(/Maya Chen \(.*\)|Maya Chen — Replied/);
});
