/**
 * The Windows app's extra helpers (desktop/lib/extras.cjs), reached through `atlasHost.ext`. On Android and the web there is no
 * host, `desktopExtrasAvailable()` is false, and the tools that need it are not offered.
 */
type ExtHost = {
  ext?: (name: string, req?: Record<string, unknown>) => Promise<any>;
  onExtEvent?: (cb: (ev: { kind: string; line?: string }) => void) => () => void;
};

const host = (): ExtHost | undefined => (globalThis as { atlasHost?: ExtHost }).atlasHost;

/** True in the Windows app build that carries the extra helpers. */
export const desktopExtrasAvailable = (): boolean => typeof host()?.ext === 'function';

/** Calls one helper. Throws the helper's own sentence when it refuses, or a plain one off Windows. */
export async function callDesktop<T = any>(name: string, req: Record<string, unknown> = {}): Promise<T> {
  const ext = host()?.ext;
  if (!ext) throw new Error('This only works in the Windows app.');
  return ext(name, req);
}

/** Listens to progress lines from long helper jobs (the SearXNG setup). Returns the unsubscribe call. */
export function onDesktopEvent(cb: (ev: { kind: string; line?: string }) => void): () => void {
  return host()?.onExtEvent?.(cb) ?? (() => {});
}
