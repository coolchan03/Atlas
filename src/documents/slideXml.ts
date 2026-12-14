/**
 * Replacing text in PowerPoint slide XML. Each edit names the exact old text, which must appear in exactly one place in the whole
 * deck, inside one paragraph. Text that PowerPoint split across runs (a word with a different colour in the middle) is found too;
 * the new text takes the look of the first run it touches. Everything else on the slide, including layout, pictures and animation,
 * is untouched. The work is done by runText.ts, shared with Word.
 */
import type { ExactEdit } from '../coding/exactEdit';
import { editRuns } from './runText';

export type SlideFiles = Record<string, string>;
export type SlideEditResult = { ok: true; files: SlideFiles; changed: number } | { ok: false; reason: string };

/** Applies each edit in order. One that is missing or matches more than once stops everything, so nothing is half applied. */
export function editSlides(files: SlideFiles, edits: ExactEdit[]): SlideEditResult {
  const result = editRuns(files, 'slide', edits);
  if (result.ok) return result;
  return { ok: false, reason: result.reason.replace('did not match. The old text has to be inside one paragraph, exactly as written there.', 'did not match any slide text. The old text has to be inside one paragraph of a slide, exactly as written there.') };
}
