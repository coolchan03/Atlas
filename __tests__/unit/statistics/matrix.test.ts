import {
  applyQt, inverseCrossProduct, invertUpper, multiply, qrDecompose, solveUpper, studentTCdf,
  studentTPValue, studentTQuantile,
} from '../../../src/statistics/matrix';

describe('Householder QR', () => {
  it('solves a full rank least squares system through Q and R without normal equations', () => {
    const a = [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5]];
    const y = [2, 4, 5, 4, 5];
    const qr = qrDecompose(a);
    expect(qr.rank).toBe(2);
    const z = solveUpper(qr.r, applyQt(qr, y), 2);
    // Column pivoting puts the larger-norm x column first, so z follows the pivot order.
    expect(z[0]).toBeCloseTo(0.6, 10);
    expect(z[1]).toBeCloseTo(2.2, 10);
  });

  it('detects a collinear column with column pivoting and keeps only independent terms', () => {
    const a = [[1, 1, 2], [1, 2, 4], [1, 3, 6], [1, 4, 8]];
    const qr = qrDecompose(a);
    expect(qr.rank).toBe(2);
    expect(qr.perm).toHaveLength(3);
  });

  it('reports a zero matrix as rank 0 without throwing', () => {
    const qr = qrDecompose([[0, 0], [0, 0], [0, 0]]);
    expect(qr.rank).toBe(0);
  });

  it('inverts an upper triangular R and builds (R\'R)^-1', () => {
    const r = [[2, 1, -1], [0, 3, 2], [0, 0, 4]];
    const inv = invertUpper(r, 3);
    const product = multiply(r, inv);
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) expect(product[i][j]).toBeCloseTo(i === j ? 1 : 0, 12);
    }
    const bread = inverseCrossProduct(inv);
    expect(bread[0][0]).toBeGreaterThan(0);
    expect(bread[2][2]).toBeGreaterThan(0);
    expect(bread[0][1]).toBeCloseTo(bread[1][0], 12);
  });
});

describe('Student t distribution', () => {
  it('matches known critical values', () => {
    expect(studentTQuantile(0.975, 10)).toBeCloseTo(2.228138852, 6);
    expect(studentTQuantile(0.975, 3)).toBeCloseTo(3.182446305, 6);
    expect(studentTQuantile(0.975, 1)).toBeCloseTo(12.70620474, 4);
    expect(studentTQuantile(0.995, 5)).toBeCloseTo(4.032142984, 6);
    expect(studentTQuantile(0.95, 1)).toBeCloseTo(6.313751515, 5);
    expect(studentTQuantile(0.025, 10)).toBeCloseTo(-2.228138852, 6);
  });

  it('computes CDF and two-sided p-values', () => {
    expect(studentTCdf(0, 7)).toBeCloseTo(0.5, 12);
    expect(studentTCdf(2.228138852, 10)).toBeCloseTo(0.975, 6);
    expect(studentTCdf(-2.228138852, 10)).toBeCloseTo(0.025, 6);
    expect(studentTPValue(2.228138852, 10)).toBeCloseTo(0.05, 6);
    expect(studentTPValue(0, 10)).toBeCloseTo(1, 10);
  });
});
