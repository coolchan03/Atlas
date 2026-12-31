/**
 * Keeps a long book review going on a small on-device model: each request is tried again when the reply cannot be read,
 * the writer gets its findings a few paragraphs at a time, and a stopped review carries on from the parts already read.
 */
import type { CriticFinding, CriticReader, CriticRunState } from './literaryCritic';
import type { Writer, WriterRevision } from './bookTurns';

const ATTEMPTS = 3;
const PAUSE_MS = 1500;
const BATCH_CHARS = 2400;
const BATCH_FINDINGS = 6;

export async function withAttempts<T>(task: () => Promise<T> | T, pauseMs = PAUSE_MS): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try { return await task(); } catch (error) {
      if (attempt >= ATTEMPTS || (error as Error)?.name === 'AbortError') throw error;
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }
}

export const retryingReader = (reader: CriticReader, pauseMs?: number): CriticReader => (input) => withAttempts(() => reader(input), pauseMs);

/** Findings in reading order, grouped so one request stays small and a paragraph is never split across two. */
export function writerBatches(findings: CriticFinding[], length: (paragraphId: string) => number): CriticFinding[][] {
  const ordered = [...findings].sort((a, b) => a.paragraphId.localeCompare(b.paragraphId, undefined, { numeric: true }));
  const batches: CriticFinding[][] = [];
  let chars = 0;
  for (const finding of ordered) {
    const batch = batches[batches.length - 1];
    const samePlace = batch?.[batch.length - 1]?.paragraphId === finding.paragraphId;
    const size = samePlace ? 0 : length(finding.paragraphId);
    if (!batch || (!samePlace && (chars + size > BATCH_CHARS || batch.length >= BATCH_FINDINGS))) {
      batches.push([finding]);
      chars = size;
    } else {
      batch.push(finding);
      chars += size;
    }
  }
  return batches;
}

/** A writer that works through the findings in batches. A batch the model cannot do stays open for the editor to report. */
export function batchedWriter(writer: Writer, pauseMs?: number): Writer {
  return async (input) => {
    const batches = writerBatches(input.findings, (id) => input.frozen.paragraphs.find((p) => p.id === id)?.text.length ?? 0);
    const merged: Required<Pick<WriterRevision, 'edits' | 'conflicts'>> = { edits: [], conflicts: [] };
    let failed = 0;
    let why: unknown;
    for (const findings of batches) {
      try {
        const revision = await withAttempts(() => writer({ ...input, findings }), pauseMs);
        merged.edits.push(...revision.edits);
        merged.conflicts.push(...(revision.conflicts ?? []));
      } catch (error) {
        failed += 1;
        why = error;
      }
    }
    if (batches.length && failed === batches.length) throw why;
    return merged;
  };
}

const FAILED_PART = /failed on (chunk-\d+-\d+)/;

/** A saved critic run for the same text, set to read only what is still unread, including parts the model failed on. */
export function resumableCritique(saved: CriticRunState | undefined, versionId: string): CriticRunState | undefined {
  if (!saved || saved.manuscriptVersion !== versionId) return undefined;
  const failed = new Set(saved.blockers.map((b) => FAILED_PART.exec(b)?.[1]));
  return {
    ...saved,
    status: 'incomplete',
    nextChunkIndex: 0,
    chunksRead: saved.chunksRead.filter((id) => !failed.has(id)),
    blockers: saved.blockers.filter((b) => !FAILED_PART.test(b) && !b.startsWith('Coverage is')),
  };
}

export const unreadParts = (state: CriticRunState): number => state.blockers.filter((b) => FAILED_PART.test(b)).length;
