/** Distribution tails and critical values used by the shared analysis tests. Pure math only. */
import { regularizedIncompleteBeta, studentTCdf, studentTPValue, studentTQuantile } from './matrix';

export { studentTCdf, studentTPValue, studentTQuantile };

/** Upper-tail p-value P(F >= value) for an F distribution with df1 and df2 degrees of freedom. */
export function fUpperTail(value: number, df1: number, df2: number): number {
  if (!(df1 > 0 && df2 > 0) || !Number.isFinite(df1) || !Number.isFinite(df2)) return NaN;
  if (!Number.isFinite(value)) return value > 0 ? 0 : 1;
  if (value <= 0) return 1;
  const x = df2 / (df2 + df1 * value);
  const tail = regularizedIncompleteBeta(x, df2 / 2, df1 / 2);
  return Math.max(0, Math.min(1, tail));
}

/** Critical value of the F distribution for an upper tail probability p in (0, 1). */
export function fQuantile(p: number, df1: number, df2: number): number {
  if (!(p > 0 && p < 1) || !(df1 > 0 && df2 > 0)) return NaN;
  let low = 0;
  let high = 1;
  while (fUpperTail(high, df1, df2) > p && high < 1e12) high *= 2;
  for (let i = 0; i < 100; i += 1) {
    const mid = (low + high) / 2;
    if (fUpperTail(mid, df1, df2) > p) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Two-sided p-value for a correlation t statistic. */
export function correlationPValue(statistic: number, df: number): number {
  return studentTPValue(statistic, df);
}
