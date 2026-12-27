import {listDestinations, searchEverything} from '../../src/search/searchIndex';
const empty = {conversations: [], projects: [], models: []};
describe('app destination discovery', () => {
  it('includes formerly hidden settings and offline utilities', () => {
    const routes = listDestinations().map(d => d.route);
    for (const id of ['VoiceLab', 'CallSetup', 'BackgroundSettings', 'AssistantAccess', 'SelfCheck', 'DrugReference',
      'CpaPrep', 'Rubric', 'Pins', 'LearningMemory', 'NoiseMeter', 'MetalDetector', 'Pedometer']) expect(routes).toContain(id);
    const keys = listDestinations().map(d => `${d.route}:${JSON.stringify(d.params ?? {})}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('finds the newer screens and Roundtable rooms', () => {
    const routes = listDestinations().map(d => d.route);
    for (const id of ['Jobs', 'MyPractice', 'LookUp', 'DocumentsData', 'CodeWorkspace', 'WidgetStudio', 'GitHub', 'Watchers', 'GameSheets', 'Ontology', 'LiteratureReview', 'People']) expect(routes).toContain(id);
    const interview = searchEverything('mock interview', empty, 20).find(h => h.route === 'Roundtable');
    expect(interview?.params).toEqual({ formatId: 'mock-interview' });
    expect(searchEverything('how to push', empty, 20).some(h => h.route === 'CodeWorkspace')).toBe(true);
    expect(searchEverything('fill a pdf form', empty, 20).some(h => h.route === 'DocumentsData')).toBe(true);
    expect(searchEverything('offline library', empty, 20).some(h => h.route === 'KnowledgeLibrary' && (h.params as { tab?: string })?.tab === 'library')).toBe(true);
    expect(searchEverything('folder helper', empty, 20).some(h => h.route === 'FilesFolders' && (h.params as { tab?: string })?.tab === 'folders')).toBe(true);
    expect(searchEverything('make a widget', empty, 20).some(h => h.route === 'WidgetStudio')).toBe(true);
    expect(routes).not.toContain('HowTo');
    expect(searchEverything('circle to search', empty, 20).some(h => h.route === 'LookUp')).toBe(true);
    expect(searchEverything('invoice', empty, 20).some(h => h.route === 'MyPractice')).toBe(true);
    const ids = searchEverything('review', empty, 50).map(h => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('finds actions by common aliases', () => {
    expect(searchEverything('voice clone', empty, 20).some(h => h.route === 'VoiceLab')).toBe(true);
    expect(searchEverything('magnetometer', empty, 20).some(h => h.route === 'MetalDetector')).toBe(true);
  });
});
