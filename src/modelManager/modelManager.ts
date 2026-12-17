/** Pure helpers for the Model Manager: each installed model's state in words, and memory use in a line. */
export type ModelState = 'loaded' | 'loading' | 'selected' | 'installed';

export interface ModelRowInput { id: string; name: string; fileSize: number; quantization?: string }

export function modelState(id: string, { activeId, loadedId, loading }: { activeId: string | null; loadedId: string | null; loading: boolean }): ModelState {
  if (loadedId === id) return 'loaded';
  if (activeId === id) return loading ? 'loading' : 'selected';
  return 'installed';
}

export const STATE_LABELS: Record<ModelState, string> = {
  loaded: 'Loaded and ready',
  loading: 'Loading...',
  selected: 'Chosen, loads when a chat needs it',
  installed: 'On this device',
};

/** Loaded first, then the chosen one, then the rest by name. */
export function sortModels<M extends ModelRowInput>(models: M[], ctx: { activeId: string | null; loadedId: string | null; loading: boolean }): M[] {
  const rank = (m: M) => ({ loaded: 0, loading: 1, selected: 1, installed: 2 })[modelState(m.id, ctx)];
  return [...models].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function memoryLine(u: { memoryUsed: number; memoryTotal: number; estimatedModelMemory: number } | null, fmt: (n: number) => string): string {
  if (!u || !u.memoryTotal) return 'Memory use is not available on this device.';
  const pct = Math.round((u.memoryUsed / u.memoryTotal) * 100);
  const models = u.estimatedModelMemory > 0 ? `, about ${fmt(u.estimatedModelMemory)} of it for models` : ', no model loaded';
  return `${fmt(u.memoryUsed)} of ${fmt(u.memoryTotal)} in use (${pct}%)${models}.`;
}

/** A plain reading of the last answer's speed, or nothing before the first answer. */
export function speedLine(s: { lastDecodeTokensPerSecond?: number; lastTokensPerSecond: number; lastTimeToFirstToken: number } | null): string | null {
  const tps = s ? (s.lastDecodeTokensPerSecond || s.lastTokensPerSecond) : 0;
  if (!s || !tps) return null;
  return `Last answer: ${tps.toFixed(1)} tokens a second, first word after ${s.lastTimeToFirstToken.toFixed(1)} s.`;
}
