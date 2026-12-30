/** Normal and chi-square tail probabilities, from the regularized incomplete gamma function. */
function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const k of c) { y += 1; ser += k / y; }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Upper tail Q(a, x): series for small x, continued fraction otherwise. */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let total = term;
    for (let n = 1; n < 500; n += 1) { term *= x / (a + n); total += term; if (Math.abs(term) < Math.abs(total) * 1e-14) break; }
    return Math.max(0, 1 - total * front);
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-14) break;
  }
  return front * h;
}

export const chiSquareUpper = (statistic: number, df: number): number => gammaQ(df / 2, statistic / 2);
export const normalTwoSided = (z: number): number => gammaQ(0.5, (z * z) / 2);
export const normalCdf = (z: number): number => (z >= 0 ? 1 - normalTwoSided(z) / 2 : normalTwoSided(z) / 2);

export function normalQuantile(p: number): number {
  let low = -10;
  let high = 10;
  for (let i = 0; i < 100; i += 1) { const mid = (low + high) / 2; if (normalCdf(mid) < p) low = mid; else high = mid; }
  return (low + high) / 2;
}

/** A small seeded generator, so the same inputs always give the same answer. */
export function seeded(seed: number): () => number {
  let a = (Math.trunc(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
