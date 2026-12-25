import {
  auditReportCitations, buildEvidenceAppendix, claimEvidenceMarker, dedupeEvidenceSources, evidenceQualityNotes,
  evidenceTypeLabel, extractCitations, formatCitation, formatSourceLine, isReadEvidence, isSnippetOnly,
  normaliseDate, retrievalDate, type EvidenceSource,
} from '../../../src/services/researchEvidence/citations';

const sources: EvidenceSource[] = [
  {
    id: 1, title: 'VAT guide for small business', url: 'https://example.gov/vat-guide', evidenceType: 'webpage',
    publishedAt: '2026-03-11', retrievedAt: '2026-12-23T09:15:00.000Z', excerpt: 'The standard rate is 20 percent.',
  },
  {
    id: 2, title: 'Accounting blog summary', url: 'https://example.org/blog', evidenceType: 'search snippet',
    excerpt: 'Some say the deadline moved.',
  },
];

describe('research evidence citations (H17)', () => {
  it('formats a source with its link, evidence type, publication date and retrieval date', () => {
    const line = formatSourceLine(sources[0]);
    expect(line).toBe('[1] VAT guide for small business <https://example.gov/vat-guide> — Full page read; published 2026-03-11; retrieved 2026-12-23');
    const snippet = formatSourceLine(sources[1]);
    expect(snippet).toContain('Search snippet only');
    expect(snippet).toContain('published not stated');
    expect(snippet).toContain('retrieved date not recorded');
    expect(snippet).not.toContain('published 2026');
    expect(evidenceTypeLabel(undefined)).toBe('Evidence type not stated');
  });

  it('separates read evidence from snippet-only evidence', () => {
    expect(isReadEvidence(sources[0])).toBe(true);
    expect(isReadEvidence(sources[1])).toBe(false);
    expect(isSnippetOnly(sources[1])).toBe(true);
    expect(isReadEvidence({ evidenceType: 'project document' })).toBe(true);
    expect(evidenceTypeLabel('project document')).toBe('Project document');
  });

  it('accepts only real dates and never invents a retrieval date', () => {
    expect(normaliseDate('2026-12-23')).toBe('2026-12-23');
    expect(normaliseDate('2026-12-23T09:15:00.000Z')).toBe('2026-12-23T09:15:00.000Z');
    expect(normaliseDate('yesterday')).toBeUndefined();
    expect(normaliseDate('')).toBeUndefined();
    expect(retrievalDate({ retrievedAt: '2026-12-23T09:15:00.000Z' })).toBe('2026-12-23');
    expect(retrievalDate({})).toBeUndefined();
  });

  it('adds page and line locations to a citation only for a real source', () => {
    expect(formatCitation(1, sources)).toBe('[1]');
    expect(formatCitation(1, sources, 'p. 4')).toBe('[1, p. 4]');
    expect(formatCitation(2, sources, 'lines 12-15')).toBe('[2, lines 12-15]');
    expect(formatCitation(99, sources, 'p. 4')).toBeNull();
  });

  it('extracts numbered citations with page and line locations', () => {
    const found = extractCitations('Rate is 20% [1]. Deadline moved [2, p. 3]. Quoted rule [1, lines 12-15].');
    expect(found.map((c) => c.raw)).toEqual(['[1]', '[2, p. 3]', '[1, lines 12-15]']);
    expect(found.map((c) => c.sourceId)).toEqual([1, 2, 1]);
    expect(found.map((c) => c.location)).toEqual([undefined, 'p. 3', 'lines 12-15']);
  });

  it('audits a report: unknown numbers are errors and snippet-only citations are flagged', () => {
    const report = 'The rate is 20 percent [1]. The deadline moved [2] and a fee applies [7, p. 2].';
    const audit = auditReportCitations(report, sources);
    expect(audit.citedIds).toEqual([1, 2]);
    expect(audit.unknownIds).toEqual([7]);
    expect(audit.uncitedIds).toEqual([]);
    expect(audit.snippetOnlyIds).toEqual([2]);
    expect(audit.ok).toBe(false);

    const clean = auditReportCitations('Only the guide is used [1, p. 4].', sources);
    expect(clean.ok).toBe(true);
    expect(clean.snippetOnlyIds).toEqual([]);
    expect(clean.uncitedIds).toEqual([2]);
    expect(auditReportCitations('No numbers here.', sources).ok).toBe(false);
  });

  it('builds an appendix with links, dates, notes and a citation check', () => {
    const appendix = buildEvidenceAppendix(sources, 'The rate is 20 percent [1]. The deadline moved [2] and [8].');
    expect(appendix).toContain('Each source shows its link');
    expect(appendix).toContain('[1] VAT guide for small business <https://example.gov/vat-guide> — Full page read; published 2026-03-11; retrieved 2026-12-23');
    expect(appendix).toContain('Search snippet only');
    expect(appendix).toContain('1 source is a search snippet only');
    expect(appendix).toContain('1 source has no stated publication date');
    expect(appendix).toContain('1 source has no recorded retrieval date');
    expect(appendix).toContain('Unknown source numbers: [8]');
    expect(appendix).toContain('Cited from a search snippet only (not a full page): [2]');
    expect(appendix).toContain('Cited sources: [1], [2]');
    expect(buildEvidenceAppendix([], 'text')).toContain('No sources were recorded');
  });

  it('removes duplicate links and duplicate source numbers', () => {
    const { sources: clean, duplicates } = dedupeEvidenceSources([
      sources[1], sources[0], { ...sources[0], id: 3, title: 'Copy' }, { ...sources[1], id: 2 },
    ]);
    expect(duplicates).toBe(2);
    expect(clean.map((s) => s.id)).toEqual([1, 2]);
    expect(clean.map((s) => s.title)).toEqual(['VAT guide for small business', 'Accounting blog summary']);
  });

  it('marks a claim with its evidence kind and location', () => {
    expect(claimEvidenceMarker({ sourceId: 1, page: 4 }, sources)).toBe('[1: p. 4; full page read]');
    expect(claimEvidenceMarker({ sourceId: 2, lines: [12, 15] }, sources)).toBe('[2: lines 12-15; search snippet only]');
    expect(claimEvidenceMarker({ sourceId: 2, lines: [5, 5] }, sources)).toBe('[2: line 5; search snippet only]');
    expect(claimEvidenceMarker({ sourceId: 99 }, sources)).toBeNull();
  });

  it('reports quality notes for a weak source list', () => {
    const notes = evidenceQualityNotes([{ id: 1, title: '', url: '', evidenceType: 'search snippet' }]);
    expect(notes.join(' ')).toContain('1 source is a search snippet only');
    expect(notes.join(' ')).toContain('no stated publication date');
    expect(notes.join(' ')).toContain('no recorded retrieval date');
    expect(notes.join(' ')).toContain('no link');
    expect(evidenceQualityNotes([])).toEqual(['No sources were found.']);
  });
});
