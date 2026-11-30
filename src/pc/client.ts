/** The one way Atlas screens and tools ask the Windows app to do something. Every call is still checked and asked about by the app's main process. */
import { controlHost } from './host';

type Tap = (action: string, args: Record<string, unknown>) => void;
let tap: Tap | null = null;
/** The macro recorder listens here; it is told about each call that worked. */
export const setCallTap = (t: Tap | null): void => { tap = t; };

export async function pcCall(action: string, args: Record<string, unknown>): Promise<unknown> {
  const host = controlHost();
  if (!host) throw new Error('This is only available in the Atlas app for Windows.');
  const r = await host.call(action, args);
  if (!r.ok) throw new Error(r.error);
  try { tap?.(action, args); } catch { /* a recorder problem must not break the call */ }
  return r.result;
}
