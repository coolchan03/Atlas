/**
 * A short line-by-line view of what a change does to a file, for the chat and for the approval card: removed lines start
 * with "- ", added lines with "+ ". Lines both versions share at the start and end are skipped, and a long change is cut to
 * a set number of lines with a count of the rest. Pure. The matching itself is the shared utils/lineChanges.
 */
import { lineChanges } from '../utils/lineChanges';

/** Middles longer than this (in lines, either side) are shown as a block replaced, since matching them line by line costs too much. */
const MATCH_LIMIT = 400;

export interface FileChange { path: string; before: string | null; after: string }
export interface DiffSummary { added: number; removed: number; lines: string[] }

/** The text's lines; a newline at the very end closes the last line rather than starting an empty one. */
const linesOf = (text: string): string[] => (text === '' ? [] : text.replace(/\n$/, '').split('\n'));

/** The change from `before` (null for a new file) to `after`, as "- " and "+ " lines in file order. */
export function diffLines(before: string | null, after: string): DiffSummary {
  const { changes } = lineChanges(before === null ? [] : linesOf(before), linesOf(after), (x, y) => x <= MATCH_LIMIT && y <= MATCH_LIMIT);
  const added = changes.filter((c) => c.kind === 'added').length;
  return { added, removed: changes.length - added, lines: changes.map((c) => `${c.kind === 'added' ? '+' : '-'} ${c.line}`) };
}

/** The changes to show, file by file, cut to `maxLines` lines of changes in all. */
export function changesText(changes: FileChange[], maxLines = 40): string {
  const parts: string[] = [];
  let left = maxLines;
  for (const change of changes) {
    const diff = diffLines(change.before, change.after);
    if (!diff.added && !diff.removed) continue;
    const head = `${change.path}${change.before === null ? ' (new file)' : ''}: +${diff.added} -${diff.removed}`;
    const shown = diff.lines.slice(0, Math.max(0, left)).map((l) => (l.length > 160 ? `${l.slice(0, 160)}...` : l));
    left -= shown.length;
    const more = diff.lines.length - shown.length;
    parts.push([head, ...shown, ...(more > 0 ? [`(${more} more changed lines not shown)`] : [])].join('\n'));
  }
  return parts.join('\n\n');
}

/** One short line per changed file, with counts only, for the chat: the lines themselves are shown in Agent activity. */
export function changeCounts(changes: FileChange[]): string {
  return changes
    .map((c) => ({ c, d: diffLines(c.before, c.after) }))
    .filter(({ d }) => d.added || d.removed)
    .map(({ c, d }) => `${c.path}: +${d.added} -${d.removed}${c.before === null ? ' (new file)' : ''}`)
    .join('\n');
}
