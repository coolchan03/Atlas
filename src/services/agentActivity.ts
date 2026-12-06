/**
 * What the agent has done in the browser and the code playground, newest first.
 * The one owner of this log: the tools record into it, and the activity screen reads it.
 * Kept in memory only and capped, so it cannot grow without limit.
 */

export type ActivityStatus = 'done' | 'declined' | 'failed';

export interface ActivityEntry {
  id: number;
  at: number;
  /** Which kind of work: a browser action or a code run. */
  area: 'browser' | 'code';
  /** The tool name, e.g. browse_click or run_code. */
  tool: string;
  /** One line for the person: the address, the element pressed, the first line of code. */
  summary: string;
  status: ActivityStatus;
  /** The result or the error, cut short, for reading later. */
  detail: string;
}

export const MAX_ACTIVITY = 200;
const DECLINED = /^The person did not allow it/;

class AgentActivityLog {
  private entries: ActivityEntry[] = [];
  private listeners = new Set<() => void>();
  private seq = 0;

  /** The entries as they stand; a new array each time they change, so React can compare by reference. */
  snapshot = (): ActivityEntry[] => this.entries;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  record(entry: Omit<ActivityEntry, 'id' | 'at'>): void {
    const next: ActivityEntry = { ...entry, id: ++this.seq, at: Date.now(), detail: entry.detail.slice(0, 600) };
    this.entries = [next, ...this.entries].slice(0, MAX_ACTIVITY);
    this.listeners.forEach((l) => l());
  }

  clear(): void {
    this.entries = [];
    this.listeners.forEach((l) => l());
  }
}

export const agentActivity = new AgentActivityLog();

/**
 * Runs one tool call and records what happened. A thrown error is recorded as failed and rethrown,
 * so the model still gets the error. A result that says the person declined is recorded as declined.
 */
export async function withActivity(call: {
  area: ActivityEntry['area'];
  tool: string;
  summary: string;
  run: () => Promise<string>;
  /** True when a returned result is a failure the model is told about (for example a program that threw). */
  failed?: (result: string) => boolean;
}): Promise<string> {
  const { area, tool, summary, run, failed } = call;
  try {
    const result = await run();
    const status: ActivityStatus = DECLINED.test(result) ? 'declined' : failed?.(result) ? 'failed' : 'done';
    agentActivity.record({ area, tool, summary, status, detail: result });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    agentActivity.record({ area, tool, summary, status: 'failed', detail: message });
    throw e;
  }
}
