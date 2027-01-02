/**
 * Connected user expectations across features: a tool call saves data, a screen reader and a due list see it; bad input
 * is refused before any store changes; and a locked protected project blocks its scheduled lead check.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { installNativeBoundary({ fs: true }); });

const rejected = async (work: Promise<unknown>): Promise<string> => {
  try { await work; return ''; } catch (error) { return (error as Error).message; }
};

it('keeps a planned post from practice in the due list and in what a screen reader sees, including approvals', async () => {
  const { runPracticeTool } = require('../../../src/practice/practiceTool');
  const { usePractice } = require('../../../src/practice/practiceStore');
  const { useApprovalQueue } = require('../../../src/services/approvals/approvalQueue');
  const { readScreenRecords } = require('../../../src/connect/appTools');
  require('../../../src/connect/screenRecords');
  usePractice.setState({ clients: [], records: [] });
  useApprovalQueue.setState({ items: [] });

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const iso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  expect(await runPracticeTool({ action: 'plan', what: 'Spring promo post', date: iso, kind: 'post' }))
    .toContain('Saved "Spring promo post" in the business calendar');
  expect(await runPracticeTool({ action: 'plan', what: 'Send rent receipt', date: iso, kind: 'task' }))
    .toContain('Saved "Send rent receipt" in the business calendar');
  const due = await runPracticeTool({ action: 'due' });
  expect(due).toContain('Spring promo post');
  expect(due).toContain('Send rent receipt');
  expect(usePractice.getState().records?.map((r: { title: string }) => r.title).sort()).toEqual(['Send rent receipt', 'Spring promo post']);

  useApprovalQueue.getState().add('Reply to Sam', 'Thursday works for me.');
  await new Promise((resolve) => setTimeout(resolve, 0));
  const practice = await readScreenRecords({ screen: 'My practice' });
  expect(practice).toContain('Spring promo post');
  expect(practice).toContain('Send rent receipt');
  const approvals = await readScreenRecords({ screen: 'Approvals' });
  expect(approvals).toMatch(/Reply to Sam[\s\S]*Thursday works/);
});

it('refuses invalid dates, minutes and required fields before any connected store changes', async () => {
  const { runCrmTool } = require('../../../src/crm/crmTool');
  const { useContacts } = require('../../../src/crm/contactStore');
  const { runPracticeTool } = require('../../../src/practice/practiceTool');
  const { usePractice } = require('../../../src/practice/practiceStore');
  const { runJobTool } = require('../../../src/jobs/jobTool');
  const { useJobs } = require('../../../src/jobs/jobStore');
  const { runBusinessTool } = require('../../../src/services/tools/businessTools');
  useContacts.setState({ contacts: [] });
  usePractice.setState({ clients: [], records: [] });
  useJobs.setState({ jobs: [] });

  expect(await rejected(runCrmTool({ action: 'add', name: 'Ada Cole', next_date: '2026-02-30' }))).toMatch(/YYYY-MM-DD/);
  expect(useContacts.getState().contacts).toEqual([]);

  expect(await rejected(runPracticeTool({ action: 'plan', what: 'Post', date: '2026-02-30', kind: 'post' }))).toMatch(/YYYY-MM-DD/);
  expect(usePractice.getState().records).toEqual([]);
  expect(await runPracticeTool({ action: 'add', client: 'Lakeside Diner', what: 'Bookkeeping' })).toContain('Saved Lakeside Diner');
  expect(await rejected(runPracticeTool({ action: 'time', client: 'Lakeside', minutes: -5, what: 'Reconcile' }))).toMatch(/minutes/);
  expect(await rejected(runPracticeTool({ action: 'deadline', client: 'Lakeside', date: '2026-03-02' }))).toMatch(/what/);
  expect(usePractice.getState().clients[0].hours).toEqual([]);
  expect(usePractice.getState().clients[0].deadlines).toEqual([]);

  await runJobTool({ action: 'add', posting: 'Staff Accountant at Lakeside Health' });
  const copy = await rejected(runJobTool({ action: 'stage', job: 'Lakeside', stage: 'applied' }));
  expect(copy).toContain('auto_apply');
  expect(copy).not.toContain('does not submit applications by itself');
  expect(useJobs.getState().jobs[0].stage).not.toBe('applied');

  expect(await rejected(Promise.resolve().then(() => runBusinessTool('business_playbook', { action: 'social_calendar', start_date: '2026-02-30', platform: 'linkedin' })))).toMatch(/YYYY-MM-DD/);
});

it('does not run a scheduled lead check for a locked protected project or search with its saved profile', async () => {
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useLeads } = require('../../../src/leads/leadStore');
  const { useSchedule } = require('../../../src/schedule/store');
  const { runTask } = require('../../../src/schedule/runner');
  useProjectStore.setState({ projects: [
    { id: 'secret-biz', name: 'Hidden business', description: '', systemPrompt: '', kind: 'business', pinVerifier: 'hash', protectedBlob: 'sealed', createdAt: '', updatedAt: '' },
  ] as never });
  useLeads.setState({
    byProject: { 'secret-biz': [{ id: 'l1', title: 'Existing private lead' }] } as never,
    lastCheckedAt: {}, searchRuns: {}, removed: [],
  });
  useSchedule.setState({ tasks: [] });
  useSchedule.getState().add({
    name: 'Daily client leads', kind: 'leads', prompt: 'bookkeeping', repeat: 'daily', hour: 8, minute: 0,
    lead: { kind: 'clients', projectId: 'secret-biz' },
  });
  const id = useSchedule.getState().tasks[0].id;
  const fetchMock = jest.fn();
  (global as unknown as { fetch: unknown }).fetch = fetchMock;

  expect(await runTask(id)).toMatch(/unlock this project/i);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(useLeads.getState().leads('secret-biz')).toEqual([expect.objectContaining({ id: 'l1' })]);
  expect(useLeads.getState().searchRuns).toEqual({});
});

it('keeps a deleted project\'s connected records through Undo and removes them when the undo window ends', async () => {
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useBusinessProfiles } = require('../../../src/business/businessProfile');
  const { useLeads } = require('../../../src/leads/leadStore');
  const { useOutreach } = require('../../../src/outreach/outreachStore');
  const { useSchedule } = require('../../../src/schedule/store');
  const { useBookPipeline } = require('../../../src/writing/bookPipelineStore');
  const { useBookRuns } = require('../../../src/book/bookRun');
  const { deleteProjectWithUndo, undoDeleteProject, settleProjectDelete } = require('../../../src/projects/undoProjectDelete');
  const { ragService } = require('../../../src/services/rag');
  jest.spyOn(ragService, 'deleteProjectDocuments').mockResolvedValue(undefined);

  useProjectStore.setState({ projects: [] });
  const gone = useProjectStore.getState().createProject({ name: 'Studio', description: '', systemPrompt: '', kind: 'business' } as never);
  const kept = useProjectStore.getState().createProject({ name: 'Other', description: '', systemPrompt: '', kind: 'business' } as never);
  useBusinessProfiles.setState({ byProject: { [gone.id]: { businessName: 'Gone' }, [kept.id]: { businessName: 'Kept' } } } as never);
  useLeads.setState({
    byProject: { [gone.id]: [{ id: 'l1' }], [kept.id]: [{ id: 'l2' }], device: [{ id: 'l3' }] } as never,
    lastCheckedAt: { [gone.id]: 1, [kept.id]: 2 },
    searchRuns: { [`${gone.id}:clients:q`]: {}, [`${kept.id}:clients:q`]: {} } as never,
    removed: [],
  });
  useOutreach.setState({ byProject: { [gone.id]: [{ id: 'p1' }], [kept.id]: [{ id: 'p2' }] } } as never);
  useSchedule.setState({ tasks: [] });
  useSchedule.getState().add({ name: 'Gone leads', kind: 'leads', prompt: 'q', repeat: 'daily', hour: 8, minute: 0, lead: { kind: 'clients', projectId: gone.id } });
  useSchedule.getState().add({ name: 'Kept leads', kind: 'leads', prompt: 'q', repeat: 'daily', hour: 8, minute: 0, lead: { kind: 'clients', projectId: kept.id } });
  useBookPipeline.getState().recordArtifacts(gone.id, { criticReport: 'gone' } as never);
  useBookPipeline.getState().recordArtifacts(kept.id, { criticReport: 'kept' } as never);
  useBookRuns.setState({ runs: [
    { id: 'b1', projectId: gone.id, title: 'Gone book', premise: 'x', status: 'ready', stage: 0, unit: 0, chapters: [], texts: {}, createdAt: 1 },
    { id: 'b2', projectId: kept.id, title: 'Kept book', premise: 'x', status: 'ready', stage: 0, unit: 0, chapters: [], texts: {}, createdAt: 1 },
  ] } as never);

  deleteProjectWithUndo(gone.id);
  expect(useProjectStore.getState().getProject(gone.id)).toBeUndefined();
  expect(useLeads.getState().leads(gone.id)).toHaveLength(1);
  expect(useBusinessProfiles.getState().byProject[gone.id]).toBeTruthy();

  undoDeleteProject();
  expect(useProjectStore.getState().getProject(gone.id)).toBeTruthy();
  expect(useLeads.getState().leads(gone.id)).toHaveLength(1);
  expect(useOutreach.getState().getProspects(gone.id)).toHaveLength(1);

  deleteProjectWithUndo(gone.id);
  settleProjectDelete();
  expect(useProjectStore.getState().getProject(gone.id)).toBeUndefined();
  expect(useBusinessProfiles.getState().byProject[gone.id]).toBeUndefined();
  expect(useLeads.getState().leads(gone.id)).toEqual([]);
  expect(useLeads.getState().lastCheckedAt[gone.id]).toBeUndefined();
  expect(Object.keys(useLeads.getState().searchRuns)).toEqual([`${kept.id}:clients:q`]);
  expect(useOutreach.getState().getProspects(gone.id)).toEqual([]);
  expect(useSchedule.getState().tasks.map((t: { lead?: { projectId?: string } }) => t.lead?.projectId)).toEqual([kept.id]);
  expect(useBookPipeline.getState().artifacts[gone.id]).toBeUndefined();
  expect(useBookRuns.getState().runs.map((r: { id: string }) => r.id)).toEqual(['b2']);
  expect(useBusinessProfiles.getState().byProject[kept.id]).toBeTruthy();
  expect(useLeads.getState().leads(kept.id)).toHaveLength(1);
  expect(useOutreach.getState().getProspects(kept.id)).toHaveLength(1);
});
