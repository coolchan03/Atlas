import { searchEverything, type SearchData } from '../../src/search/searchIndex';

const data: SearchData = {
  conversations: [
    { id: 'c1', title: 'Trip to Madrid', messages: [{ role: 'user', content: 'Plan three days in Madrid' }, { role: 'assistant', content: 'Day 1: the Prado museum' }] },
    { id: 'c2', title: 'Recipes', messages: [{ role: 'user', content: 'How long do I bake sourdough?' }] },
    { id: 'c3', title: 'Secret madrid plans', messages: [{ role: 'user', content: 'madrid' }], pinVerifier: 'x' },
    { id: 'c4', title: 'Temporary madrid chat', messages: [{ role: 'user', content: 'madrid' }], isPrivate: true },
  ],
  projects: [
    { id: 'p1', name: 'Chemistry', description: 'Notes for the exam' },
    { id: 'spanish-learning', name: 'Learn a language', description: 'Lessons', course: 'language' },
  ],
  models: [{ id: 'm1', name: 'Qwen 3.5 4B Q4_0' }],
};

describe('search everything', () => {
  it('finds settings pages by the words people use for them', () => {
    expect(searchEverything('dark mode', data)[0]).toMatchObject({ kind: 'screen', route: 'Appearance' });
    expect(searchEverything('delete files', data).map((h) => h.route)).toContain('StorageSettings');
    expect(searchEverything('pin', data).map((h) => h.route)).toContain('SecuritySettings');
    expect(searchEverything('threads', data).map((h) => h.route)).toContain('ModelSettings');
    expect(searchEverything('sync conflicts', data).find((h) => h.title === 'Sync conflicts')).toMatchObject({ route: 'SyncConflict' });
    expect(searchEverything('keep both', data).find((h) => h.title === 'Sync conflicts')).toMatchObject({ route: 'SyncConflict' });
  });

  it('finds chats by title or by what was said, with the words around the match, and skips locked chats', () => {
    const hits = searchEverything('madrid', data).filter((h) => h.kind === 'chat');
    expect(hits.map((h) => h.id)).toEqual(['c1']);
    const said = searchEverything('sourdough', data).find((h) => h.kind === 'chat')!;
    expect(said.id).toBe('c2');
    expect(said.detail).toMatch(/sourdough/);
    expect(said.params).toEqual({ conversationId: 'c2', find: 'sourdough' });
  });

  it('finds projects and models, never the hidden course project, and ignores very short queries', () => {
    expect(searchEverything('chem', data).find((h) => h.kind === 'project')?.route).toBe('ProjectDetail');
    expect(searchEverything('learn a language', data).some((h) => h.kind === 'project')).toBe(false);
    expect(searchEverything('qwen', data).find((h) => h.kind === 'model')?.params).toEqual({ modelId: 'm1' });
    expect(searchEverything('m', data)).toEqual([]);
    expect(searchEverything('  ', data)).toEqual([]);
  });

  it('puts a title match ahead of a keyword match, and ignores accents and capitals', () => {
    expect(searchEverything('APPEARANCE', data)[0].route).toBe('Appearance');
    expect(searchEverything('cafe', { ...data, conversations: [{ id: 'c9', title: 'Café plans', messages: [] }] }).some((h) => h.id === 'c9')).toBe(true);
  });

  it('finds the statistics and regression mini app by title and common data terms', () => {
    const routes = searchEverything('statistics', data, 20).map((h) => h.route);
    expect(routes).toContain('HypothesisLab');
    for (const query of ['regression', 'OLS', 'scatter', 'data analysis', 'csv', 'xlsx']) {
      expect(searchEverything(query, data, 20).some((h) => h.route === 'HypothesisLab')).toBe(true);
    }
  });
});

describe('studio hub search entry', () => {
  it('finds the hub by its working tools and not by removed placeholder features', () => {
    expect(searchEverything('studio', data, 20).some((h) => h.route === 'PowerHub')).toBe(true);
    expect(searchEverything('shared spaces', data, 20).some((h) => h.route === 'PowerHub')).toBe(true);
    expect(searchEverything('swarm', data, 20).some((h) => h.route === 'PowerHub')).toBe(false);
  });
});

describe('private chats stay out of search (audit P1)', () => {
  it('excludes in-memory private chats and PIN chats', () => {
    const ids = searchEverything('madrid', data).map((h: any) => h.id);
    expect(ids).toContain('c1');
    expect(ids).not.toContain('c3');
    expect(ids).not.toContain('c4');
  });
});

describe('protected projects (audit P1)', () => {
  it('match by name only and show no description', () => {
    const d = { ...data, projects: [{ id: 'sec', name: 'Taxes', description: 'madrid secret plan', pinVerifier: 'x' }] };
    expect(searchEverything('madrid', d as any).filter((h: any) => h.kind === 'project')).toHaveLength(0);
    const byName = searchEverything('taxes', d as any).find((h: any) => h.kind === 'project') as any;
    expect(byName.detail).toBeUndefined();
  });
});
