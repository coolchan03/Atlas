/** Versioned drafts: each save is kept, and any two versions can be compared line by line. */

export interface DraftVersion { n: number; text: string; savedAt: string }
export interface DiffLine { kind: 'added' | 'removed' | 'same'; text: string }

/** Line diff from the longest common subsequence. Pure. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { out.push({ kind: 'removed', text: a[i] }); i++; }
    else { out.push({ kind: 'added', text: b[j] }); j++; }
  }
  while (i < a.length) out.push({ kind: 'removed', text: a[i++] });
  while (j < b.length) out.push({ kind: 'added', text: b[j++] });
  return out;
}

export class DraftHistory {
  private versions: DraftVersion[] = [];

  constructor(private readonly clock: () => Date = () => new Date()) {}

  /** Keeps the text as the next version and returns it. */
  save(text: string): DraftVersion {
    const version = { n: this.versions.length + 1, text, savedAt: this.clock().toISOString() };
    this.versions.push(version);
    return version;
  }

  list(): DraftVersion[] {
    return [...this.versions];
  }

  /** Diff between two saved versions by number. Throws when a number has not been saved. */
  diff(fromN: number, toN: number): DiffLine[] {
    const from = this.versions[fromN - 1];
    const to = this.versions[toN - 1];
    if (!from || !to) throw new Error(`No draft version ${from ? toN : fromN}`);
    return diffLines(from.text, to.text);
  }
}
