import { quickAnswer, usableSources, citedSources, quickPrompt } from '../../../src/quick/quickAnswer';

const results = [
  { title: 'A', snippet: 'Sole proprietors file Schedule C.', url: 'https://irs.gov/a' },
  { title: 'A again', snippet: 'dup', url: 'https://irs.gov/a' },
  { title: 'No link', snippet: 'x' },
  { title: 'B', snippet: 'An LLC can choose how it is taxed.', url: 'https://sba.gov/b' },
];

describe('quick answer', () => {
  it('keeps linked, unique sources and numbers them in the prompt', () => {
    const s = usableSources(results);
    expect(s.map((x) => x.url)).toEqual(['https://irs.gov/a', 'https://sba.gov/b']);
    expect(quickPrompt('q', s)).toContain('[2] B');
  });

  it('answers from the search and lists only cited sources', async () => {
    const r = await quickAnswer('What form does a sole proprietor file?', { search: async () => results, ask: async () => 'They file Schedule C with their return [1].' });
    expect(citedSources(r.answer, r.sources).map((s) => s.url)).toEqual(['https://irs.gov/a']);
  });

  it('says plainly when the search finds nothing', async () => {
    await expect(quickAnswer('x', { search: async () => [], ask: async () => '' })).rejects.toThrow('found nothing');
  });
});
