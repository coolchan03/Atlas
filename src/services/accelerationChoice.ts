import { median, relativeSpread, robustValue, tieBand } from './tuneStats';

/**
 * Picks one of several settings for one model from its own measurements: CPU or GPU, and speculative decoding on or off.
 * A setting is only eligible if it ran cleanly: any failed trial (a crash, a failed load, a fallback) disqualifies it, and
 * it needs at least two trials. Among eligible settings the faster robust tokens-per-second wins. When the two are within
 * the tie band, the one with clearly shorter median time to first token wins; otherwise the fallback keeps the seat. Without a stable run the answer is the fallback,
 * which is always a setting that works (CPU, or speculative decoding off).
 */
export type Backend = 'cpu' | 'gpu';
export interface Trial { loadMs: number; firstTokenMs: number; tokensPerSecond: number; failed: boolean }
export interface Choice<K extends string> { choice: K; reason: string }

const MIN_TRIALS = 2;

interface Summary<K extends string> { key: K; tokensPerSecond: number; firstTokenMs: number; spread: number }

function summarize<K extends string>(key: K, trials: readonly Trial[]): Summary<K> | string {
  if (trials.some((t) => t.failed)) return `${key} failed in a trial`;
  if (trials.length < MIN_TRIALS) return `${key} has ${trials.length} trial(s), needs ${MIN_TRIALS}`;
  const speeds = trials.map((t) => t.tokensPerSecond);
  return { key, tokensPerSecond: robustValue(speeds), firstTokenMs: median(trials.map((t) => t.firstTokenMs)), spread: relativeSpread(speeds) };
}

export function chooseOption<K extends string>(trials: Record<K, readonly Trial[]>, fallback: K): Choice<K> {
  const keys = Object.keys(trials) as K[];
  const results = keys.map((k) => summarize(k, trials[k]));
  const eligible = results.filter((s): s is Summary<K> => typeof s !== 'string');
  const excluded = results.filter((s): s is string => typeof s === 'string');
  if (!eligible.length) return { choice: fallback, reason: `No stable measurement (${excluded.join('; ')}). Using ${fallback}.` };
  if (eligible.length === 1) {
    const why = excluded.length ? ` (${excluded.join('; ')})` : '';
    return { choice: eligible[0].key, reason: `Only ${eligible[0].key} measured cleanly${why}.` };
  }
  const [a, b] = [...eligible].sort((x, y) => y.tokensPerSecond - x.tokensPerSecond);
  if (1 - b.tokensPerSecond / a.tokensPerSecond > tieBand(a.spread)) {
    return { choice: a.key, reason: `${a.key} is faster (${a.tokensPerSecond.toFixed(1)} vs ${b.tokensPerSecond.toFixed(1)} tokens/s).` };
  }
  const quicker = a.firstTokenMs <= b.firstTokenMs ? a : b;
  const other = quicker === a ? b : a;
  if (1 - quicker.firstTokenMs / other.firstTokenMs > tieBand(a.spread)) {
    return { choice: quicker.key, reason: `Speeds are within noise; ${quicker.key} starts answering sooner.` };
  }
  return { choice: fallback, reason: `Speeds are within noise and neither is clearly quicker to first token. Keeping ${fallback}.` };
}

/** CPU or GPU for one model. CPU is the fallback because it always works. */
export function chooseBackend(trials: Record<Backend, readonly Trial[]>): Choice<Backend> {
  return chooseOption(trials, 'cpu');
}

/** Speculative decoding on or off for one model. Off is the fallback. */
export function chooseSpeculative(trials: { on: readonly Trial[]; off: readonly Trial[] }): Choice<'on' | 'off'> {
  return chooseOption(trials, 'off');
}
