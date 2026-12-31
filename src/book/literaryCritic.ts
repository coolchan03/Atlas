/* eslint-disable max-params, complexity -- Evidence and original-passage validation stay in one critic pass. */
/**
 * Turn 1, the Literary Critic. It freezes the manuscript, reads every overlapping chunk in full, keeps a coverage map,
 * checks every model finding against the real text and original paragraph, and stores findings with stable ids, exact
 * evidence, reader impact and a required change. It never edits the manuscript. It is resumable after an interruption,
 * and it cannot pass control to the Writer while text is unread or a check is unresolved. Pure engine; the local model
 * is passed in as a reader function.
 */
import { withScreenAwake } from '../atlasTools/runtimePower';
import {
  chunkManuscript, coverageMap, freezeManuscript, manuscriptText, paragraphMap,
  type BookBrief, type CoverageMap, type Manuscript, type ManuscriptChunk,
} from './manuscript';

export type FindingSeverity = 'blocking' | 'major' | 'minor';

export interface CriticRelatedPassage { paragraphId: string; evidence: string }

export interface CriticFinding {
  id: string;
  severity: FindingSeverity;
  kind: string;
  manuscriptVersion: string;
  paragraphId: string;
  chapterIndex: number;
  evidence: string;
  readerImpact: string;
  requiredChange: string;
  relatedPassages: CriticRelatedPassage[];
  status: 'open' | 'addressed' | 'unresolved' | 'withdrawn';
  source: 'built-in' | 'model';
}

export interface CriticRawFinding {
  paragraphId: string;
  evidence: string;
  severity?: string;
  kind?: string;
  readerImpact?: string;
  requiredChange?: string;
  relatedPassages?: CriticRelatedPassage[];
  source?: 'built-in' | 'model';
}

export interface RejectedFinding { reason: string; raw: CriticRawFinding }

export interface CriticRunState {
  manuscriptVersion: string;
  chunks: ManuscriptChunk[];
  chunksRead: string[];
  coverage: CoverageMap;
  findings: CriticFinding[];
  ignored: RejectedFinding[];
  status: 'complete' | 'incomplete' | 'blocked';
  blockers: string[];
  nextChunkIndex: number;
}

export interface CriticReaderInput {
  chunk: ManuscriptChunk;
  manuscript: Manuscript;
  brief: BookBrief;
  prompt: string;
  /** Earlier and later context outside the chunk, with paragraph ids, for cross-chapter checks. */
  crossChapterContext: Array<{ chapterIndex: number; title: string; paragraphs: Array<{ id: string; text: string }> }>;
  signal?: AbortSignal;
}

export type CriticReader = (input: CriticReaderInput) => Promise<CriticRawFinding[]> | CriticRawFinding[];

export const LITERARY_CRITIC_PROMPT = [
  'You are the Literary Critic. Read every word of the frozen manuscript.',
  'Use the book brief for timeline, story bible, promises, unresolved threads and character knowledge.',
  'Check continuity across distant chapters, dropped subplots, character voice, deliberate refrains, factual accuracy,',
  'chapter order, placeholders, invalid references and quoted or locked passages.',
  'Do not rewrite the manuscript. Return findings only, each with an existing paragraph id, exact evidence from the text,',
  'reader impact and a required change. A deliberate refrain or locked passage is not a fault.',
].join(' ');

const norm = (text: string): string => String(text ?? '').replace(/\s+/g, ' ').trim();

function detectBuiltIn(manuscript: Manuscript, chunk: ManuscriptChunk): CriticRawFinding[] {
  const map = paragraphMap(manuscript);
  const out: CriticRawFinding[] = [];
  for (const id of chunk.paragraphIds) {
    const paragraph = map.get(id);
    if (!paragraph) continue;
    const text = paragraph.text;
    const placeholder = /\[(?:insert|placeholder|todo|write later)[^\]]*\]|\bTODO\b|\{\{[^}]+\}\}/i.exec(text);
    if (placeholder) {
      out.push({
        paragraphId: id, evidence: placeholder[0], severity: 'blocking', kind: 'placeholder',
        readerImpact: 'The reader sees an unfinished placeholder instead of story text.',
        requiredChange: 'Replace the placeholder with finished text or remove it.', source: 'built-in',
      });
    }
    for (const match of text.matchAll(/\b(?:see|in|from)\s+Chapter\s+(\d{1,2})\b/gi)) {
      if (Number(match[1]) > manuscript.chapters.length) {
        out.push({
          paragraphId: id, evidence: match[0], severity: 'major', kind: 'invalid-reference',
          readerImpact: 'The text points to a chapter that does not exist.',
          requiredChange: `Change the reference to an existing chapter (1 to ${manuscript.chapters.length}).`, source: 'built-in',
        });
      }
    }
  }
  return out;
}

function validateRaw(raw: CriticRawFinding, manuscript: Manuscript, chunk: ManuscriptChunk, ignored: RejectedFinding[]): Omit<CriticFinding, 'id' | 'status'> | null {
  if (!raw || typeof raw !== 'object') { ignored.push({ reason: 'The finding is not an object.', raw }); return null; }
  const map = paragraphMap(manuscript);
  const paragraph = map.get(String(raw.paragraphId ?? ''));
  if (!paragraph) { ignored.push({ reason: `The paragraph ${String(raw.paragraphId ?? '')} does not exist.`, raw }); return null; }
  if (!chunk.paragraphIds.includes(paragraph.id)) { ignored.push({ reason: `The paragraph ${paragraph.id} is not in the chunk that was read.`, raw }); return null; }
  const evidence = norm(raw.evidence);
  if (!evidence || !norm(paragraph.text).includes(evidence)) {
    ignored.push({ reason: 'The evidence does not appear in the cited paragraph.', raw }); return null;
  }
  const requiredChange = norm(raw.requiredChange ?? '');
  if (!requiredChange) { ignored.push({ reason: 'The finding has no required change.', raw }); return null; }
  const related: CriticRelatedPassage[] = [];
  for (const item of raw.relatedPassages ?? []) {
    const target = map.get(String(item?.paragraphId ?? ''));
    const quote = norm(item?.evidence ?? '');
    if (!target || !quote || !norm(target.text).includes(quote)) {
      ignored.push({ reason: `The related passage ${String(item?.paragraphId ?? '')} does not match the manuscript.`, raw });
      return null;
    }
    related.push({ paragraphId: target.id, evidence: quote });
  }
  const severity: FindingSeverity = raw.severity === 'blocking' || raw.severity === 'major' || raw.severity === 'minor' ? raw.severity : 'major';
  return {
    severity, kind: norm(raw.kind ?? 'literary') || 'literary', manuscriptVersion: manuscript.versionId,
    paragraphId: paragraph.id, chapterIndex: paragraph.chapterIndex, evidence, readerImpact: norm(raw.readerImpact ?? 'The passage weakens the reading experience.'),
    requiredChange, relatedPassages: related, source: raw.source === 'built-in' ? 'built-in' : 'model',
  };
}

export interface CritiqueOptions {
  brief?: BookBrief;
  chunkSizeChars?: number;
  reader: CriticReader;
  resumeState?: CriticRunState;
  /** Called after each part is read, so a long review can be saved as it goes. */
  onState?: (state: CriticRunState) => void;
  signal?: AbortSignal;
}

/** Builds a fresh critic state for a frozen manuscript. */
export function startCritique(manuscript: Manuscript, chunkSizeChars = 2400): CriticRunState {
  const chunks = chunkManuscript(manuscript, chunkSizeChars);
  return {
    manuscriptVersion: manuscript.versionId, chunks, chunksRead: [], coverage: coverageMap(manuscript, chunks, []),
    findings: [], ignored: [], status: 'incomplete', blockers: [], nextChunkIndex: 0,
  };
}

/** True only when every chunk and paragraph was read and no blocker remains. */
export function criticCanPassToWriter(state: CriticRunState, manuscript: Manuscript): boolean {
  if (state.status !== 'complete') return false;
  if (state.blockers.length) return false;
  if (state.manuscriptVersion !== manuscript.versionId) return false;
  return coverageMap(manuscript, state.chunks, state.chunksRead).complete;
}

/** Reads all remaining chunks with the local model, resumes from a saved state and files validated findings. */
export const runLiteraryCritic = (manuscript: Manuscript, options: CritiqueOptions): Promise<CriticRunState> =>
  withScreenAwake('critic', () => critique(manuscript, options));

async function critique(manuscript: Manuscript, options: CritiqueOptions): Promise<CriticRunState> {
  const brief = options.brief ?? { genre: 'fiction' };
  let state: CriticRunState = options.resumeState
    ? { ...options.resumeState, chunksRead: [...options.resumeState.chunksRead], findings: options.resumeState.findings.map((f) => ({ ...f })), ignored: [...options.resumeState.ignored], blockers: options.resumeState.blockers.filter((b) => !/stopped before every chunk was read/i.test(b)) }
    : startCritique(manuscript, options.chunkSizeChars);
  if (state.manuscriptVersion !== manuscript.versionId) {
    return { ...startCritique(manuscript, options.chunkSizeChars), status: 'blocked', blockers: ['The manuscript changed after the review started. Freeze the new version and review it again.'] };
  }
  if (typeof options.reader !== 'function') {
    return { ...state, status: 'blocked', blockers: ['The local model is not available, so the review cannot read the text.'] };
  }
  const map = paragraphMap(manuscript);
  const crossChapterContext = manuscript.chapters.map((chapter, chapterIndex) => ({
    chapterIndex, title: chapter.title,
    paragraphs: manuscript.paragraphs.filter((p) => p.chapterIndex === chapterIndex).map((p) => ({ id: p.id, text: p.text })),
  }));
  const addFinding = (raw: CriticRawFinding, chunk: ManuscriptChunk, builtIn = false): void => {
    const valid = validateRaw(raw, manuscript, chunk, state.ignored);
    if (!valid) return;
    if (builtIn) valid.source = 'built-in';
    const duplicate = state.findings.some((f) => f.paragraphId === valid.paragraphId && f.evidence === valid.evidence && f.kind === valid.kind);
    if (duplicate) return;
    state.findings.push({ ...valid, id: `CRIT-${String(state.findings.length + 1).padStart(4, '0')}`, status: 'open' });
  };
  for (let index = state.nextChunkIndex; index < state.chunks.length; index += 1) {
    if (options.signal?.aborted) {
      return { ...state, nextChunkIndex: index, coverage: coverageMap(manuscript, state.chunks, state.chunksRead), status: 'incomplete', blockers: ['The review stopped before every chunk was read.'] };
    }
    const chunk = state.chunks[index];
    if (state.chunksRead.includes(chunk.id)) continue;
    try {
      const rawList = await options.reader({ chunk, manuscript, brief, prompt: LITERARY_CRITIC_PROMPT, crossChapterContext, signal: options.signal });
      if (options.signal?.aborted) {
        return { ...state, nextChunkIndex: index, coverage: coverageMap(manuscript, state.chunks, state.chunksRead), status: 'incomplete', blockers: ['The review stopped before every chunk was read.'] };
      }
      if (!Array.isArray(rawList)) {
        state.ignored.push({ reason: 'The model did not return a list of findings.', raw: { paragraphId: '', evidence: '' } });
      } else {
        for (const raw of rawList) addFinding(raw, chunk, false);
      }
    } catch (error) {
      if (options.signal?.aborted || (error as { name?: string })?.name === 'AbortError') {
        return { ...state, nextChunkIndex: index, coverage: coverageMap(manuscript, state.chunks, state.chunksRead), status: 'incomplete', blockers: ['The review stopped before every chunk was read.'] };
      }
      // Built-in checks still cover the chunk; record the model failure so it stays visible.
      state.ignored.push({ reason: `The model could not read ${chunk.id}: ${(error as Error)?.message || String(error)}`, raw: { paragraphId: chunk.paragraphIds[0] ?? '', evidence: '' } });
      state.blockers = [...state.blockers, `The local model failed on ${chunk.id}. Run the review again to check that chunk.`];
      state.chunksRead = [...state.chunksRead, chunk.id];
      state.nextChunkIndex = index + 1;
      state.coverage = coverageMap(manuscript, state.chunks, state.chunksRead);
      continue;
    }
    for (const finding of detectBuiltIn(manuscript, chunk)) addFinding(finding, chunk, true);
    state.chunksRead = [...state.chunksRead, chunk.id];
    state.nextChunkIndex = index + 1;
    state.coverage = coverageMap(manuscript, state.chunks, state.chunksRead);
    options.onState?.({ ...state });
  }
  const coverage = coverageMap(manuscript, state.chunks, state.chunksRead);
  const blockers = [...new Set(state.blockers)];
  if (!coverage.complete) blockers.push(`Coverage is ${coverage.coveragePercent}%. Missing paragraphs: ${coverage.missingParagraphIds.join(', ') || 'none'}.`);
  if (state.findings.some((f) => !map.has(f.paragraphId) || !norm(map.get(f.paragraphId)!.text).includes(f.evidence))) {
    blockers.push('A finding no longer matches the frozen manuscript. Run the review again.');
  }
  return { ...state, coverage, blockers, status: blockers.length ? 'blocked' : 'complete' };
}

/** Ready-made reader that asks a local completion function for plain findings. Useful for tests and offline wiring. */
export function readerFromCompletion(complete: (prompt: string, input: string) => Promise<string>): CriticReader {
  return async ({ chunk, prompt }) => {
    const text = await complete(prompt, `${chunk.id}\n${chunk.text}`);
    const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '')) as CriticRawFinding[];
    return Array.isArray(parsed) ? parsed : [];
  };
}

/** A helper for tests and callers that want the full text with chapter labels as the critic sees it. */
export function criticSourceText(manuscript: Manuscript): string {
  return manuscriptText(manuscript);
}

/** Freezes a new manuscript version from chapters. Re-exported so a caller can freeze and critique from one module. */
export const freezeForCritique = freezeManuscript;
