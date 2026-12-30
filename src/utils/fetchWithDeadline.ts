/**
 * fetch with a time limit. React Native's Android network client has none of its own, so a server that accepts the
 * connection and never answers would leave the caller waiting until the app is closed. The limit covers the answer's
 * body too: the timer keeps running after the headers arrive, and aborting a finished request does nothing.
 */
export const DEFAULT_DEADLINE_MS = 30_000;

export async function fetchWithDeadline(url: string, init: RequestInit = {},
  { ms = DEFAULT_DEADLINE_MS, fetchImpl = fetch }: { ms?: number; fetchImpl?: typeof fetch } = {}): Promise<Response> {
  const controller = new AbortController();
  const outer = init.signal;
  if (outer?.aborted) controller.abort();
  const stop = () => controller.abort();
  outer?.addEventListener?.('abort', stop);
  let late = false;
  const timer = setTimeout(() => { late = true; controller.abort(); }, ms);
  // Node (desktop tests) must not stay alive for a finished request; React Native timers have no unref.
  (timer as unknown as { unref?: () => void }).unref?.();
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    clearTimeout(timer);
    if (late) throw new Error(`The server did not answer within ${Math.round(ms / 1000)} seconds.`);
    throw error;
  }
}
