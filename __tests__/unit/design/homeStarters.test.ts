/** HOME-03 starter catalog, search, See all sections and saved favorites/recents. Pure checks without a device. */
import {
  GUIDED_WORKFLOWS,
  buildStarterSections,
  filterGuidedWorkflows,
  isGuidedWorkflowId,
  workflowById,
  type GuidedWorkflowId,
} from '../../../src/design/guidedWorkflows';
import {
  MAX_RECENT_STARTERS,
  pushRecentId,
  sanitizeStarterPrefs,
  toggleFavoriteId,
  uniqueStarterIds,
  useHomeStarters,
} from '../../../src/screens/HomeScreen/homeStarterPrefs';

describe('HOME-03 starter catalog', () => {
  it('uses the short titles, previews and expanded details from the plan', () => {
    expect(GUIDED_WORKFLOWS.map((item) => [item.title, item.preview])).toEqual([
      ['Research', 'Answer with sources'],
      ['Code change', 'Edit and run tests'],
      ['Document', 'Create or revise a file'],
      ['Agent team', 'Draft and review together'],
      ['Bank statement', 'Check the totals in a table'],
    ]);
    expect(workflowById('research').detail).toMatch(/Browsing must be on/);
    expect(workflowById('coding').detail).toMatch(/project folder/);
    expect(workflowById('coding').detail).toMatch(/test command/);
    expect(workflowById('documents').detail).toMatch(/earlier versions/);
    expect(workflowById('agent-team').detail).toMatch(/model and limits/);
    for (const workflow of GUIDED_WORKFLOWS) expect(workflow.icon).toBeTruthy();
  });

  it('searches titles, previews, details and goals without caring about case or outer spaces', () => {
    expect(filterGuidedWorkflows('  SOURCES ').map((item) => item.id)).toEqual(['research']);
    expect(filterGuidedWorkflows('test command').map((item) => item.id)).toEqual(['coding']);
    expect(filterGuidedWorkflows('ocr').map((item) => item.id)).toEqual(['bank-statement']);
    expect(filterGuidedWorkflows('')).toHaveLength(GUIDED_WORKFLOWS.length);
    expect(filterGuidedWorkflows('   ')).toHaveLength(GUIDED_WORKFLOWS.length);
    expect(filterGuidedWorkflows('no such starter')).toEqual([]);
  });

  it('builds See all sections: recent first, then favorites, then every template', () => {
    expect(buildStarterSections([], [])).toEqual([
      { id: 'all', title: 'All templates', items: GUIDED_WORKFLOWS },
    ]);
    const sections = buildStarterSections(['coding', 'research'], ['documents', 'research', 'documents']);
    expect(sections.map((section) => section.id)).toEqual(['recent', 'favorites', 'all']);
    expect(sections[0].items.map((item) => item.id)).toEqual(['documents', 'research']);
    expect(sections[1].items.map((item) => item.id)).toEqual(['research', 'coding']);
    expect(sections[2].items).toHaveLength(GUIDED_WORKFLOWS.length);
  });

  it('replaces the sections with one results list when searching and skips stale saved ids', () => {
    const results = buildStarterSections(['coding'], ['documents'], 'tests');
    expect(results).toEqual([{ id: 'results', title: 'Results', items: [workflowById('coding')] }]);
    const stale = buildStarterSections(['gone' as any], ['missing' as any]);
    expect(stale.map((section) => section.id)).toEqual(['all']);
  });

  it('recognizes only real starter ids', () => {
    expect(isGuidedWorkflowId('research')).toBe(true);
    expect(isGuidedWorkflowId('coding')).toBe(true);
    expect(isGuidedWorkflowId('gone')).toBe(false);
    expect(isGuidedWorkflowId(3)).toBe(false);
    expect(isGuidedWorkflowId(null)).toBe(false);
  });
});

describe('HOME-03 saved favorites and recents', () => {
  it('keeps only real ids once, and drops junk saved values', () => {
    expect(uniqueStarterIds(['research', 'research', 'nope', 7, 'coding'])).toEqual(['research', 'coding']);
    expect(uniqueStarterIds('research')).toEqual([]);
    expect(sanitizeStarterPrefs(null)).toEqual({ favorites: [], recents: [] });
    expect(sanitizeStarterPrefs({ favorites: ['coding', 'x'], recents: ['documents', 'documents', 'x'] }))
      .toEqual({ favorites: ['coding'], recents: ['documents'] });
  });

  it('caps recents at the limit and puts the newest first', () => {
    const many: GuidedWorkflowId[] = ['research', 'coding', 'documents', 'agent-team', 'bank-statement', 'research'];
    expect(pushRecentId(many, 'documents')).toEqual(['documents', 'research', 'coding', 'agent-team', 'bank-statement']);
    expect(pushRecentId([], 'coding')).toEqual(['coding']);
    expect(pushRecentId(['coding'], 'coding')).toEqual(['coding']);
    const allIds: GuidedWorkflowId[] = GUIDED_WORKFLOWS.map((item) => item.id);
    const pushed = allIds.reduce<GuidedWorkflowId[]>((list, id) => pushRecentId(list, id), []);
    expect(pushed).toHaveLength(MAX_RECENT_STARTERS);
    expect(pushed[0]).toBe('bank-statement');
  });

  it('toggles favorites on and off without changing other saved favorites', () => {
    expect(toggleFavoriteId([], 'research')).toEqual(['research']);
    expect(toggleFavoriteId(['research'], 'research')).toEqual([]);
    expect(toggleFavoriteId(['research'], 'coding')).toEqual(['research', 'coding']);
  });

  it('records favorites and recents in the on-device store', () => {
    useHomeStarters.setState({ favorites: [], recents: [] });
    useHomeStarters.getState().toggleFavorite('research');
    useHomeStarters.getState().toggleFavorite('coding');
    useHomeStarters.getState().recordRecent('research');
    useHomeStarters.getState().recordRecent('documents');
    useHomeStarters.getState().recordRecent('research');
    expect(useHomeStarters.getState().favorites).toEqual(['research', 'coding']);
    expect(useHomeStarters.getState().recents).toEqual(['research', 'documents']);
    useHomeStarters.getState().toggleFavorite('research');
    expect(useHomeStarters.getState().favorites).toEqual(['coding']);
    useHomeStarters.setState({ favorites: [], recents: [] });
  });
});
