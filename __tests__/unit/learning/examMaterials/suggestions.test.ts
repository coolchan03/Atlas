/** AI source suggestions: model picks are checked against the verified catalog; no-model and bad answers fall back honestly. */
import { EXAM_SOURCES } from '../../../../src/learning/examMaterials/catalog';
import {
  NO_MODEL_MESSAGE, VERIFY_SUGGESTION_NOTE, suggestExamSources, userDocumentSuggestions, type UserDocument,
} from '../../../../src/learning/examMaterials/suggestions';

const docs: UserDocument[] = [
  { id: 'doc-1', title: 'Calculus notes week 3', projectId: 'p-math', projectName: 'Math study' },
  { id: 'doc-2', title: 'Macroeconomics inflation data', projectId: 'p-econ', projectName: 'Economics' },
  { id: 'doc-3', title: 'Chemistry lab safety', projectId: 'p-chem', projectName: 'Chem lab' },
];

describe('user document suggestions', () => {
  it('matches topic words in titles and project notes and cites the local document', () => {
    const found = userDocumentSuggestions('calculus derivatives', docs);
    expect(found.map((item) => item.id)).toEqual(['doc-doc-1']);
    expect(found[0].kind).toBe('user-document');
    expect(found[0].citation).toBe('Your imported document: Calculus notes week 3 (project: Math study)');
    expect(found[0].projectId).toBe('p-math');
    expect(found[0].verified).toBe(true);
  });

  it('returns nothing for a blank topic or unknown words', () => {
    expect(userDocumentSuggestions('', docs)).toEqual([]);
    expect(userDocumentSuggestions('astrophysics', docs)).toEqual([]);
  });
});

describe('suggestExamSources', () => {
  it('falls back to the curated catalog and own documents with an honest no-model message', async () => {
    const result = await suggestExamSources({ topic: 'calculus', level: 'college', userDocuments: docs, model: null });
    expect(result.usedModel).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    expect(result.message).toBe(NO_MODEL_MESSAGE);
    expect(result.message).toMatch(/downloaded local model/i);
    const catalogSuggestions = result.suggestions.filter((item) => item.kind === 'catalog');
    expect(catalogSuggestions.map((item) => item.catalogId)).toEqual(expect.arrayContaining(['openstax', 'mit-ocw', 'libretexts']));
    for (const item of catalogSuggestions) {
      expect(item.verified).toBe(true);
      expect(item.url).toMatch(/^https:\/\//);
      expect(item.citation).toContain(item.url!);
      expect(item.license).toBeTruthy();
      expect(item.attribution).toBeTruthy();
    }
    expect(result.suggestions.every((item) => item.url ? EXAM_SOURCES.some((source) => source.url === item.url) : true)).toBe(true);
  });

  it('includes matching user documents even when no model is available', async () => {
    const result = await suggestExamSources({ topic: 'inflation data', userDocuments: docs, model: null });
    expect(result.suggestions.some((item) => item.id === 'doc-doc-2')).toBe(true);
    expect(result.suggestions.find((item) => item.id === 'doc-doc-2')?.citation).toContain('Macroeconomics inflation data');
  });

  it('asks for a topic and never calls the model for a blank one', async () => {
    const model = jest.fn();
    const result = await suggestExamSources({ topic: '   ', model });
    expect(model).not.toHaveBeenCalled();
    expect(result.suggestions).toEqual([]);
    expect(result.message).toBe('Type an exam or topic first.');
  });

  it('uses a model pick from the catalog, with a real citation and verify note', async () => {
    const model = jest.fn(async (_system: string, _user: string) => JSON.stringify([
      { id: 'mit-ocw', reason: 'Has calculus problem sets and exams.' },
      { documentId: 'doc-1', reason: 'Your own calculus notes.' },
    ]));
    const result = await suggestExamSources({ topic: 'calculus', level: 'college', userDocuments: docs, model });
    expect(model).toHaveBeenCalledTimes(1);
    const prompt = String(model.mock.calls[0][1]);
    expect(prompt).toContain('Topic or exam: calculus');
    expect(prompt).toContain('Level: College');
    expect(prompt).toContain('id=openstax');
    expect(String(model.mock.calls[0][0])).toMatch(/never invent URLs/i);
    expect(result.usedModel).toBe(true);
    expect(result.fallbackUsed).toBe(false);
    expect(result.rejectedUrls).toEqual([]);
    expect(result.message).toContain('Suggested by your local model');
    expect(result.message).toContain(VERIFY_SUGGESTION_NOTE);
    const mit = result.suggestions.find((item) => item.catalogId === 'mit-ocw');
    expect(mit).toMatchObject({ title: 'MIT OpenCourseWare', url: 'https://ocw.mit.edu/', verified: true });
    expect(mit?.reason).toBe('Has calculus problem sets and exams.');
    expect(mit?.citation).toContain('https://ocw.mit.edu/');
    const docPick = result.suggestions.find((item) => item.id === 'doc-doc-1');
    expect(docPick?.reason).toBe('Your own calculus notes.');
    expect(docPick?.citation).toContain('Calculus notes week 3');
  });

  it('accepts an entry whose URL exactly matches the catalog even without an id', async () => {
    const model = jest.fn(async () => JSON.stringify([{ url: 'https://openstax.org/', reason: 'Open calculus textbook.' }]));
    const result = await suggestExamSources({ topic: 'calculus', model });
    expect(result.suggestions.some((item) => item.catalogId === 'openstax')).toBe(true);
    expect(result.usedModel).toBe(true);
  });

  it('refuses a made-up link and says how many links it refused', async () => {
    const model = jest.fn(async () => JSON.stringify([
      { title: 'Free pirated textbooks', url: 'https://pirate-books.example/calculus', reason: 'Big download.' },
      { id: 'openstax', reason: 'Real open textbook.' },
    ]));
    const result = await suggestExamSources({ topic: 'calculus', model });
    expect(result.rejectedUrls).toEqual(['https://pirate-books.example/calculus']);
    expect(result.suggestions.some((item) => item.url?.includes('pirate-books'))).toBe(false);
    expect(result.suggestions.some((item) => item.catalogId === 'openstax')).toBe(true);
    expect(result.usedModel).toBe(true);
    expect(result.message).toMatch(/Refused 1 link/);
  });

  it('falls back to curated sources when the model only returns an invented link', async () => {
    const model = jest.fn(async () => JSON.stringify([{ title: 'Invented', url: 'https://made-up.example/notes', reason: 'Looks useful.' }]));
    const result = await suggestExamSources({ topic: 'calculus', model });
    expect(result.usedModel).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    expect(result.rejectedUrls).toEqual(['https://made-up.example/notes']);
    expect(result.message).toMatch(/not in the verified open list/);
    expect(result.suggestions.some((item) => item.catalogId === 'openstax')).toBe(true);
    expect(result.suggestions.every((item) => !item.url?.includes('made-up.example'))).toBe(true);
  });

  it('rejects a catalog id paired with a different URL and unknown ids', async () => {
    const model = jest.fn(async () => JSON.stringify([
      { id: 'openstax', url: 'https://openstax.org/books/calculus', reason: 'Mismatch.' },
      { id: 'not-a-real-source', reason: 'Unknown.' },
    ]));
    const result = await suggestExamSources({ topic: 'calculus', model });
    expect(result.rejectedUrls).toEqual(['https://openstax.org/books/calculus']);
    expect(result.usedModel).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    // Only the curated fallback is shown; the mismatched pick and the unknown id add nothing.
    expect(result.suggestions.every((item) => item.reason !== 'Mismatch.' && item.reason !== 'Unknown.')).toBe(true);
  });

  it('falls back when the model reply is not JSON or picks nothing', async () => {
    for (const reply of ['I cannot help with that.', '[]', '```json\n{}\n```']) {
      const model = jest.fn(async () => reply);
      const result = await suggestExamSources({ topic: 'calculus', model });
      expect(result.usedModel).toBe(false);
      expect(result.fallbackUsed).toBe(true);
      expect(result.message).toMatch(/did not pick a source|did not suggest a listed source/i);
      expect(result.suggestions.some((item) => item.catalogId === 'openstax')).toBe(true);
    }
  });

  it('falls back with the error text when the model call fails', async () => {
    const model = jest.fn(async () => { throw new Error('No model loaded'); });
    const result = await suggestExamSources({ topic: 'calculus', model });
    expect(result.usedModel).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    expect(result.message).toContain('No model loaded');
    expect(result.suggestions.some((item) => item.catalogId === 'openstax')).toBe(true);
  });

  it('accepts a URL only when it is in the given catalog, and refuses a non-https URL', async () => {
    const custom = [{ ...EXAM_SOURCES[0], id: 'custom-open', url: 'https://open.example/' }];
    const model = jest.fn(async () => JSON.stringify([{ url: 'https://open.example/', reason: 'Given source.' }, { url: 'http://open.example/', reason: 'Plain http.' }]));
    const result = await suggestExamSources({ topic: 'topic', catalog: custom, model });
    expect(result.suggestions.some((item) => item.catalogId === 'custom-open')).toBe(true);
    expect(result.rejectedUrls).toEqual(['http://open.example/']);
    expect(result.usedModel).toBe(true);
  });
});
