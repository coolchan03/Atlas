/** Tracks running feature-check model probes so a timed-out check can stop generation before the next check starts. */
const activeProbes = new Set<AbortController>();

function stopProbeModels(): void {
  try {
    const { llmService } = require('../services/llm') as typeof import('../services/llm');
    if (typeof llmService.stopGeneration === 'function') void llmService.stopGeneration().catch(() => undefined);
  } catch { /* no local model */ }
  try {
    const { liteRTService } = require('../services/litert') as typeof import('../services/litert');
    if (typeof liteRTService.stopGeneration === 'function') void liteRTService.stopGeneration().catch(() => undefined);
  } catch { /* no LiteRT model */ }
}

/** Whether a model probe is running right now. */
export function hasActiveProbes(): boolean {
  return activeProbes.size > 0;
}

/** Stops the running probe's generation. The next check then starts with a free model. */
export function abortActiveProbes(): void {
  for (const controller of activeProbes) controller.abort();
}

/** Adds a probe controller until the returned cleanup is called; aborting it also stops the active engine. */
export function trackProbe(controller: AbortController): () => void {
  activeProbes.add(controller);
  const stop = () => stopProbeModels();
  controller.signal.addEventListener('abort', stop, { once: true });
  return () => {
    controller.signal.removeEventListener('abort', stop);
    activeProbes.delete(controller);
  };
}

let probeQueue: Promise<void> = Promise.resolve();

/** Runs model probes one at a time, so a late probe cannot collide with the next check. */
export async function serializeProbe<T>(work: () => Promise<T>): Promise<T> {
  const previous = probeQueue;
  let release!: () => void;
  probeQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}
