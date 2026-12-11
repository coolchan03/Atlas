/**
 * Exact-match edits for an existing file. Each edit replaces one piece of text, and must match exactly once: a match that is
 * missing or appears more than once is refused, so a wrong edit cannot quietly change the wrong place.
 */

export interface ExactEdit {
  /** The exact text to replace. Must appear once in the file. */
  old: string;
  /** The text to put in its place. */
  new: string;
}

export type EditResult = { ok: true; text: string } | { ok: false; reason: string };

/** Applies the edits in order. Each one sees the file as the edits before it left it. */
export function applyExactEdits(source: string, edits: ExactEdit[]): EditResult {
  if (edits.length === 0) return { ok: false, reason: 'No edits were given.' };
  let text = source;
  for (const [i, edit] of edits.entries()) {
    const step = applyOne(text, edit, i + 1);
    if (!step.ok) return step;
    text = step.text;
  }
  return { ok: true, text };
}

function applyOne(text: string, edit: ExactEdit, index: number): EditResult {
  if (typeof edit.old !== 'string' || typeof edit.new !== 'string') return { ok: false, reason: `Edit ${index} needs "old" and "new" text.` };
  if (edit.old === '') return { ok: false, reason: `Edit ${index} has empty "old" text, so it would not know where to go.` };
  if (edit.old === edit.new) return { ok: false, reason: `Edit ${index} changes nothing.` };
  const first = text.indexOf(edit.old);
  if (first < 0) return { ok: false, reason: `Edit ${index} did not match: the text is not in the file.` };
  if (text.indexOf(edit.old, first + 1) >= 0) return { ok: false, reason: `Edit ${index} matched more than once; give more surrounding text so it matches one place.` };
  return { ok: true, text: text.slice(0, first) + edit.new + text.slice(first + edit.old.length) };
}
