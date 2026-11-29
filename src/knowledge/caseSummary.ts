/**
 * Summaries of long sources (court cases, rulings, long guidance). A case can run to hundreds of pages, so the expert studies a
 * checked SUMMARY of each group of passages instead of the raw text, and goes back to the raw passages only for a deep read
 * (a deep question, or the audit). The summary is never trusted on its own:
 *
 *   - the model writes it in fixed parts (facts, issue, holding, reasoning, rules, numbers) plus verbatim QUOTES;
 *   - every quote must really be in the raw passages (an unverified quote is dropped from the summary);
 *   - every amount, percentage and year in the summary must really be in the raw passages;
 *   - a summary that fails either check is kept but marked unverified, and the study step reads the raw passages for that group.
 *
 * Summaries are stored beside the chunks, 25 to a file, and the work is resumable (a checkpoint after each group).
 */
import RNFS from 'react-native-fs';
import { CHUNKS_PER_FILE, getDocument, readChunks } from './documents';
import type { Ask } from './model';
import { numbersMissingFrom, quoteIsOnThePage } from './quote';
import type { ChunkRecord } from './schema';
import { P, appendJsonl, ensureDir, nowIso, readJson, readJsonl, sha256Text, writeJson } from './storage';

/** Raw chunks summarised together. Each group is about 2,000 to 4,000 tokens: small enough for a phone model. */
export const SUMMARY_GROUP = 4;
/** A source with more chunks than this (roughly 12,000 tokens) is studied from its summary. */
export const LONG_SOURCE_CHUNKS = 24;
const SUMMARIES_PER_FILE = 25;

export interface SummaryRecord {
  summaryId: string;
  sourceId: string;
  sourceHash: string;
  /** Group number: raw chunks [ordinal * SUMMARY_GROUP, (ordinal + 1) * SUMMARY_GROUP). */
  ordinal: number;
  page: number;
  pageEnd: number;
  section?: string;
  text: string;
  rawChunkIds: string[];
  /** Every quote and number in the summary was found in the raw passages. */
  verified: boolean;
  problems: string[];
  createdAt: string;
}

const SYSTEM = [
  'You summarise one passage of a long legal or tax source so a student can study it. Use ONLY the passage.',
  'Reply in exactly this form and leave out a heading that does not apply:',
  'FACTS: what happened, who the parties are, what is claimed.',
  'ISSUE: the question the passage decides or discusses.',
  'HOLDING: what is decided or concluded, and for whom.',
  'REASONING: why, in two or three sentences.',
  'RULES: statutes, sections, tests and earlier cases it relies on, named exactly as written.',
  'NUMBERS: amounts, percentages, dates and years exactly as written.',
  'QUOTES: 2 to 6 lines, each an exact phrase copied word for word from the passage (10 to 200 characters), the most important ones.',
  'Never add anything the passage does not say. Never round or change a number. Keep everything except QUOTES under 220 words.',
].join('\n');

/** The quotes a summary lists (the lines after "QUOTES:"), and the summary without them. */
function splitQuotes(summary: string): { body: string; quotes: string[] } {
  const at = summary.search(/^\s*QUOTES\s*:/im);
  if (at < 0) return { body: summary.trim(), quotes: [] };
  const quotes = summary.slice(at).replace(/^\s*QUOTES\s*:/i, '').split('\n').map((l) => l.replace(/^[\s\-*•\d.)]+/, '').replace(/^["“']+|["”']+$/g, '').trim()).filter(Boolean);
  return { body: summary.slice(0, at).trim(), quotes };
}

/**
 * Checks a summary against the raw passages it summarises. Returns the text to keep (quotes that are not in the raw text are
 * removed), whether it passed, and what was wrong. A summary passes when it keeps at least one verified quote, none of its
 * numbers are missing from the raw text, and it is not empty.
 */
function verifySummary(summary: string, rawText: string): { text: string; verified: boolean; problems: string[] } {
  const { body, quotes } = splitQuotes(summary);
  const problems: string[] = [];
  const kept = quotes.filter((q) => quoteIsOnThePage(q, rawText));
  if (quotes.length > kept.length) problems.push(`${quotes.length - kept.length} quoted phrase${quotes.length - kept.length === 1 ? '' : 's'} not found in the original`);
  const missing = numbersMissingFrom(`${body}\n${kept.join('\n')}`, rawText);
  if (missing.length) problems.push(`number${missing.length === 1 ? '' : 's'} not found in the original: ${missing.slice(0, 6).join(', ')}`);
  if (body.length < 40) problems.push('the summary is too short to use');
  if (!kept.length && rawText.length > 600) problems.push('no verified quote');
  const text = `${body}${kept.length ? `\nQUOTES:\n${kept.map((q) => `- ${q}`).join('\n')}` : ''}`.trim();
  return { text, verified: problems.length === 0, problems };
}

const summaryFile = (hash: string, n: number) => `${P.summariesDir(hash)}/part-${String(n).padStart(4, '0')}.jsonl`;
const checkpointName = (hash: string) => `summary-${hash}`;

/** The summary of group `ordinal`, or null when it has not been written yet. @public Reached by name through require() in tests. */
export async function readSummary(hash: string, ordinal: number): Promise<SummaryRecord | null> {
  const rows = await readJsonl<SummaryRecord>(summaryFile(hash, Math.floor(ordinal / SUMMARIES_PER_FILE) + 1));
  // A group that was redone has a later row: the last one wins.
  return [...rows].reverse().find((r) => r.ordinal === ordinal) ?? null;
}

export interface SummariseOptions { ask: Ask; shouldStop?: () => boolean; onProgress?: (done: number, total: number) => void }

/** Summarises the document group by group, resuming where a stopped run left off. Returns how many groups are unverified. */
export async function summariseDocument(sourceId: string, o: SummariseOptions): Promise<{ groups: number; unverified: number }> {
  const doc = await getDocument(sourceId);
  if (!doc) throw new Error('No such document.');
  const total = doc.progress.chunksTotal;
  await ensureDir(P.summariesDir(doc.hash));
  const cp = await readJson<{ next: number }>(P.checkpoint(checkpointName(doc.hash)), { next: 0 });
  let next = Math.min(cp.next, total);
  while (next < total) {
    if (o.shouldStop?.()) throw new Error('stopped');
    const raw = await readChunks(doc.hash, next, SUMMARY_GROUP);
    if (!raw.length) break;
    const rawText = raw.map((c) => c.text).join('\n\n');
    const where = `pages ${raw[0].page}-${raw[raw.length - 1].pageEnd}`;
    let reply = '';
    try { reply = await o.ask(SYSTEM, `Passage (${where}${raw[0].section ? `, ${raw[0].section}` : ''}):\n"""\n${rawText}\n"""`); } catch (e: any) { if (String(e?.message) === 'stopped' || /no model|could not be loaded|failed to load/i.test(String(e?.message))) throw e; }
    const checked = verifySummary(reply, rawText);
    const rec: SummaryRecord = {
      summaryId: `sm-${sha256Text(`${doc.hash}:${next}:${checked.text}`).slice(0, 24)}`, sourceId, sourceHash: doc.hash, ordinal: Math.floor(next / SUMMARY_GROUP),
      page: raw[0].page, pageEnd: raw[raw.length - 1].pageEnd, section: raw[0].section, text: checked.text, rawChunkIds: raw.map((c) => c.chunkId),
      verified: checked.verified, problems: reply.trim() ? checked.problems : ['the model gave no summary'], createdAt: nowIso(),
    };
    if (!reply.trim()) rec.verified = false;
    await appendJsonl(summaryFile(doc.hash, Math.floor(rec.ordinal / SUMMARIES_PER_FILE) + 1), [rec]);
    next += raw.length;
    await writeJson(P.checkpoint(checkpointName(doc.hash)), { next });
    o.onProgress?.(next, total);
  }
  let groups = 0; let unverified = 0;
  for (let g = 0; g * SUMMARY_GROUP < total; g++) { const r = await readSummary(doc.hash, g); if (r) { groups++; if (!r.verified) unverified++; } }
  return { groups, unverified };
}

/** What the study step reads for one group: the summary as a chunk when it passed its checks, else the raw chunks themselves. */
export async function studyUnit(hash: string, from: number): Promise<{ chunks: ChunkRecord[]; raw: ChunkRecord[]; summary: SummaryRecord | null }> {
  const raw = await readChunks(hash, from, SUMMARY_GROUP);
  const summary = await readSummary(hash, Math.floor(from / SUMMARY_GROUP));
  if (!summary?.verified || !raw.length) return { chunks: raw, raw, summary: null };
  const first = raw[0];
  return { chunks: [{ ...first, page: summary.page, pageEnd: summary.pageEnd, text: summary.text, tokens: Math.ceil(summary.text.length / 4), table: false }], raw, summary };
}

/** The chunk file `n` (1-based) of a document: the same names documents.ts writes. */
const chunkPath = (hash: string, n: number) => `${P.chunksDir(hash)}/part-${String(n).padStart(4, '0')}.jsonl`;

/** True when the original text of this evidence is stored on the phone (a removed document, or an import without the originals, has none). */
export async function originalStored(evidence: { sourceHash: string }): Promise<boolean> { return RNFS.exists(chunkPath(evidence.sourceHash, 1)); }

/**
 * The original passages a stored evidence reference rests on, for a deep read or an audit. Empty when the document is gone. Evidence that
 * knows where its chunks are (every finding filed since this was added) reads only the file or two that hold them; older evidence is found
 * by looking through the chunk files.
 */
export async function rawPassagesFor(evidence: { sourceHash: string; chunkId: string; rawChunkIds?: string[]; chunkOrdinal?: number; chunkSpan?: number }): Promise<ChunkRecord[]> {
  const want = new Set([evidence.chunkId, ...(evidence.rawChunkIds ?? [])]);
  const found: ChunkRecord[] = [];
  const read = async (n: number) => { const path = chunkPath(evidence.sourceHash, n); if (await RNFS.exists(path)) for (const c of await readJsonl<ChunkRecord>(path)) if (want.has(c.chunkId) && !found.some((f) => f.chunkId === c.chunkId)) found.push(c); };
  if (evidence.chunkOrdinal !== undefined) {
    const from = Math.floor(evidence.chunkOrdinal / CHUNKS_PER_FILE) + 1;
    const to = Math.floor((evidence.chunkOrdinal + Math.max(1, evidence.chunkSpan ?? 1) - 1) / CHUNKS_PER_FILE) + 1;
    for (let n = from; n <= to; n++) await read(n);
  }
  for (let n = 1; !found.length && n < 400 && await RNFS.exists(chunkPath(evidence.sourceHash, n)); n++) await read(n);
  return found.sort((a, b) => a.ordinal - b.ordinal);
}
