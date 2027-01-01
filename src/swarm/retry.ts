/** Retry delay helpers. Kept pure so tests prove bounded attempts and backoff. */
import type { SwarmRetryConfig } from './types';

export const DEFAULT_RETRY_CONFIG: SwarmRetryConfig = { maxRetries: 0, baseDelayMs: 250, maxDelayMs: 4000 };

/** Delay before attempt `attempt + 1` after attempt `attempt` failed (1-based). No delay after the last attempt. */
export function retryDelayMs(attempt: number, config: Pick<SwarmRetryConfig, 'baseDelayMs' | 'maxDelayMs'>): number {
  if (attempt < 1) return 0;
  const base = Math.max(0, Math.min(config.baseDelayMs, config.maxDelayMs));
  if (base === 0) return 0;
  return Math.min(config.maxDelayMs, base * (2 ** (attempt - 1)));
}

/** Total attempts allowed for a task, bounded by the run retry config and a per-task override. */
export function maxAttemptsFor(taskRetries: number | undefined, runConfig: SwarmRetryConfig): number {
  const retries = Number.isFinite(taskRetries) ? Math.max(0, Math.floor(taskRetries as number)) : runConfig.maxRetries;
  return 1 + Math.min(10, retries);
}

export function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Aborted')); return; }
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(new Error('Aborted')); };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
