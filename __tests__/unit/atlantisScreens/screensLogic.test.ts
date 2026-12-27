import { ATLAS_SECTIONS, MOVED_TO_TOOLS, atlasRoutes, atlasSectionsFor, librarySummary } from '../../../src/agents/atlasWorkspace';
import { directorySections, capabilitySummary } from '../../../src/agents/agentDirectory';
import {
  HOME_SECTIONS, arrangeHomeSections, setHomeSectionShown, moveHomeSection, recentProjects, unfinishedTasks, homeAgents,
} from '../../../src/screens/HomeScreen/homeSections';
import { focusFor, projectLayout } from '../../../src/projects/projectWorkspace';

describe('Atlas workspace', () => {
  it('keeps emergency first and never lists a tool moved to the general library', () => {
    expect(ATLAS_SECTIONS[0].entries[0]).toMatchObject({ route: 'Emergency' });
    for (const r of MOVED_TO_TOOLS) expect(atlasRoutes()).not.toContain(r);
    expect(atlasRoutes()).toContain('OfflineLibrary');
  });
  it('drops the compass without a sensor and sections that end up empty', () => {
    const noCompass = atlasSectionsFor({ hasCompass: false }).flatMap((s) => s.entries.map((e) => e.route));
    expect(noCompass).not.toContain('Compass');
    expect(atlasSectionsFor({ hasCompass: true }, (r) => r === 'Emergency').map((s) => s.id)).toEqual(['emergency']);
  });
  it('describes the offline library plainly', () => {
    expect(librarySummary([])).toMatch(/Nothing downloaded/);
    expect(librarySummary([{ enabled: false }])).toMatch(/none switched on/);
    expect(librarySummary([{ enabled: true }, { enabled: false }])).toBe('1 of 2 ready to search offline.');
  });
});

describe('agent directory', () => {
  const a = (id: string, name: string, extra: object = {}) => ({ id, name, description: `${name} helps`, systemPrompt: '', ...extra }) as any;
  it('keeps Atlas out of the lists and filters by name or description', () => {
    const agents = [a('atlas', 'Atlas'), a('w', 'Writer'), a('c', 'Coder')];
    const all = directorySections(agents).flatMap((s) => s.agents.map((x) => x.id));
    expect(all).not.toContain('atlas');
    expect(directorySections(agents, 'writ').flatMap((s) => s.agents.map((x) => x.id))).toEqual(['w']);
    expect(directorySections(agents, 'zzz')).toEqual([]);
  });
  it('summarises capabilities in a line', () => {
    expect(capabilitySummary({ usesChatSettings: true, shown: [], more: [] } as any)).toBe('Uses your chat tool settings');
    expect(capabilitySummary({ usesChatSettings: false, shown: [], more: [] } as any)).toBe('Talks only, no tools');
  });
});

describe('home layout', () => {
  it('starts from the default order and remembers moves and hidden sections', () => {
    expect(arrangeHomeSections()).toEqual(HOME_SECTIONS.map((s) => s.id));
    const hidden = setHomeSectionShown({}, 'tools', false);
    expect(arrangeHomeSections(hidden)).not.toContain('tools');
    const moved = moveHomeSection({}, 'tasks', -1);
    const order = arrangeHomeSections(moved);
    expect(order.indexOf('tasks')).toBeLessThan(order.indexOf('chats'));
  });
  it('adds sections new in an update after their default neighbour', () => {
    const order = arrangeHomeSections({ order: ['models', 'chats'] });
    expect(order.slice(0, 3)).toEqual(['models', 'chats', 'tasks']);
    expect(order).toHaveLength(HOME_SECTIONS.length);
  });
  it('lists recent projects by their latest chat and skips GitHub folders', () => {
    const projects = [
      { id: 'a', name: 'A', updatedAt: '2026-01-01' }, { id: 'b', name: 'B', updatedAt: '2026-01-02' },
      { id: 'g', name: 'G', updatedAt: '2026-02-01', githubFolder: true },
    ];
    const chats = [{ projectId: 'a', updatedAt: '2026-03-01' }];
    expect(recentProjects(projects as any, chats as any).map((p: any) => p.id)).toEqual(['a', 'b']);
  });
  it('shows running work before queued and failed, and nothing finished', () => {
    const t = (id: string, status: string) => ({ id, status, updatedAt: 1 });
    expect(unfinishedTasks([t('d', 'done'), t('f', 'failed'), t('q', 'queued'), t('r', 'running')]).map((x) => x.id)).toEqual(['r', 'q', 'f']);
  });
  it('puts the active agent first and Atlas last', () => {
    const agents = [{ id: 'atlas', name: 'Atlas' }, { id: 'b', name: 'Bee' }, { id: 'a', name: 'Ant' }, { id: 'z', name: 'Zed' }];
    expect(homeAgents(agents, { activeId: 'z', isListed: () => true }).map((x) => x.id)).toEqual(['z', 'a', 'b', 'atlas']);
  });
});

describe('project workspaces', () => {
  it('maps each kind to one of four presentations of the same project', () => {
    expect(focusFor('accounting')).toBe('business');
    expect(focusFor('coding')).toBe('coding');
    expect(focusFor('school')).toBe('learning');
    expect(focusFor('general')).toBe('general');
  });
  it('leads business with its tools and general with its conversations, and keeps every panel reachable', () => {
    expect(projectLayout('business').primary.slice(0, 2)).toEqual(['overview', 'tools']);
    expect(projectLayout('general').primary.slice(0, 3)).toEqual(['overview', 'starts', 'conversations']);
    for (const kind of ['business', 'coding', 'school', 'general'] as const) {
      const l = projectLayout(kind);
      const all = [...l.primary, ...l.secondary];
      expect(new Set(all).size).toBe(all.length);
      for (const p of ['overview', 'widgets', 'conversations', 'folders', 'snapshots', 'pinned', 'actions']) expect(all).toContain(p);
    }
  });
  it('gives coding projects a coding chat action and learning projects no empty tools row', () => {
    expect(projectLayout('coding').tools.find((t) => t.action === 'coding-chat')).toBeTruthy();
    expect([...projectLayout('school').primary, ...projectLayout('school').secondary]).not.toContain('tools');
  });
  it('shows the project actions up front on a writing project so a book can be started there', () => {
    const writing = projectLayout('writing');
    expect(writing.primary).toContain('actions');
    expect(writing.secondary).not.toContain('actions');
  });
});
