/**
 * Small dense linear algebra for ordinary least squares. Regression is solved with Householder QR
 * and column pivoting, never by forming and inverting X'X. X'X is only used through R^-1 after QR
 * for standard errors, leverage and influence diagnostics.
 */

export interface Reflector {
  index: number;
  vector: number[];
  norm2: number;
}

export interface QrDecomposition {
  /** Upper triangular R in the top rows; entries below the diagonal are zero. */
  r: number[][];
  /** perm[j] is the original column index of pivot column j. */
  perm: number[];
  /** Number of independent columns found by column-pivoted QR. */
  rank: number;
  reflectors: Reflector[];
}

/** Householder QR with column pivoting. The input matrix is copied. */
export function qrDecompose(input: number[][], tolerance = 1e-10): QrDecomposition {
  const rows = input.length;
  const cols = rows ? input[0].length : 0;
  const qr = input.map((row) => [...row]);
  const perm = Array.from({ length: cols }, (_, i) => i);
  const reflectors: Reflector[] = [];
  const steps = Math.min(rows, cols);
  let maxDiagonal = 0;

  for (let k = 0; k < steps; k += 1) {
    let pivot = k;
    let bestNorm = -1;
    for (let j = k; j < cols; j += 1) {
      let sum = 0;
      for (let i = k; i < rows; i += 1) sum += qr[i][j] * qr[i][j];
      if (sum > bestNorm) { bestNorm = sum; pivot = j; }
    }
    if (pivot !== k) {
      for (let i = 0; i < rows; i += 1) {
        const swap = qr[i][k];
        qr[i][k] = qr[i][pivot];
        qr[i][pivot] = swap;
      }
      const swapPerm = perm[k];
      perm[k] = perm[pivot];
      perm[pivot] = swapPerm;
    }
    const norm = Math.sqrt(Math.max(0, bestNorm));
    if (norm <= 0) break;
    const alpha = qr[k][k] >= 0 ? -norm : norm;
    const vector: number[] = [];
    for (let i = k; i < rows; i += 1) vector.push(qr[i][k]);
    vector[0] -= alpha;
    let norm2 = 0;
    for (const value of vector) norm2 += value * value;
    if (norm2 <= 0) break;

    for (let j = k; j < cols; j += 1) {
      let dot = 0;
      for (let i = k; i < rows; i += 1) dot += vector[i - k] * qr[i][j];
      const factor = (2 * dot) / norm2;
      for (let i = k; i < rows; i += 1) qr[i][j] -= factor * vector[i - k];
    }
    qr[k][k] = alpha;
    for (let i = k + 1; i < rows; i += 1) qr[i][k] = 0;
    reflectors.push({ index: k, vector, norm2 });
    maxDiagonal = Math.max(maxDiagonal, Math.abs(alpha));
  }

  const threshold = tolerance * Math.max(1, maxDiagonal);
  let rank = 0;
  for (let k = 0; k < steps; k += 1) {
    if (Math.abs(qr[k][k]) > threshold) rank += 1;
    else break;
  }
  return { r: qr, perm, rank, reflectors };
}

/** Apply Q' to a vector using the stored Householder reflectors. */
export function applyQt(decomposition: QrDecomposition, vector: number[]): number[] {
  const out = [...vector];
  for (const step of decomposition.reflectors) {
    let dot = 0;
    for (let i = 0; i < step.vector.length; i += 1) dot += step.vector[i] * out[step.index + i];
    const factor = (2 * dot) / step.norm2;
    for (let i = 0; i < step.vector.length; i += 1) out[step.index + i] -= factor * step.vector[i];
  }
  return out;
}

/** Solve the leading rank x rank upper triangular system R z = rhs. */
export function solveUpper(r: number[][], rhs: number[], rank: number): number[] {
  const z = new Array<number>(rank).fill(0);
  for (let i = rank - 1; i >= 0; i -= 1) {
    let sum = rhs[i];
    for (let j = i + 1; j < rank; j += 1) sum -= r[i][j] * z[j];
    const diagonal = r[i][i];
    if (Math.abs(diagonal) <= 1e-15) throw new Error('The model matrix is singular and cannot be solved.');
    z[i] = sum / diagonal;
  }
  return z;
}

/** Inverse of the leading rank x rank upper triangular block of R. */
export function invertUpper(r: number[][], rank: number): number[][] {
  const inv = Array.from({ length: rank }, () => new Array<number>(rank).fill(0));
  for (let j = 0; j < rank; j += 1) {
    inv[j][j] = 1 / r[j][j];
    for (let i = j - 1; i >= 0; i -= 1) {
      let sum = 0;
      for (let k = i + 1; k <= j; k += 1) sum += r[i][k] * inv[k][j];
      inv[i][j] = -sum / r[i][i];
    }
  }
  return inv;
}

/** Product A B for dense matrices. */
export function multiply(a: number[][], b: number[][]): number[][] {
  const rows = a.length;
  const inner = b.length;
  const cols = inner ? b[0].length : 0;
  return Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    for (let k = 0; k < inner; k += 1) {
      const factor = a[i][k];
      if (factor === 0) continue;
      for (let j = 0; j < cols; j += 1) row[j] += factor * b[k][j];
    }
    return row;
  });
}

/** R^-1 (R^-1)' = (R'R)^-1 for an upper triangular R. */
export function inverseCrossProduct(rInv: number[][]): number[][] {
  const rank = rInv.length;
  return Array.from({ length: rank }, (_, i) => {
    const row = new Array<number>(rank).fill(0);
    for (let j = 0; j < rank; j += 1) {
      let sum = 0;
      for (let k = Math.max(i, j); k < rank; k += 1) sum += rInv[i][k] * rInv[j][k];
      row[j] = sum;
    }
    return row;
  });
}

/* ---------- Student t distribution (regularized incomplete beta) ---------- */

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

function logGamma(value: number): number {
  if (value < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * value)) - logGamma(1 - value);
  const z = value - 1;
  let sum = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i += 1) sum += LANCZOS[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

function betaFraction(a: number, b: number, x: number): number {
  const tiny = 1e-300;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 3e-14) break;
  }
  return h;
}

/** Regularized incomplete beta function I_x(a, b), shared by the t and F distribution helpers. */
export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (front * betaFraction(a, b, x)) / a;
  return 1 - (front * betaFraction(b, a, 1 - x)) / b;
}

const regularizedBeta = regularizedIncompleteBeta;

/** Two-sided tail helper: P(T <= t) for Student t with df degrees of freedom. */
export function studentTCdf(t: number, df: number): number {
  if (df <= 0) return NaN;
  if (!Number.isFinite(t)) return t > 0 ? 1 : 0;
  const x = df / (df + t * t);
  const tail = 0.5 * regularizedBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

/** Quantile of the Student t distribution for p in (0, 1), found by bisection on the CDF. */
export function studentTQuantile(p: number, df: number): number {
  if (!(p > 0 && p < 1) || df <= 0) return NaN;
  if (p === 0.5) return 0;
  if (p < 0.5) return -studentTQuantile(1 - p, df);
  let low = 0;
  let high = 1;
  while (studentTCdf(high, df) < p && high < 1e12) high *= 2;
  for (let i = 0; i < 100; i += 1) {
    const mid = (low + high) / 2;
    if (studentTCdf(mid, df) < p) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Two-sided p-value for a t statistic. */
export function studentTPValue(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.min(1, 2 * (1 - studentTCdf(Math.abs(t), df))));
}
