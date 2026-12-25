/**
 * Deep research now carries dates, a source comparison, a research log and a citation verifier.
 * Web search and page reading are faked so the test is reproducible without a network.
 */
import { appendResearchEvidence, buildDeepResearchBrief, extractResearchDate, verifyResearchCitations } from '../../../src/services/deepResearch';
import { searchWeb } from '../../../src/services/tools/webSearchProviders';
import { readPage } from '../../../src/services/tools/handlers';

jest.mock('../../../src/atlasTools/offGrid', () => ({ offGridOn: () => false }));
jest.mock('../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn() }));
jest.mock('../../../src/services/tools/handlers', () => ({ braveSearch: jest.fn(), readPage: jest.fn() }));
jest.mock('../../../src/atlasTools/runtimePower', () => ({ holdScreenAwake: jest.fn(), releaseScreenAwake: jest.fn() }));

const search = searchWeb as jest.Mock;
const read = readPage as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('deep research depth matches its name', () => {
  it('keeps a configurable source breadth, dates, a research log and cross-source caveats', async () => {
    search.mockResolvedValue({
      results: [
        { title: 'Official report', url: 'https://gov.example.org/report', snippet: 'Published 2026-11-02. Primary figures.' },
        { title: 'News story', url: 'https://news.example.net/story', snippet: 'Reported December 20, 2026 with another view.' },
        { title: 'Extra one', url: 'https://extra.example.com/1', snippet: 'More evidence.' },
        { title: 'Extra two', url: 'https://extra.example.com/2', snippet: 'Even more evidence.' },
      ],
    });
    read.mockImplementation(async (url: string) => {
      if (url.includes('gov.example.org')) return 'Full report text dated 2026-11-02 with figures.';
      if (url.includes('news.example.net')) return 'Full news text updated December 20, 2026 with a disagreement.';
      if (url.includes('extra.example.com/1')) return 'Page one full text.';
      return 'Page two full text.';
    });
    const brief = await buildDeepResearchBrief('Compare the policy effects', {
      depth: 'deep', maxSearches: 2, breadth: 2, sourceLimit: 4, readLimit: 3, contextLength: 8192,
    });
    expect(search).toHaveBeenCalledTimes(2);
    // Two results kept per search query (with overlap: the second query returns the same first two and adds none new here).
    expect(brief.sources.length).toBeLessThanOrEqual(4);
    expect(brief.depth).toBe('deep');
    expect(brief.sources[0].publishedAt).toBe('2026-11-02');
    expect(brief.sources[0].retrievedAt).toBeTruthy();
    expect(brief.context).toContain('Published: 2026-11-02');
    expect(brief.context).toContain('SOURCE CHECK:');
    expect(brief.context).toMatch(/snippets only|snippet\(s\) only/);
    expect(brief.comparison?.earliest).toBeTruthy();
    expect(brief.comparison?.caveats.length).toBeGreaterThan(0);
    expect(brief.log?.some((entry) => entry.phase === 'plan')).toBe(true);
    expect(brief.log?.some((entry) => entry.phase === 'verify')).toBe(true);
    expect(verifyResearchCitations('Only [1] supports this.', brief.sources).ok).toBe(true);
    expect(verifyResearchCitations('Invented [99].', brief.sources).unknown).toEqual([99]);
  });

  it('labels quick research as bounded and keeps snippet caveats when a page cannot be read', async () => {
    search.mockResolvedValue({
      results: [{ title: 'Snippet only', url: 'https://blocked.example.org/a', snippet: 'A brief undated snippet.' }],
    });
    read.mockRejectedValue(new Error('403'));
    const brief = await buildDeepResearchBrief('What is the current fee?', { depth: 'quick', breadth: 3 });
    expect(search).toHaveBeenCalledTimes(1);
    expect(brief.context).toContain('QUICK RESEARCH MODE (BOUNDED QUICK SEARCH');
    expect(brief.sources[0].evidenceType).toBe('search snippet');
    expect(brief.comparison?.snippetsOnly).toBe(1);
    expect(brief.comparison?.caveats.join(' ')).toMatch(/snippets only/);
    expect(brief.log?.some((entry) => entry.phase === 'read' && !entry.ok)).toBe(true);
    expect(brief.context).toContain('Published: not stated');
  });

  it('extracts dates from links and read pages consistently', () => {
    expect(extractResearchDate('Released 2026-02-03')).toBe('2026-02-03');
  });

  it('accepts only real calendar dates and keeps looking after an invalid one', () => {
    expect(extractResearchDate('Draft 2026-02-31, update 2026-03-01')).toBe('2026-03-01');
    expect(extractResearchDate('Impossible 2026-02-31 only')).toBeUndefined();
    expect(extractResearchDate('Leap day 2024-02-29')).toBe('2024-02-29');
    expect(extractResearchDate('Not a leap day 2025-02-29')).toBeUndefined();
    expect(extractResearchDate('February 30, 2026; March 1, 2026')).toBe('2026-03-01');
    expect(extractResearchDate('31 April 2026')).toBeUndefined();
    expect(extractResearchDate('Link date', 'https://example.org/2026/02/31/story')).toBeUndefined();
    expect(extractResearchDate('Link date', 'https://example.org/2024/02/29/story')).toBe('2024-02-29');
  });

  it('adds the source list and citation audit to a finished research answer', () => {
    const sources = [{
      id: 1, title: 'Official report', url: 'https://gov.example.org/report', excerpt: 'The fee is 20 percent.',
      evidenceType: 'webpage' as const, publishedAt: '2026-11-02', retrievedAt: '2026-12-24T10:00:00.000Z',
    }];
    const answer = appendResearchEvidence('The fee is 20 percent [1].', sources);
    expect(answer).toContain('The fee is 20 percent [1].');
    expect(answer).toContain('## Sources and evidence');
    expect(answer).toContain('[1] Official report <https://gov.example.org/report> — Full page read; published 2026-11-02; retrieved 2026-12-24');
    expect(answer).toContain('Cited sources: [1].');
  });
});
