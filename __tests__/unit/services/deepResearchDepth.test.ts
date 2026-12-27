import {
  compareResearchSources, extractResearchDate, formatResearchLog, verifyResearchCitations,
  type ResearchSource,
} from '../../../src/services/deepResearch';

const source = (over: Partial<ResearchSource> & { id: number; url: string }): ResearchSource => ({
  title: `Source ${over.id}`, excerpt: 'Fact', evidenceType: 'webpage', ...over,
});

describe('research date awareness', () => {
  it('finds clear dates in text or links in ISO, month-first and day-first forms', () => {
    expect(extractResearchDate('Published 2026-12-20 by the office.')).toBe('2026-12-20');
    expect(extractResearchDate('Updated December 21, 2026')).toBe('2026-12-21');
    expect(extractResearchDate('Posted 21 Dec 2026')).toBe('2026-12-21');
    expect(extractResearchDate('No date here', 'https://news.example.org/2026/11/03/report')).toBe('2026-11-03');
    expect(extractResearchDate('Some text with 2026-13-40 as an invalid date')).toBeUndefined();
    expect(extractResearchDate('No dates at all')).toBeUndefined();
  });
});

describe('cross-source comparison and citation verification', () => {
  it('counts read pages, snippets, project documents and dates, and states truthful caveats', () => {
    const sources = [
      source({ id: 1, url: 'https://one.example.org/a', publishedAt: '2026-01-02' }),
      source({ id: 2, url: 'https://one.example.org/b', evidenceType: 'search snippet' }),
      source({ id: 3, url: 'https://two.example.net/c', evidenceType: 'webpage', publishedAt: '2026-03-04' }),
      source({ id: 4, url: 'https://docs.example.org/project', evidenceType: 'project document' }),
    ];
    const comparison = compareResearchSources(sources);
    expect(comparison).toMatchObject({
      total: 4, webpagesRead: 2, snippetsOnly: 1, projectDocuments: 1,
      dated: 2, undated: 2, earliest: '2026-01-02', latest: '2026-03-04',
    });
    expect(comparison.caveats.join(' ')).toMatch(/snippets only/);
    expect(comparison.caveats.join(' ')).toMatch(/no stated date/);
    const singleSite = compareResearchSources([
      source({ id: 1, url: 'https://same.example.org/a' }), source({ id: 2, url: 'https://same.example.org/b' }),
    ]);
    expect(singleSite.caveats.join(' ')).toMatch(/one site/);
    expect(compareResearchSources([source({ id: 1, url: 'https://only.example.org/a' })]).caveats.join(' ')).toMatch(/Only one source/);
  });

  it('verifies every [n] citation against the source list and reports unknown numbers', () => {
    const sources = [{ id: 1 }, { id: 2 }];
    expect(verifyResearchCitations('Fact one [1], fact two [2] and again [1].', sources)).toEqual({ cited: [1, 2], unknown: [], ok: true });
    const bad = verifyResearchCitations('Fact [1] then an invented source [4].', sources);
    expect(bad.unknown).toEqual([4]);
    expect(bad.ok).toBe(false);
    expect(verifyResearchCitations('No citations at all.', sources).ok).toBe(false);
  });

  it('formats the research log as plain OK or FAIL lines', () => {
    const text = formatResearchLog([
      { at: 1, phase: 'plan', detail: '2 queries', ok: true },
      { at: 2, phase: 'search', detail: 'timed out', ok: false },
    ]);
    expect(text).toBe('OK plan: 2 queries\nFAIL search: timed out');
  });
});
