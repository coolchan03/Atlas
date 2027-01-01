/** Pure value helpers shared by the Model Settings sections. */

/** Clamp a number into a closed range. */
export function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Return a finite stored value clamped to the allowed range, or the fallback when it is missing or invalid. */
export function boundedValue(
  value: number | null | undefined,
  fallback: number,
  bounds: { min: number; max: number },
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return clampValue(value, bounds.min, bounds.max);
}

/** Context sizes use whole K values when exact, one decimal when not, and raw numbers below 1K. */
export function formatContextValue(value: number): string {
  if (value < 1024) return String(value);
  const k = value / 1024;
  return Number.isInteger(k) ? `${k}K` : `${k.toFixed(1)}K`;
}
