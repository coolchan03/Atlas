/**
 * OpenClaw on this same computer, reached through the Windows app's bridge to its command line (desktop/lib/openclawCli.cjs).
 * No address and no token are needed: if OpenClaw is installed, the task goes straight to it. OpenClaw keeps its own plugins,
 * agents and screen control; Atlas only sends the task and reads the answer. Only the Windows app has the bridge, so everywhere
 * else the lookup returns null and the caller uses the gateway address instead.
 */
export type LocalOpenClawResult =
  | { ok: true; text: string }
  | { ok: false; reason: string; message: string };

export interface LocalOpenClawStatus { installed: boolean; version: string; gatewayReady: boolean; detail: string }

interface Bridge {
  agent: (req: { task: string; agent?: string; session?: string; timeoutSec?: number }) => Promise<LocalOpenClawResult>;
  status: () => Promise<LocalOpenClawStatus>;
}

/** The bridge, or null when this is not the Windows app (or an older one without the command-line path). */
export function localBridge(): Bridge | null {
  const host = (globalThis as { atlasHost?: { openclaw?: Partial<Bridge> } }).atlasHost;
  const bridge = host?.openclaw;
  return bridge && typeof bridge.agent === 'function' && typeof bridge.status === 'function' ? (bridge as Bridge) : null;
}

/** One session name for everything Atlas sends, so OpenClaw keeps its own memory of the earlier turns across tasks. */
export const LOCAL_SESSION = 'atlas';

/** Sends one task. Returns null when there is no bridge, so the caller can fall back to the gateway address. */
export async function askLocalOpenClaw(task: string, agent = ''): Promise<LocalOpenClawResult | null> {
  const bridge = localBridge();
  if (!bridge) return null;
  try {
    return await bridge.agent({ task, agent: agent.trim() || undefined, session: LOCAL_SESSION });
  } catch (e) {
    return { ok: false, reason: 'failed', message: e instanceof Error ? e.message : 'OpenClaw could not be reached.' };
  }
}

/** Whether OpenClaw is installed here and its gateway answers; null when there is no bridge. */
export async function localOpenClawStatus(): Promise<LocalOpenClawStatus | null> {
  const bridge = localBridge();
  if (!bridge) return null;
  try { return await bridge.status(); } catch { return { installed: false, version: '', gatewayReady: false, detail: 'The check failed.' }; }
}
