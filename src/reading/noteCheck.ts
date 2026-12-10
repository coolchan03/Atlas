/**
 * Checks proposed reading notes against a document's own pages. The pages come from the page reader (pageChunks), where every
 * chunk starts with "(p. N)". A note is kept only when its quote is on the page it cites (readingNotes.verifyNotes).
 */
import { pagedChunks } from '../services/rag/pageChunks';
import { verifyNotes, type NoteCandidate, type VerifiedNote } from './readingNotes';

export interface NoteCheckResult { kept: VerifiedNote[]; dropped: NoteCandidate[]; hasPages: boolean }

/** Pure: checks the candidates against text that already carries "(p. N)" page markers. */
export function checkNotesAgainstPagedText(pagedText: string, candidates: NoteCandidate[]): NoteCheckResult {
  const hasPages = /\(p\. \d+\)/.test(pagedText);
  if (!hasPages) return { kept: [], dropped: candidates, hasPages };
  return { ...verifyNotes(pagedText, candidates), hasPages };
}

/** Reads the document at a path, page by page, and checks the candidates. A document with no readable pages keeps no notes. */
export async function checkDocumentNotes(path: string, candidates: NoteCandidate[]): Promise<NoteCheckResult> {
  const chunks = await pagedChunks(path);
  if (!chunks) return { kept: [], dropped: candidates, hasPages: false };
  return checkNotesAgainstPagedText(chunks.map((c) => c.content).join('\n'), candidates);
}
