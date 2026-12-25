/**
 * Verifiable source citations for research answers (audit H17).
 *
 * Every source gets a numbered link, its publication date when one was stated, the date it was retrieved, and a clear
 * label that separates a fully read page from a search snippet. Answers cite sources as [1], [1, p. 4] or [1, lines 12-15].
 * The audit functions keep citations honest: unknown numbers are reported, snippet-only citations are flagged, and no
 * date or page number is ever invented.
 *
 * Pure, so the model's brief and the person's report use the same rules.
 */

export type EvidenceType = 'webpage' | 'search snippet' | 'project document';

export interface EvidenceSource {
  id: number;
  title: string;
  url: string;
  excerpt?: string;
  evidenceType?: EvidenceType;
  /** Publication date found in the page or snippet (YYYY-MM-DD), when stated. */
  publishedAt?: string;
  /** When this session fetched the source (ISO date or date-time). */
  retrievedAt?: string;
  /** 1-based page numbers in a paged source (a PDF or a long printed page), when known. */
  pages?: number;
}

export interface EvidenceCitation {
  /** The source number as written, without brackets. */
  sourceId: number;
  /** Location text inside the brackets after the source number, e.g. "p. 4" or "lines 12-15". */
  location?: string;
  /** The full text exactly as it appears, e.g. "[1, p. 4]". */
  raw: string;
  /** Index of the citation in the report text. */
  index: number;
}

export interface CitationAudit {
  citations: EvidenceCitation[];
  citedIds: number[];
  unknownIds: number[];
  /** Known sources that the report never cites. */
  uncitedIds: number[];
  /** Cited sources whose evidence is a search snippet only (not a read page or project document). */
  snippetOnlyIds: number[];
  /** True when every citation points to a known source and at least one source is cited. */
  ok: boolean;
}

export interface EvidenceAppendixOptions {
  /** ISO instant used only to label the list when a source has no retrievedAt. Leave out to show "retrieval date not recorded". */
  generatedAt?: string;
  /** Heading shown at the top of the appendix. */
  heading?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const LOCATION = String.raw`(?:,\s*(?:p\.?|pp\.?|page|pages)\s*\d+(?:\s*[-–]\s*\d+)?|,\s*(?:l\.?|line|lines)\s*\d+(?:\s*[-–]\s*\d+)?)`;
/** Matches [1], [1, p. 4], [1, pp. 4-5], [1, lines 12-15]. */
const CITATION_PATTERN = new RegExp(String.raw`\[(\d{1,3})((?:${LOCATION})?)\]`, 'g');

/** A date is shown only when it has a valid YYYY-MM-DD form; nothing is guessed. */
export function normaliseDate(value: string | undefined): string | undefined {
  const text = String(value ?? '').trim();
  if (!text || !ISO_DATE.test(text)) return undefined;
  return text;
}

/** The retrieval date (YYYY-MM-DD) of a source, or undefined when it was not recorded. */
export function retrievalDate(source: Pick<EvidenceSource, 'retrievedAt'>): string | undefined {
  const value = normaliseDate(source.retrievedAt);
  return value ? value.slice(0, 10) : undefined;
}

/** Plain words that say how much of the source was seen. */
export function evidenceTypeLabel(type: EvidenceType | undefined): string {
  if (type === 'webpage') return 'Full page read';
  if (type === 'project document') return 'Project document';
  if (type === 'search snippet') return 'Search snippet only';
  return 'Evidence type not stated';
}

/** True when the source was read in full (or is a project document), not only seen as a search snippet. */
export const isReadEvidence = (source: Pick<EvidenceSource, 'evidenceType'>): boolean =>
  source.evidenceType === 'webpage' || source.evidenceType === 'project document';

export const isSnippetOnly = (source: Pick<EvidenceSource, 'evidenceType'>): boolean =>
  !isReadEvidence(source);

/** Formats one source reference. Returns null when the source number is not in the list, so a made-up citation is never styled as real. */
export function formatCitation(sourceId: number, sources: Array<Pick<EvidenceSource, 'id'>>, location?: string): string | null {
  if (!sources.some((source) => source.id === sourceId)) return null;
  const clean = String(location ?? '').trim().replace(/^,?\s*/, '');
  return clean ? `[${sourceId}, ${clean}]` : `[${sourceId}]`;
}

/** The markdown line for one bibliography entry: link, title, evidence type, dates. Never adds a date that is missing. */
export function formatSourceLine(source: EvidenceSource): string {
  const title = source.title.trim() || 'Untitled source';
  const dateParts = [
    `published ${source.publishedAt ?? 'not stated'}`,
    `retrieved ${retrievalDate(source) ?? 'date not recorded'}`,
  ];
  const link = source.url.trim() ? ` <${source.url.trim()}>` : '';
  const pagePart = typeof source.pages === 'number' && source.pages > 0 ? ` (${source.pages} page${source.pages === 1 ? '' : 's'})` : '';
  return `[${source.id}] ${title}${link} — ${evidenceTypeLabel(source.evidenceType)}; ${dateParts.join('; ')}${pagePart}`;
}

/** True when the source list gives enough to check it: at least one read source and at least one dated source. */
export function evidenceQualityNotes(sources: EvidenceSource[]): string[] {
  const notes: string[] = [];
  const snippets = sources.filter(isSnippetOnly).length;
  const undated = sources.filter((source) => !source.publishedAt).length;
  const noRetrieval = sources.filter((source) => !retrievalDate(source)).length;
  const noLink = sources.filter((source) => !source.url.trim()).length;
  if (sources.length === 0) notes.push('No sources were found.');
  if (snippets > 0) notes.push(`${snippets} source${snippets === 1 ? ' is a search snippet only' : 's are search snippets only'}; claims based on them are not checked against a full page.`);
  if (undated > 0) notes.push(`${undated} source${undated === 1 ? ' has' : 's have'} no stated publication date.`);
  if (noRetrieval > 0) notes.push(`${noRetrieval} source${noRetrieval === 1 ? ' has' : 's have'} no recorded retrieval date.`);
  if (noLink > 0) notes.push(`${noLink} source${noLink === 1 ? ' has' : 's have'} no link.`);
  return notes;
}

/** Keeps one entry per source number and per link, so a repeated search result does not become two sources. */
export function dedupeEvidenceSources(sources: EvidenceSource[]): { sources: EvidenceSource[]; duplicates: number } {
  const seenIds = new Set<number>();
  const seenUrls = new Set<string>();
  const kept: EvidenceSource[] = [];
  let duplicates = 0;
  for (const source of sources) {
    const url = source.url.trim().toLowerCase();
    if (!source || !Number.isFinite(source.id) || seenIds.has(source.id) || (url && seenUrls.has(url))) {
      duplicates += 1;
      continue;
    }
    seenIds.add(source.id);
    if (url) seenUrls.add(url);
    kept.push({ ...source });
  }
  return { sources: kept.sort((a, b) => a.id - b.id), duplicates };
}

/** Finds every numbered citation in a report, with its optional page or line location. */
export function extractCitations(text: string): EvidenceCitation[] {
  const found: EvidenceCitation[] = [];
  const pattern = new RegExp(CITATION_PATTERN.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(String(text ?? ''))) !== null) {
    found.push({
      sourceId: Number(match[1]),
      location: match[2] ? match[2].replace(/^,\s*/, '').trim() : undefined,
      raw: match[0],
      index: match.index,
    });
  }
  return found;
}

/** Checks the [n] citations in a draft against the source list. Snippet-only citations are flagged, never hidden. */
export function auditReportCitations(report: string, sources: EvidenceSource[]): CitationAudit {
  const citations = extractCitations(report);
  const known = new Set(sources.map((source) => source.id));
  const citedIds = [...new Set(citations.map((c) => c.sourceId).filter((id) => known.has(id)))].sort((a, b) => a - b);
  const unknownIds = [...new Set(citations.map((c) => c.sourceId).filter((id) => !known.has(id)))].sort((a, b) => a - b);
  const uncitedIds = [...known].filter((id) => !citedIds.includes(id)).sort((a, b) => a - b);
  const snippetOnlyIds = citedIds.filter((id) => {
    const source = sources.find((s) => s.id === id);
    return !!source && isSnippetOnly(source);
  });
  return { citations, citedIds, unknownIds, uncitedIds, snippetOnlyIds, ok: unknownIds.length === 0 && citedIds.length > 0 };
}

/**
 * Builds the bibliography and evidence notes that go after a research answer. It lists every source with its link,
 * evidence type, publication date and retrieval date, then the caveats and a plain check of the citations.
 */
export function buildEvidenceAppendix(sources: EvidenceSource[], report = '', opts: EvidenceAppendixOptions = {}): string {
  const { sources: clean, duplicates } = dedupeEvidenceSources(sources);
  const heading = opts.heading ?? 'Sources';
  const lines: string[] = [];
  if (clean.length === 0) {
    return `## ${heading}\n\nNo sources were recorded for this answer.`;
  }
  lines.push(`## ${heading}`, '');
  lines.push('Each source shows its link, how much of it was read, its publication date when stated, and when Atlantis retrieved it.');
  lines.push('');
  for (const source of clean) lines.push(`- ${formatSourceLine(source)}`);
  const notes = evidenceQualityNotes(clean);
  if (duplicates > 0) notes.push(`${duplicates} duplicate source entr${duplicates === 1 ? 'y was' : 'ies were'} removed.`);
  if (opts.generatedAt) notes.push(`Appendix generated ${normaliseDate(opts.generatedAt) ?? 'at an unknown time'}.`);
  if (notes.length > 0) {
    lines.push('', '### Evidence notes', '');
    for (const note of notes) lines.push(`- ${note}`);
  }
  if (report.trim()) {
    const audit = auditReportCitations(report, clean);
    const ids = (list: number[]): string => list.map((n) => `[${n}]`).join(', ');
    const check: string[] = [];
    if (audit.citedIds.length === 0) check.push('No source numbers are cited in the answer text.');
    else check.push(`Cited sources: ${ids(audit.citedIds)}.`);
    if (audit.unknownIds.length > 0) check.push(`Unknown source numbers: ${ids(audit.unknownIds)}. These do not match any listed source.`);
    if (audit.snippetOnlyIds.length > 0) check.push(`Cited from a search snippet only (not a full page): ${ids(audit.snippetOnlyIds)}.`);
    if (audit.uncitedIds.length > 0) check.push(`Listed but not cited: ${ids(audit.uncitedIds)}.`);
    lines.push('', '### Citation check', '', ...check.map((line) => `- ${line}`));
  }
  return lines.join('\n');
}

/** Formats a short inline evidence marker for one claim, e.g. "[1, p. 4 — full page read]" or null when the source is unknown. */
export function claimEvidenceMarker(
  ref: { sourceId: number; page?: number; lines?: [number, number] },
  sources: EvidenceSource[],
): string | null {
  const source = sources.find((s) => s.id === ref.sourceId);
  if (!source) return null;
  const parts: string[] = [];
  if (typeof ref.page === 'number' && Number.isInteger(ref.page) && ref.page > 0) parts.push(`p. ${ref.page}`);
  if (Array.isArray(ref.lines) && ref.lines.length === 2 && ref.lines.every((n) => Number.isInteger(n) && n > 0)) {
    const [start, end] = ref.lines;
    parts.push(start === end ? `line ${start}` : `lines ${start}-${end}`);
  }
  const kind = source.evidenceType === 'webpage' ? 'full page read'
    : source.evidenceType === 'project document' ? 'project document'
      : source.evidenceType === 'search snippet' ? 'search snippet only' : 'evidence type not stated';
  const location = parts.length ? `${parts.join(', ')}; ` : '';
  return `[${ref.sourceId}: ${location}${kind}]`;
}
