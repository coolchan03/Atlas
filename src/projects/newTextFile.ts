/**
 * Names for a text or Markdown file made in Atlantis inside a project. The Add menu picks the kind, so the typed
 * name gets that extension; a different or missing extension is replaced. Pure, so the rules are tested directly.
 */

export type TextFileKind = 'markdown' | 'text';

const EXTENSION: Record<TextFileKind, string> = { markdown: '.md', text: '.txt' };

export const TEXT_FILE_HINT: Record<TextFileKind, string> = {
  markdown: 'Saved as a Markdown file (.md) in this project. Write it here, then tap Save.',
  text: 'Saved as a plain text file (.txt) in this project. Write it here, then tap Save.',
};

/** "Story bible" becomes "Story bible.md" (or ".txt"); "notes.txt" typed under Markdown becomes "notes.md". */
export function projectTextFileName(input: string, kind: TextFileKind): string {
  const clean = input.trim().replace(/[\\/]/g, '_');
  const base = clean.replace(/\.(md|markdown|txt)$/i, '').trim().slice(0, 76);
  if (!base) throw new Error('The file needs a name.');
  return `${base}${EXTENSION[kind]}`;
}
