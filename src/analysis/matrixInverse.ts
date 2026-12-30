/** Gauss-Jordan inverse with partial pivoting, for small design cross products. */
export function invertMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) throw new Error('Two columns carry the same information. Remove one.');
    [a[c], a[p]] = [a[p], a[c]];
    const lead = a[c][c];
    a[c] = a[c].map((x) => x / lead);
    for (let r = 0; r < n; r += 1) if (r !== c) { const f = a[r][c]; a[r] = a[r].map((x, j) => x - f * a[c][j]); }
  }
  return a.map((row) => row.slice(n));
}
