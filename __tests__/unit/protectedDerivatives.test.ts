import { stripProtectedDerivatives } from '../../src/atlasTools/backupKeys';
let mockProjects: any[] = [];
jest.mock('../../src/stores/projectStore', () => ({ useProjectStore: { getState: () => ({ projects: mockProjects }) } }));
const useProjectStore = { setState: (s: { projects: any[] }) => { mockProjects = s.projects; } };

const exStore = JSON.stringify({ state: {
  exercises: { a: { id: 'a', projectId: 'secret' }, b: { id: 'b', projectId: 'open' }, c: { id: 'c' } },
  progress: { a: { attempts: 3 }, b: { attempts: 1 } },
}, version: 1 });
const topics = JSON.stringify({ state: { courses: [{ id: 'k1', projectId: 'secret' }, { id: 'k2', projectId: 'open' }, { id: 'k3' }] }, version: 1 });
const profiles = JSON.stringify({ state: { byProject: { secret: { businessName: 'Hidden Ltd' }, sealed: { businessName: 'Sealed Ltd' }, open: { businessName: 'Open Co' } } }, version: 1 });
const leads = JSON.stringify({ state: {
  byProject: { secret: [{ id: 'l1', title: 'Hidden lead' }], sealed: [{ id: 'l2', title: 'Sealed lead' }], open: [{ id: 'l3', title: 'Open lead' }], device: [{ id: 'l4', title: 'Device lead' }] },
  lastCheckedAt: { secret: 1, sealed: 2, open: 3 },
  searchRuns: { 'secret:clients:bookkeeping': { query: 'private bookkeeping' }, 'open:clients:bookkeeping': { query: 'open bookkeeping' } },
}, version: 1 });
const outreach = JSON.stringify({ state: { byProject: { secret: [{ id: 'p1', name: 'Hidden prospect' }], open: [{ id: 'p2', name: 'Open prospect' }], device: [{ id: 'p3', name: 'Device prospect' }] } }, version: 1 });
const schedule = JSON.stringify({ state: { tasks: [
  { id: 't1', kind: 'leads', prompt: 'private query', lead: { kind: 'clients', projectId: 'secret' } },
  { id: 't2', kind: 'leads', prompt: 'open query', lead: { kind: 'clients', projectId: 'open' } },
  { id: 't3', kind: 'prompt', prompt: 'daily note' },
] }, version: 1 });

describe('protected-project derivatives never travel as readable text', () => {
  beforeEach(() => {
    useProjectStore.setState({ projects: [
      { id: 'secret', name: 'Taxes', pinVerifier: 'x' }, { id: 'sealed', name: 'S', protectedBlob: 'b' }, { id: 'open', name: 'Notes' },
    ] } as any);
  });
  it('drops practice questions and their progress that belong to a protected project', () => {
    const out = JSON.parse(stripProtectedDerivatives('atlas-exercises', exStore));
    expect(Object.keys(out.state.exercises).sort()).toEqual(['b', 'c']);
    expect(Object.keys(out.state.progress)).toEqual(['b']);
  });
  it('drops courses made inside a protected project', () => {
    expect(JSON.parse(stripProtectedDerivatives('atlas-topics', topics)).state.courses.map((c: any) => c.id)).toEqual(['k2', 'k3']);
  });
  it('drops Business Profiles that belong to a protected project', () => {
    expect(Object.keys(JSON.parse(stripProtectedDerivatives('atlas-business-profiles', profiles)).state.byProject)).toEqual(['open']);
    useProjectStore.setState({ projects: [{ id: 'open', name: 'Notes' }] } as any);
    expect(stripProtectedDerivatives('atlas-business-profiles', profiles)).toBe(profiles);
  });
  it('drops leads, outreach, lead search runs and scheduled lead checks that belong to a protected project', () => {
    const leadOut = JSON.parse(stripProtectedDerivatives('atlas-leads', leads));
    expect(Object.keys(leadOut.state.byProject).sort()).toEqual(['device', 'open']);
    expect(leadOut.state.lastCheckedAt).toEqual({ open: 3 });
    expect(Object.keys(leadOut.state.searchRuns)).toEqual(['open:clients:bookkeeping']);
    expect(JSON.stringify(leadOut)).not.toMatch(/Hidden lead|Sealed lead|private bookkeeping/);

    const outreachOut = JSON.parse(stripProtectedDerivatives('atlas-outreach', outreach));
    expect(Object.keys(outreachOut.state.byProject).sort()).toEqual(['device', 'open']);
    expect(JSON.stringify(outreachOut)).not.toContain('Hidden prospect');

    const scheduleOut = JSON.parse(stripProtectedDerivatives('atlas-schedule', schedule));
    expect(scheduleOut.state.tasks.map((t: any) => t.id)).toEqual(['t2', 't3']);
    expect(JSON.stringify(scheduleOut)).not.toContain('private query');
  });
  it('leaves other stores and an install with no protected project untouched', () => {
    expect(stripProtectedDerivatives('atlas-notes', exStore)).toBe(exStore);
    useProjectStore.setState({ projects: [{ id: 'open', name: 'Notes' }] } as any);
    expect(stripProtectedDerivatives('atlas-exercises', exStore)).toBe(exStore);
  });
  it('is applied to what sync and backup export', () => {
    useProjectStore.setState({ projects: [{ id: 'secret', name: 'Taxes', pinVerifier: 'x' }] } as any);
    const { shareable } = require('../../src/services/nearbySync/stores');
    expect(Object.keys(JSON.parse(shareable('atlas-exercises', exStore)).state.exercises).sort()).toEqual(['b', 'c']);
  });
});
