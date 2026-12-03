/** GnuCash values are exact rationals. Negative denominators mean multiplication. */
export interface Rational { n: bigint; d: bigint }
const ZERO = BigInt(0);
const ONE = BigInt(1);
const abs = (n: bigint) => n < ZERO ? -n : n;
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a); b = abs(b);
  while (b !== ZERO) { const r = a % b; a = b; b = r; }
  return a || ONE;
}
function reduced(n: bigint, d: bigint): Rational {
  if (d <= ZERO) throw new Error('Invalid rational denominator.');
  const g = gcd(n, d);
  const r = { n: n / g, d: d / g };
  if (r.n.toString().length > 256 || r.d.toString().length > 256) throw new Error('Exact arithmetic limit exceeded.');
  return r;
}
export const zero = (): Rational => ({ n: ZERO, d: ONE });
export function rational(text: string): Rational {
  const m = /^(-?\d{1,19})\/(-?\d{1,19})$/.exec(text);
  if (!m) throw new Error('Invalid GnuCash amount.');
  const n = BigInt(m[1]), d = BigInt(m[2]);
  return d < ZERO ? reduced(n * -d, ONE) : reduced(n, d);
}
export function add(a: Rational, b: Rational): Rational {
  const g = gcd(a.d, b.d);
  return reduced(a.n * (b.d / g) + b.n * (a.d / g), a.d * (b.d / g));
}
export const negate = (a: Rational): Rational => ({ n: -a.n, d: a.d });
export const isZero = (a: Rational): boolean => a.n === ZERO;
export const sign = (a: Rational): number => a.n < ZERO ? -1 : a.n > ZERO ? 1 : 0;
/** Exact terminating decimal if possible; otherwise show the fraction, never round silently. */
export function display(a: Rational): string {
  let den = a.d;
  const two = BigInt(2), five = BigInt(5), ten = BigInt(10);
  while (den % two === ZERO) den /= two;
  while (den % five === ZERO) den /= five;
  if (den !== ONE) return `${a.n}/${a.d}`;
  let digits = 2, scale = BigInt(100);
  while (scale % a.d !== ZERO && digits < 12) { scale *= ten; digits++; }
  if (scale % a.d !== ZERO) return `${a.n}/${a.d}`;
  const number = (abs(a.n) * scale / a.d).toString().padStart(digits + 1, '0');
  return `${a.n < ZERO ? '-' : ''}${number.slice(0, -digits)}.${number.slice(-digits)}`;
}
/** Build a reduced rational from big-integer parts. Used for intermediate products that exceed the text parser's limit. */
export function ratio(n: bigint, d: bigint): Rational {
  return d < ZERO ? reduced(-n, -d) : reduced(n, d);
}
