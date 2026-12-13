import type { ExactEdit } from '../coding/exactEdit';

/** The edits the model gave, as a list the exact-edit rules accept. Anything that is not old/new text is dropped here so the rules can name it. */
export function readEdits(raw: unknown): ExactEdit[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((e) => ({ old: (e as { old?: unknown })?.old as string, new: (e as { new?: unknown })?.new as string }));
}
