import { boundText } from './util';

const MAX_DIFF_LINES = 400;

/** A small line diff for write previews. It is intentionally bounded; huge files get a summary, not an unbounded diff. */
export function buildDiffPreview(input: { filePath: string; before: string; after: string; maxChars?: number }): { text: string; added: number; removed: number; truncated: boolean } {
  const { filePath, before, after } = input;
  const maxChars = input.maxChars ?? 16_000;
  if (before === after) return { text: 'No changes.', added: 0, removed: 0, truncated: false };
  const oldLines = before.split(/\r?\n/);
  const newLines = after.split(/\r?\n/);
  const bounded = oldLines.length > MAX_DIFF_LINES || newLines.length > MAX_DIFF_LINES;
  const a = oldLines.slice(0, MAX_DIFF_LINES);
  const b = newLines.slice(0, MAX_DIFF_LINES);
  const rows = lcsDiff(a, b);
  let added = 0;
  let removed = 0;
  const body = rows.map((row) => {
    if (row.kind === 'add') added += 1;
    else if (row.kind === 'remove') removed += 1;
    return `${row.kind === 'add' ? '+' : row.kind === 'remove' ? '-' : ' '}${row.text}`;
  });
  if (bounded) body.push('… [diff cut: file has more than 400 lines]');
  const full = [`--- a/${filePath}`, `+++ b/${filePath}`, ...body].join('\n');
  const cut = boundText(full, maxChars);
  return { text: cut.text, added, removed, truncated: cut.truncated || bounded };
}

type Row = { kind: 'same' | 'add' | 'remove'; text: string };

function lcsDiff(a: string[], b: string[]): Row[] {
  const rows: Row[] = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    rows.push({ kind: 'same', text: a[start] });
    start += 1;
  }
  let endA = a.length;
  let endB = b.length;
  const tail: Row[] = [];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
    tail.unshift({ kind: 'same', text: a[endA] });
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if (!midA.length) {
    rows.push(...midB.map((text) => ({ kind: 'add' as const, text })));
  } else if (!midB.length) {
    rows.push(...midA.map((text) => ({ kind: 'remove' as const, text })));
  } else if (midA.length * midB.length > 160_000) {
    rows.push(...midA.map((text) => ({ kind: 'remove' as const, text })));
    rows.push(...midB.map((text) => ({ kind: 'add' as const, text })));
  } else {
    rows.push(...lcsTable(midA, midB));
  }
  rows.push(...tail);
  return rows;
}

function lcsTable(a: string[], b: string[]): Row[] {
  const m = a.length;
  const n = b.length;
  const table: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const rows: Row[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rows.push({ kind: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      rows.push({ kind: 'remove', text: a[i] });
      i += 1;
    } else {
      rows.push({ kind: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < m) { rows.push({ kind: 'remove', text: a[i] }); i += 1; }
  while (j < n) { rows.push({ kind: 'add', text: b[j] }); j += 1; }
  return rows;
}
