/**
 * Large documents in a long run (audit A07). Reads are no longer cut at a fixed limit: a long document is split
 * into pages with exact character offsets, every page is digested by the engine, and a durable chunk index keeps
 * the full text searchable after the run finishes. A question about the run can then find a passage near the end
 * of a large document and show the document name, part number and character range it came from.
 */
import RNFS from 'react-native-fs';
import { openLongRun, sealLongRun } from './encryptedStorage';
import { terms } from '../services/rag/lexicalRank';

export const DOC_CHUNK_CHARS = 12000;
/** Documents shorter than this fit in the summary path; indexing them would only duplicate small text. */
export const INDEX_MIN_CHARS = 24000;
const MAX_CHUNKS = 6000;
const EXCERPT_CHARS = 1400;
const MAX_PASSAGES = 4;

export interface TextRange { start: number; end: number; text: string }
export interface DocumentChunk extends TextRange { part: number }
export interface DocumentIndex { unitId: string; name: string; chars: number; sourceHash: string; chunks: DocumentChunk[] }
export interface DocumentPassage { unitId: string; name: string; part: number; parts: number; start: number; end: number; excerpt: string; score: number }

/** Simple fast hash for change detection. Not a security token. */
export function textDigest(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = (Math.imul(b, 31) + code) | 0;
  }
  return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}${text.length.toString(16)}`;
}

/**
 * Splits text into ranges of at most `size` characters, preferring paragraph, line and sentence ends.
 * Every character belongs to exactly one range and offsets refer to the original text. Pure.
 */
export function splitWithOffsets(text: string, size: number): TextRange[] {
  const limit = Math.max(64, Math.floor(size));
  const out: TextRange[] = [];
  let pos = 0;
  while (pos < text.length) {
    let end = Math.min(text.length, pos + limit);
    if (end < text.length) {
      const from = pos + Math.floor(limit * 0.6);
      const window = text.slice(from, end);
      const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf('. '));
      if (cut > 0) end = from + cut + 1;
    }
    const raw = text.slice(pos, end);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (body) out.push({ start: pos + lead, end: pos + lead + body.length, text: body });
    pos = end;
  }
  return out;
}

/** Splits a document into numbered chunks. Pure. */
export function chunkDocument(text: string, size = DOC_CHUNK_CHARS): DocumentChunk[] {
  return splitWithOffsets(text, size).slice(0, MAX_CHUNKS).map((range, i) => ({ ...range, part: i + 1 }));
}

const indexDir = (jobId: string): string => `${RNFS.DocumentDirectoryPath}/longrun-index/${jobId}`;
const indexPath = (jobId: string, unitId: string): string => `${indexDir(jobId)}/${unitId}.json`;
const safeId = (id: string): string => id.replace(/[^a-zA-Z0-9._-]/g, '_');

/** Writes the chunk index for a long document. Encrypted for private runs (required) and when device encryption exists. */
export async function indexLongDocument(input: { jobId: string; unit: { id: string; name: string }; text: string; privateRun?: boolean }): Promise<number> {
  const { jobId, unit, text, privateRun = false } = input;
  if (text.length < INDEX_MIN_CHARS) return 0;
  try {
    const hash = textDigest(text);
    const existing = await readDocumentIndex(jobId, unit.id, privateRun);
    if (existing && existing.sourceHash === hash && existing.chars === text.length) return existing.chunks.length;
    const index: DocumentIndex = { unitId: unit.id, name: unit.name, chars: text.length, sourceHash: hash, chunks: chunkDocument(text) };
    const path = indexPath(jobId, safeId(unit.id));
    await RNFS.mkdir(indexDir(jobId));
    await RNFS.writeFile(path, await sealLongRun(path, JSON.stringify(index), privateRun), 'utf8');
    return index.chunks.length;
  } catch { return 0; }
}

export async function readDocumentIndex(jobId: string, unitId: string, privateRun = false): Promise<DocumentIndex | undefined> {
  try {
    const path = indexPath(jobId, safeId(unitId));
    if (!(await RNFS.exists(path))) return undefined;
    const parsed = JSON.parse(await openLongRun(path, await RNFS.readFile(path, 'utf8'), privateRun)) as DocumentIndex;
    if (!parsed || parsed.unitId !== unitId || !Array.isArray(parsed.chunks)) return undefined;
    if (typeof parsed.sourceHash !== 'string' || parsed.chunks.some((c) => typeof c.text !== 'string' || typeof c.start !== 'number' || typeof c.end !== 'number')) return undefined;
    return parsed;
  } catch { return undefined; }
}

export async function removeDocumentIndexes(jobId: string): Promise<void> {
  await RNFS.unlink(indexDir(jobId)).catch(() => undefined);
}

function excerptAround(text: string, query: string): string {
  if (text.length <= EXCERPT_CHARS) return text;
  const lower = text.toLowerCase();
  const positions = terms(query).map((term) => lower.indexOf(term)).filter((i) => i >= 0);
  const at = positions.length ? Math.min(...positions) : 0;
  const start = Math.max(0, Math.min(at - 300, text.length - EXCERPT_CHARS));
  return text.slice(start, start + EXCERPT_CHARS);
}

/** Finds the best matching passages in the run's document indexes, with document, part and character range. Pure over indexes. */
export function rankPassages(indexes: DocumentIndex[], query: string, topK = MAX_PASSAGES): DocumentPassage[] {
  const wanted = [...new Set(terms(query))];
  if (!wanted.length) return [];
  const scored: DocumentPassage[] = [];
  for (const index of indexes) {
    for (const chunk of index.chunks) {
      const bag = new Set(terms(chunk.text));
      const matched = wanted.filter((w) => bag.has(w)).length;
      if (!matched) continue;
      scored.push({
        unitId: index.unitId, name: index.name, part: chunk.part, parts: index.chunks.length, start: chunk.start, end: chunk.end,
        excerpt: excerptAround(chunk.text, query), score: Number((matched / wanted.length).toFixed(3)),
      });
    }
  }
  return scored.sort((a, b) => b.score - a.score || a.part - b.part).slice(0, topK);
}

/** Loads the saved indexes of the given units and returns the best passages for a question. */
export async function retrieveDocumentPassages(input: { jobId: string; units: Array<{ id: string; name: string }>; query: string; privateRun?: boolean; topK?: number }): Promise<DocumentPassage[]> {
  const { jobId, units, query, privateRun = false, topK = MAX_PASSAGES } = input;
  const indexes: DocumentIndex[] = [];
  for (const unit of units) {
    const index = await readDocumentIndex(jobId, unit.id, privateRun);
    if (index) indexes.push(index);
  }
  return rankPassages(indexes, query, topK).map((p) => ({ ...p, name: units.find((u) => u.id === p.unitId)?.name ?? p.name }));
}

/** Citation line shown with a passage: document name, part and exact character range. */
export function formatPassage(passage: DocumentPassage): string {
  return `[${passage.name}, part ${passage.part} of ${passage.parts}, characters ${passage.start}–${passage.end}]\n${passage.excerpt}`;
}
