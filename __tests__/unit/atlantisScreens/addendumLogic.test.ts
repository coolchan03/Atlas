import { buildCatalog, filterCatalog, groupByCategory, isUsable, KIND_FILTERS, KIND_LABELS, pickByIds } from '../../../src/toolsLibrary/catalog';
import { TOOL_CATEGORIES } from '../../../src/widgets/host/types';
import { memoryLine, modelState, sortModels, speedLine } from '../../../src/modelManager/modelManager';
import { memoryEntries, searchMemory, projectKnowledgeRows } from '../../../src/memoryCenter/memoryCenter';
import { filterTasks, taskCounts } from '../../../src/tasks/taskFilters';
import { recentArtifacts } from '../../../src/screens/HomeScreen/homeSections';
import { projectOverview } from '../../../src/projects/projectWorkspace';

const catalog = buildCatalog({
  widgets: [
    { id: 'calculator', title: 'Calculator', description: 'Sums with keys', icon: 'hash', category: 'finance', kind: 'widget' },
    { id: 'app:Database', title: 'Database browser', description: 'SQLite tables', icon: 'database', category: 'files', kind: 'utility', unavailable: () => 'Needs the Windows app' },
  ],
  agentTools: [{ id: 'web_search', displayName: 'Web search', description: 'Search the web', icon: 'globe' }, { id: 'secret', displayName: 'Hidden', description: '', icon: 'x', hidden: true }],
  skills: [{ name: 'Budgeting', description: 'Make a budget', enabled: false }],
  agents: [{ id: 'atlas', name: 'Atlas', description: 'Offline help' }],
});

describe('Tools library catalog', () => {
  it('keeps the four kinds apart and leaves hidden agent tools out', () => {
    expect(catalog.map((i) => i.kind)).toEqual(['widget', 'utility', 'background', 'skill', 'agent']);
    expect(catalog.find((i) => i.id === 'tool:secret')).toBeUndefined();
    expect(catalog.find((i) => i.id === 'app:Database')?.unavailable).toBe('Needs the Windows app');
    expect(catalog.find((i) => i.kind === 'skill')?.unavailable).toMatch(/Switched off/);
    expect(catalog.filter(isUsable).map((i) => i.id)).toEqual(['calculator', 'app:Database']);
  });
  it('searches every word and filters by kind', () => {
    expect(filterCatalog(catalog, { query: 'sqlite tables' }).map((i) => i.id)).toEqual(['app:Database']);
    expect(filterCatalog(catalog, { kind: 'agent' }).map((i) => i.id)).toEqual(['agent:atlas']);
    expect(filterCatalog(catalog, { kind: 'mini-app' }).map((i) => i.id)).toEqual(['calculator', 'app:Database']);
    expect(filterCatalog(catalog, { kind: 'background' }).map((i) => i.id)).toEqual(['tool:web_search']);
    expect(filterCatalog(catalog, { query: 'nothing like this' })).toEqual([]);
  });
  it('labels Mini Apps, AI Tools, Skills and Agents with one set of filters', () => {
    expect(KIND_LABELS.widget).toBe('Mini App');
    expect(KIND_LABELS.utility).toBe('Mini App');
    expect(KIND_LABELS.background).toBe('AI Tool');
    expect(KIND_FILTERS.map((f) => `${f.id}:${f.label}`)).toEqual(['all:All', 'mini-app:Mini Apps', 'background:AI Tools', 'skill:Skills', 'agent:Agents']);
  });
  it('orders favorites as kept and groups only usable items by category', () => {
    expect(pickByIds(catalog, ['app:Database', 'gone', 'calculator']).map((i) => i.id)).toEqual(['app:Database', 'calculator']);
    expect(groupByCategory(catalog, TOOL_CATEGORIES).map((g) => g.id)).toEqual(['finance', 'files']);
  });
});

describe('Model manager', () => {
  const ctx = { activeId: 'b', loadedId: 'a', loading: false };
  it('names each model state and lists the loaded one first', () => {
    expect(modelState('a', ctx)).toBe('loaded');
    expect(modelState('b', ctx)).toBe('selected');
    expect(modelState('b', { ...ctx, loading: true })).toBe('loading');
    expect(modelState('c', ctx)).toBe('installed');
    const models = [{ id: 'c', name: 'C', fileSize: 1 }, { id: 'b', name: 'B', fileSize: 1 }, { id: 'a', name: 'Z', fileSize: 1 }];
    expect(sortModels(models, ctx).map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });
  it('reads memory and speed plainly', () => {
    const fmt = (n: number) => `${n}B`;
    expect(memoryLine(null, fmt)).toMatch(/not available/);
    expect(memoryLine({ memoryUsed: 50, memoryTotal: 100, estimatedModelMemory: 20 }, fmt)).toBe('50B of 100B in use (50%), about 20B of it for models.');
    expect(speedLine(null)).toBeNull();
    expect(speedLine({ lastTokensPerSecond: 12.34, lastTimeToFirstToken: 0.5 })).toMatch(/12\.3 tokens a second/);
  });
});

describe('Memory and knowledge', () => {
  const entries = memoryEntries({
    memories: ['Likes tea'],
    agents: [{ id: 'chef', name: 'Chef', memories: ['No peanuts'] }],
    pins: [{ id: 'p1', text: 'Flight at 9', conversationId: 'c1', conversationTitle: 'Trip' }],
  });
  it('names the source of every entry', () => {
    expect(entries.map((e) => e.from)).toEqual(['You asked to remember this', 'Remembered by Chef', 'Pinned from Trip']);
    expect(entries[2].key).toBe('pin-p1');
  });
  it('searches text and source together', () => {
    expect(searchMemory(entries, 'chef').map((e) => e.text)).toEqual(['No peanuts']);
    expect(searchMemory(entries, '')).toHaveLength(3);
  });
  it('lists locked projects without their contents', () => {
    expect(projectKnowledgeRows([{ id: 'a', name: 'A', pinVerifier: 'x' }, { id: 'b', name: 'B' }, { id: 'g', name: 'G', githubFolder: true }]))
      .toEqual([{ id: 'a', name: 'A', locked: true }, { id: 'b', name: 'B', locked: false }]);
  });
});

describe('Task Center filters', () => {
  const tasks = [{ status: 'running' }, { status: 'queued' }, { status: 'done' }, { status: 'failed' }, { status: 'interrupted' }] as any[];
  it('counts each tab and puts interrupted work with failures', () => {
    expect(taskCounts(tasks)).toEqual({ all: 5, active: 1, queued: 1, done: 1, failed: 2 });
    expect(filterTasks(tasks, 'failed').map((t) => t.status)).toEqual(['failed', 'interrupted']);
  });
});

describe('Home and project launchpad data', () => {
  it('shows the newest artifacts and none from a locked project', () => {
    const a = (id: string, at: number, projectId?: string) => ({ id, source: projectId ? { projectId } : undefined, revisions: [{ createdAt: at }] });
    expect(recentArtifacts([a('old', 1), a('new', 3), a('locked', 9, 'p')], new Set(['p'])).map((x) => x.id)).toEqual(['new', 'old']);
  });
  it('counts a project\'s chats, artifacts and its own running tasks', () => {
    const tiles = projectOverview('p', {
      conversations: [{ projectId: 'p' }, { projectId: 'q' }],
      artifacts: [{ source: { projectId: 'p' } }, {}],
      tasks: [{ status: 'running', link: { params: { projectId: 'p' } } }, { status: 'done', link: { params: { projectId: 'p' } } }, { status: 'running' }],
    });
    expect(Object.fromEntries(tiles.map((t) => [t.id, t.value]))).toEqual({ chats: '1', artifacts: '1', tasks: '1', knowledge: 'Open' });
  });
});

describe('project scoping', () => {
  it('keeps only the tasks linked to one project', () => {
    const { tasksForProject } = require('../../../src/tasks/taskFilters');
    const tasks = [{ id: 'a', link: { params: { projectId: 'p1' } } }, { id: 'b', link: { params: { projectId: 'p2' } } }, { id: 'c' }];
    expect(tasksForProject(tasks, 'p1').map((t: any) => t.id)).toEqual(['a']);
  });
  it('opens statement import through the accountant job, which asks for the company and account first', () => {
    const { projectLayout } = require('../../../src/projects/projectWorkspace');
    const books = projectLayout('business').tools.find((t: any) => t.id === 'books');
    expect(books).toMatchObject({ route: 'Workflows', params: { job: 'accountant' } });
  });
});
