/** Topic -> validated suggestions -> saved materials with citations, and links to existing study screens. */
import { declaredScreenNames } from '../../../../src/platform/screenManifest';
import {
  studyDestinations, suggestExamSources, userDocumentRoute, savedSourceKey, useSavedExamSources,
  type UserDocument,
} from '../../../../src/learning/examMaterials';

const docs: UserDocument[] = [
  { id: 'p-math:9', title: 'Calculus notes week 3', projectId: 'p-math', projectName: 'Math study' },
  { id: 'p-chem:2', title: 'Chemistry lab safety', projectId: 'p-chem', projectName: 'Chem lab' },
];

beforeEach(() => {
  useSavedExamSources.setState({ saved: [] });
});

describe('exam materials flow', () => {
  it('opens only existing screens and routes an imported document to its project knowledge base', () => {
    const declared = new Set(declaredScreenNames());
    for (const link of studyDestinations('p-math')) {
      expect(declared.has(link.screen)).toBe(true);
    }
    const practice = studyDestinations('p-math').find((link) => link.id === 'practice');
    expect(practice).toMatchObject({ screen: 'Practice', params: { projectId: 'p-math' } });
    expect(studyDestinations().find((link) => link.id === 'practice')?.params).toEqual({ projectId: '' });
    expect(userDocumentRoute({ projectId: 'p-math' })).toEqual({ screen: 'KnowledgeBase', params: { projectId: 'p-math' } });
    // One row per existing engine; nothing is duplicated here.
    expect(new Set(studyDestinations().map((link) => link.screen)).size).toBe(studyDestinations().length);
  });

  it('turns a verified model pick and an imported document into saved sources with citations', async () => {
    const model = jest.fn(async () => JSON.stringify([
      { id: 'openstax', reason: 'Open calculus textbook.' },
      { documentId: 'p-math:9', reason: 'Your own calculus notes.' },
      { url: 'https://pirate-books.example/calc', reason: 'Not a real source.' },
    ]));
    const result = await suggestExamSources({ topic: 'calculus', level: 'college', userDocuments: docs, model });
    expect(result.usedModel).toBe(true);
    expect(result.rejectedUrls).toEqual(['https://pirate-books.example/calc']);
    expect(result.suggestions.every((item) => !item.url?.includes('pirate-books'))).toBe(true);

    const openstax = result.suggestions.find((item) => item.catalogId === 'openstax')!;
    const doc = result.suggestions.find((item) => item.id === 'doc-p-math:9')!;
    expect(openstax.citation).toContain('https://openstax.org/');
    expect(openstax.citation).toContain('CC BY 4.0');
    expect(doc.citation).toBe('Your imported document: Calculus notes week 3 (project: Math study)');
    expect(doc.projectId).toBe('p-math');
    expect(userDocumentRoute({ projectId: doc.projectId! }).screen).toBe('KnowledgeBase');

    const store = useSavedExamSources.getState();
    store.save('Calculus', openstax);
    store.save('Calculus', doc);
    expect(useSavedExamSources.getState().saved.map((row) => row.suggestion.id)).toEqual(['doc-p-math:9', 'catalog-openstax']);
    expect(useSavedExamSources.getState().saved[0].key).toBe(savedSourceKey('Calculus', 'doc-p-math:9'));
    expect(useSavedExamSources.getState().saved[1].suggestion.citation).toContain('https://openstax.org/');

    // Saving the same source again for the same topic updates one row.
    store.save('calculus', openstax);
    expect(useSavedExamSources.getState().saved.filter((row) => row.suggestion.id === 'catalog-openstax')).toHaveLength(1);
    expect(useSavedExamSources.getState().saved).toHaveLength(2);

    store.remove(savedSourceKey('Calculus', 'doc-p-math:9'));
    expect(useSavedExamSources.getState().saved.map((row) => row.suggestion.id)).toEqual(['catalog-openstax']);
    store.clearTopic('CALCULUS');
    expect(useSavedExamSources.getState().saved).toEqual([]);
  });

  it('falls back to curated sources and user documents when no local model is present', async () => {
    const result = await suggestExamSources({ topic: 'calculus', userDocuments: docs, model: null });
    expect(result.usedModel).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    expect(result.message).toMatch(/downloaded local model/);
    expect(result.suggestions.some((item) => item.catalogId === 'openstax')).toBe(true);
    expect(result.suggestions.some((item) => item.id === 'doc-p-math:9')).toBe(true);

    const store = useSavedExamSources.getState();
    store.save('calculus', result.suggestions[0]);
    expect(useSavedExamSources.getState().saved[0].suggestion.citation).toBeTruthy();
    expect(useSavedExamSources.getState().saved[0].topic).toBe('calculus');
  });

  it('never saves an empty topic', () => {
    const openstax = { id: 'catalog-openstax', kind: 'catalog' as const, title: 'OpenStax', citation: 'c', reason: 'r', verified: true };
    useSavedExamSources.getState().save('   ', openstax);
    expect(useSavedExamSources.getState().saved).toEqual([]);
  });
});
