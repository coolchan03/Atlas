/**
 * A short line-by-line view of what a change does to a file, for the chat and for the approval card: removed lines start
 * with "- ", added lines with "+ ". Lines both versions share at the start and end are skipped, and a long change is cut to
 * a set number of lines with a count of the rest. Pure.
 */

/** Middles longer than this (in lines, either side) are shown as a block replaced, since matching them line by line costs too much. */
const MATCH_LIMIT = 400;

export interface FileChange { path: string; before: string | null; after: string }
export interface DiffSummary { added: number; removed: number; lines: string[] }

/** The lines of the middle part both sides share, in order (longest common subsequence). */
function commonLines(a: string[], b: string[]): boolean[][] {
  const keepA = new Array<boolean>(a.length).fill(false);
  const keepB = new Array<boolean>(b.length).fill(false);
  const n = a.length; const m = b.length;
  const table: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  let i = 0; let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { keepA[i] = true; keepB[j] = true; i++; j++; } else if (table[i + 1][j] >= table[i][j + 1]) i++; else j++;
  }
  return [keepA, keepB];
}

/** The change from `before` (null for a new file) to `after`, as "- " and "+ " lines in file order. */
/** The text's lines; a newline at the very end closes the last line rather than starting an empty one. */
const linesOf = (text: string): string[] => (text === '' ? [] : text.replace(/\n$/, '').split('\n'));

export function diffLines(before: string | null, after: string): DiffSummary {
  const a = before === null ? [] : linesOf(before);
  const b = linesOf(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length; let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const midA = a.slice(start, endA); const midB = b.slice(start, endB);
  const lines: string[] = [];
  if (midA.length > MATCH_LIMIT || midB.length > MATCH_LIMIT) {
    midA.forEach((l) => lines.push(`- ${l}`));
    midB.forEach((l) => lines.push(`+ ${l}`));
    return { added: midB.length, removed: midA.length, lines };
  }
  const [keepA, keepB] = commonLines(midA, midB);
  let i = 0; let j = 0; let added = 0; let removed = 0;
  while (i < midA.length || j < midB.length) {
    if (i < midA.length && !keepA[i]) { lines.push(`- ${midA[i++]}`); removed++; continue; }
    if (j < midB.length && !keepB[j]) { lines.push(`+ ${midB[j++]}`); added++; continue; }
    i++; j++;
  }
  return { added, removed, lines };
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
