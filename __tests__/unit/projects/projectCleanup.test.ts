import { cleanupProjectRecords } from '../../../src/projects/projectCleanup';
import { useBusinessProfiles } from '../../../src/business/businessProfile';
import { useLeads } from '../../../src/leads/leadStore';
import { useOutreach } from '../../../src/outreach/outreachStore';
import { useSchedule } from '../../../src/schedule/store';
import { useBookPipeline } from '../../../src/writing/bookPipelineStore';
import { useBookRuns } from '../../../src/book/bookRun';
import { useWidgetInstances } from '../../../src/widgets/host/instances';

it('removes one deleted project\'s connected records and keeps another project\'s data', () => {
  useBusinessProfiles.setState({ byProject: { gone: { businessName: 'Gone' }, kept: { businessName: 'Kept' } } } as never);
  useLeads.setState({
    byProject: { gone: [{ id: 'l1' }], kept: [{ id: 'l2' }], device: [{ id: 'l3' }] } as never,
    lastCheckedAt: { gone: 1, kept: 2 },
    searchRuns: { 'gone:clients:books': { id: 'gone:clients:books' }, 'kept:clients:books': { id: 'kept:clients:books' } } as never,
    removed: [],
  });
  useOutreach.setState({ byProject: { gone: [{ id: 'p1' }], kept: [{ id: 'p2' }], device: [{ id: 'p3' }] } as never });
  useSchedule.setState({ tasks: [
    { id: 't1', name: 'Gone leads', kind: 'leads', prompt: 'q', repeat: 'daily', hour: 8, minute: 0, enabled: true, createdAt: 1, lead: { kind: 'clients', projectId: 'gone' } },
    { id: 't2', name: 'Kept leads', kind: 'leads', prompt: 'q', repeat: 'daily', hour: 8, minute: 0, enabled: true, createdAt: 1, lead: { kind: 'clients', projectId: 'kept' } },
    { id: 't3', name: 'Other task', kind: 'prompt', prompt: 'q', repeat: 'daily', hour: 8, minute: 0, enabled: true, createdAt: 1 },
  ] as never });
  useBookPipeline.setState({
    pipelines: { gone: {} as never, kept: {} as never },
    artifacts: { gone: { criticReport: 'gone' } as never, kept: { criticReport: 'kept' } as never },
  } as never);
  useBookRuns.setState({ runs: [
    { id: 'b1', projectId: 'gone', title: 'Gone book', premise: 'x', status: 'ready', stage: 0, unit: 0, chapters: [], texts: {}, createdAt: 1 },
    { id: 'b2', projectId: 'kept', title: 'Kept book', premise: 'x', status: 'ready', stage: 0, unit: 0, chapters: [], texts: {}, createdAt: 1 },
  ] as never });
  useWidgetInstances.setState({ instances: {
    w1: { id: 'w1', widgetId: 'calculator', state: {}, dirty: false, pinned: false, place: 'project:gone', collapsed: false, openedAt: 1, updatedAt: 1 },
    w2: { id: 'w2', widgetId: 'calculator', state: {}, dirty: false, pinned: true, place: 'home', pinnedTo: 'project:gone', collapsed: false, openedAt: 1, updatedAt: 1 },
    w3: { id: 'w3', widgetId: 'calculator', state: {}, dirty: false, pinned: false, place: 'project:kept', collapsed: false, openedAt: 1, updatedAt: 1 },
    w4: { id: 'w4', widgetId: 'calculator', state: {}, dirty: false, pinned: true, place: 'home', collapsed: false, openedAt: 1, updatedAt: 1 },
  } });

  cleanupProjectRecords('gone');

  expect(Object.keys(useBusinessProfiles.getState().byProject)).toEqual(['kept']);
  expect(Object.keys(useLeads.getState().byProject).sort()).toEqual(['device', 'kept']);
  expect(useLeads.getState().lastCheckedAt).toEqual({ kept: 2 });
  expect(Object.keys(useLeads.getState().searchRuns)).toEqual(['kept:clients:books']);
  expect(Object.keys(useOutreach.getState().byProject).sort()).toEqual(['device', 'kept']);
  expect(useSchedule.getState().tasks.map((t) => t.id)).toEqual(['t2', 't3']);
  expect(Object.keys(useBookPipeline.getState().pipelines)).toEqual(['kept']);
  expect(Object.keys(useBookPipeline.getState().artifacts)).toEqual(['kept']);
  expect(useBookRuns.getState().runs.map((r) => r.id)).toEqual(['b2']);
  expect(Object.keys(useWidgetInstances.getState().instances).sort()).toEqual(['w3', 'w4']);
});
