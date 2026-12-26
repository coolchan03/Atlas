/** Exam materials catalog: honest licenses, real https links and offline filtering. */
import {
  EXAM_SOURCES, EXAM_SOURCE_TYPES, LICENSE_WARNING, SOURCE_KIND_LABEL, normalizeSourceUrl, sourceForUrl, sourceSubjects,
} from '../../../../src/learning/examMaterials/catalog';
import { filterSources, searchWords, sourceMatchScore, sourcesForTopic } from '../../../../src/learning/examMaterials/search';

describe('open study source catalog', () => {
  it('lists unique, real https sources and names each license and credit', () => {
    expect(EXAM_SOURCES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(EXAM_SOURCES.map((source) => source.id)).size).toBe(EXAM_SOURCES.length);
    for (const source of EXAM_SOURCES) {
      expect(source.url.startsWith('https://')).toBe(true);
      expect(new URL(source.url).protocol).toBe('https:');
      expect(source.title.trim().length).toBeGreaterThan(2);
      expect(source.organization.trim().length).toBeGreaterThan(2);
      expect(source.license.trim().length).toBeGreaterThan(10);
      expect(source.attribution.trim().length).toBeGreaterThan(10);
      expect(source.termsNote.trim().length).toBeGreaterThan(10);
      expect(source.subjects.length).toBeGreaterThan(0);
      expect(source.levels.length).toBeGreaterThan(0);
      expect(Object.keys(SOURCE_KIND_LABEL)).toContain(source.kind);
      expect(source.description.length).toBeGreaterThan(15);
    }
  });

  it('does not call free-to-view copyrighted material openly licensed', () => {
    const khan = EXAM_SOURCES.find((source) => source.id === 'khan-academy');
    expect(khan?.openLicense).toBe(false);
    expect(khan?.license).toMatch(/not openly licensed/i);
    expect(khan?.termsNote).toMatch(/Free access, not open license/i);
    expect(EXAM_SOURCES.filter((source) => !source.openLicense).map((source) => source.id)).toEqual(['khan-academy']);
  });

  it('names the real license families for the main open sources', () => {
    const byId = new Map(EXAM_SOURCES.map((source) => [source.id, source]));
    expect(byId.get('openstax')?.license).toMatch(/CC BY 4\.0/);
    expect(byId.get('mit-ocw')?.license).toMatch(/CC BY-NC-SA 4\.0/);
    expect(byId.get('wikipedia')?.license).toMatch(/CC BY-SA 4\.0/);
    expect(byId.get('project-gutenberg')?.license).toMatch(/Public domain/i);
    expect(byId.get('nasa')?.license).toMatch(/Public domain/i);
    expect(byId.get('bls')?.license).toMatch(/Public domain/i);
    expect(byId.get('libretexts')?.license).toMatch(/vary by book/i);
    expect(byId.get('libretexts')?.openLicense).toBe(true);
    expect(byId.get('phet')?.license).toMatch(/CC BY 4\.0/);
  });

  it('warns the person to re-check licenses and never promises downloads', () => {
    expect(LICENSE_WARNING).toMatch(/read the license/i);
    expect(LICENSE_WARNING).toMatch(/does not download or scrape/i);
    for (const source of EXAM_SOURCES) {
      expect(source.url).not.toMatch(/quizlet|coursehero|libgen|z-lib|scribd/i);
    }
  });

  it('matches a URL only when it is an exact https address in the catalog', () => {
    expect(sourceForUrl('https://openstax.org/')?.id).toBe('openstax');
    expect(sourceForUrl('https://openstax.org')?.id).toBe('openstax');
    expect(sourceForUrl('http://openstax.org/')).toBeUndefined();
    expect(sourceForUrl('https://openstax.org/books/calculus')).toBeUndefined();
    expect(sourceForUrl('https://pirate-books.example/calc')).toBeUndefined();
    expect(sourceForUrl('not a url')).toBeUndefined();
    expect(normalizeSourceUrl('https://OpenStax.org/#top')).toBe('https://openstax.org');
    expect(normalizeSourceUrl('ftp://openstax.org')).toBeNull();
  });

  it('has one filter chip per kind, with all first', () => {
    expect(EXAM_SOURCE_TYPES[0]).toEqual({ id: 'all', label: 'All sources' });
    expect(EXAM_SOURCE_TYPES.slice(1).map((type) => type.id)).toEqual(Object.keys(SOURCE_KIND_LABEL));
  });
});

describe('offline search', () => {
  it('drops filler words and keeps useful short terms', () => {
    expect(searchWords('Study notes for C++ exams!')).toEqual(['c++']);
    expect(searchWords('The calculus exam material')).toEqual(['calculus']);
  });

  it('filters by type, subject and query', () => {
    expect(filterSources({ kind: 'free-course' }).map((source) => source.id)).toEqual(['khan-academy']);
    expect(filterSources({ kind: 'open-textbook' }).map((source) => source.id)).toEqual(['openstax', 'libretexts']);
    expect(filterSources({ subject: 'Statistics' }).map((source) => source.id)).toEqual(expect.arrayContaining(['openstax', 'libretexts', 'bls']));
    expect(filterSources({ query: 'calculus' }).map((source) => source.id)).toEqual(expect.arrayContaining(['openstax', 'mit-ocw', 'libretexts']));
    const publicStatistics = filterSources({ query: 'statistics', kind: 'public-domain' }).map((source) => source.id);
    expect(publicStatistics).toEqual(expect.arrayContaining(['bls']));
    expect(publicStatistics).not.toContain('khan-academy');
    expect(filterSources({ query: 'calculus', kind: 'free-course' }).map((source) => source.id)).toEqual(['khan-academy']);
    expect(filterSources({ query: 'calculus', kind: 'public-domain' }).map((source) => source.id)).toEqual(['nasa']);
    expect(filterSources({ query: 'zzzznotasubject' })).toEqual([]);
    expect(filterSources({}).length).toBe(EXAM_SOURCES.length);
  });

  it('ranks topic matches with the most relevant sources first and obeys the limit', () => {
    const calculus = sourcesForTopic('calculus');
    expect(calculus.map((source) => source.id)).toEqual(expect.arrayContaining(['openstax', 'mit-ocw', 'libretexts', 'phet']));
    expect(sourceMatchScore(calculus[0], 'calculus')).toBeGreaterThan(0);
    expect(sourcesForTopic('calculus', EXAM_SOURCES, 2)).toHaveLength(2);
    expect(sourcesForTopic('')).toEqual([]);
    expect(sourceMatchScore(EXAM_SOURCES[0], '')).toBe(0);
  });

  it('lists every subject once, sorted', () => {
    const subjects = sourceSubjects();
    expect(new Set(subjects).size).toBe(subjects.length);
    expect(subjects).toEqual([...subjects].sort((a, b) => a.localeCompare(b)));
    expect(subjects).toEqual(expect.arrayContaining(['Math', 'Economics', 'Statistics']));
  });
});
