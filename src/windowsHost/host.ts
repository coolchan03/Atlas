/**
 * The Windows app's extra helpers (desktop/lib/extras.cjs), reached through `atlasHost.ext`. On Android and the web there is no
 * host, `desktopExtrasAvailable()` is false, and the tools that need it are not offered.
 */
import type { QuickAskSettings } from '../quick/quickAskPolicy';

export interface QuickAskHostResult { ok: boolean; enabled?: boolean; shortcut?: string; error?: string }
export interface DesktopQuickAskHost {
  configure: (settings: Partial<QuickAskSettings>) => Promise<QuickAskHostResult>;
  open: () => Promise<boolean>;
  close: () => Promise<boolean>;
  openInWorkspace: (text: string) => Promise<boolean>;
  onOpenInWorkspace: (cb: (text: string) => void) => () => void;
}

type ExtHost = {
  ext?: (name: string, req?: Record<string, unknown>) => Promise<any>;
  onExtEvent?: (cb: (ev: { kind: string; line?: string }) => void) => () => void;
  quickAsk?: DesktopQuickAskHost;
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

/** True in the Windows app build that can register the Quick Ask shortcut and window. */
export const desktopQuickAskAvailable = (): boolean => typeof host()?.quickAsk?.configure === 'function';

/** Sends the saved shortcut and window settings to the Windows host. */
export async function configureDesktopQuickAsk(settings: Partial<QuickAskSettings>): Promise<QuickAskHostResult> {
  const api = host()?.quickAsk;
  if (!api?.configure) return { ok: false, error: 'Quick Ask works only in the Windows app.' };
  return api.configure(settings);
}

/** Hears a Quick Ask answer the person chose to open in the main chat window. */
export function onQuickAskOpenInWorkspace(cb: (text: string) => void): () => void {
  return host()?.quickAsk?.onOpenInWorkspace?.(cb) ?? (() => {});
}
