/**
 * The one line-diff used across the app: artifact revision comparison, the code viewer and coding change summaries all call this.
 * Lines both sides share at the start and end are skipped. The middle is matched line by line (longest common subsequence)
 * when `fits` allows it; otherwise it is shown as a block removed and a block added. Within a changed run, removed lines come
 * before added lines. Pure.
 */
export interface LineChange { kind: 'added' | 'removed'; line: string }
export interface LineChanges { changes: LineChange[]; exact: boolean }

export function lineChanges(a: readonly string[], b: readonly string[], fits: (removed: number, added: number) => boolean): LineChanges {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length; let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const x = a.slice(start, endA); const y = b.slice(start, endB);
  const changes: LineChange[] = [];
  if (!fits(x.length, y.length)) {
    x.forEach((line) => changes.push({ kind: 'removed', line }));
    y.forEach((line) => changes.push({ kind: 'added', line }));
    return { changes, exact: !x.length || !y.length };
  }
  const width = y.length + 1;
  const table = new Uint32Array((x.length + 1) * width);
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      table[i * width + j] = x[i] === y[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  let i = 0; let j = 0;
  let removed: string[] = []; let added: string[] = [];
  const flush = () => {
    removed.forEach((line) => changes.push({ kind: 'removed', line }));
    added.forEach((line) => changes.push({ kind: 'added', line }));
    removed = []; added = [];
  };
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { flush(); i++; j++; continue; }
    if (i < x.length && (j === y.length || table[(i + 1) * width + j] >= table[i * width + j + 1])) removed.push(x[i++]);
    else added.push(y[j++]);
  }
  flush();
  return { changes, exact: true };
}
