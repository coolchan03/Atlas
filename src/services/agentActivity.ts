/**
 * What the agent has done in the browser and the code playground, newest first, and what it is doing now.
 * The one owner of this log and of the stop control: the tools record into it, the activity screen and the
 * status banner read it, and the browser and the playground listen for a stop.
 * Kept in memory only and capped, so it cannot grow without limit.
 */

export type ActivityStatus = 'done' | 'declined' | 'failed';
export type ActivityArea = 'browser' | 'code' | 'github';

export interface ActivityEntry {
  id: number;
  at: number;
  /** Which kind of work: a browser action or a code run. */
  area: ActivityArea;
  /** The tool name, e.g. browse_click or run_code. */
  tool: string;
  /** One line for the person: the address, the element pressed, the first line of code. */
  summary: string;
  status: ActivityStatus;
  /** The result or the error, cut short, for reading later. */
  detail: string;
}

/** A tool call that has started and not yet finished. */
export interface ActiveCall {
  id: number;
  area: ActivityArea;
  tool: string;
  summary: string;
}

export const MAX_ACTIVITY = 200;
/** After the person presses Stop, the agent may not browse or run code for this long. */
export const STOP_COOLDOWN_MS = 2 * 60_000;
export const STOPPED_MESSAGE = 'The person stopped the agent. Do not browse or run code again unless they ask you to.';
const DECLINED = /^The person did not allow it/;

class AgentActivityLog {
  private entries: ActivityEntry[] = [];
  private active: ActiveCall[] = [];
  private listeners = new Set<() => void>();
  private stopListeners = new Set<() => void>();
  private seq = 0;
  private stoppedUntil = 0;

  /** The entries as they stand; a new array each time they change, so React can compare by reference. */
  snapshot = (): ActivityEntry[] => this.entries;
  /** The calls running right now. */
  activeSnapshot = (): ActiveCall[] => this.active;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** Called when the person presses Stop. Each browser or playground piece cancels what it is doing. */
  onStop = (listener: () => void): (() => void) => {
    this.stopListeners.add(listener);
    return () => { this.stopListeners.delete(listener); };
  };

  isStopped(now = Date.now()): boolean {
    return now < this.stoppedUntil;
  }

  stop(now = Date.now()): void {
    this.stoppedUntil = now + STOP_COOLDOWN_MS;
    this.stopListeners.forEach((l) => l());
    this.notify();
  }

  begin(call: Omit<ActiveCall, 'id'>): number {
    const id = ++this.seq;
    this.active = [...this.active, { ...call, id }];
    this.notify();
    return id;
  }

  end(id: number): void {
    this.active = this.active.filter((c) => c.id !== id);
    this.notify();
  }

  record(entry: Omit<ActivityEntry, 'id' | 'at'>): void {
    const next: ActivityEntry = { ...entry, id: ++this.seq, at: Date.now(), detail: entry.detail.slice(0, 600) };
    this.entries = [next, ...this.entries].slice(0, MAX_ACTIVITY);
    this.notify();
  }

  clear(): void {
    this.entries = [];
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((l) => l());
  }
}

export const agentActivity = new AgentActivityLog();

/**
 * Runs one tool call, shows it as active while it runs, and records what happened. After a Stop the call is refused
 * without running. A thrown error is recorded as failed and rethrown, so the model still gets the error. A result that
 * says the person declined is recorded as declined.
 */
export async function withActivity(call: {
  area: ActivityArea;
  tool: string;
  summary: string;
  run: () => Promise<string>;
  /** True when a returned result is a failure the model is told about (for example a program that threw). */
  failed?: (result: string) => boolean;
}): Promise<string> {
  const { area, tool, summary, run, failed } = call;
  if (agentActivity.isStopped()) throw new Error(STOPPED_MESSAGE);
  const token = agentActivity.begin({ area, tool, summary });
  try {
    const result = await run();
    const status: ActivityStatus = DECLINED.test(result) ? 'declined' : failed?.(result) ? 'failed' : 'done';
    agentActivity.record({ area, tool, summary, status, detail: result });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    agentActivity.record({ area, tool, summary, status: 'failed', detail: message });
    throw e;
  } finally {
    agentActivity.end(token);
  }
}

const STATUS_WORD: Record<ActivityStatus, string> = { done: 'Done', declined: 'You said no', failed: 'Failed' };

/** The log as plain text, oldest first, for sharing. Typed text is never in it: only the field numbers are. */
export function formatActivity(entries: ActivityEntry[]): string {
  if (entries.length === 0) return 'No agent activity.';
  return [...entries].reverse().map((e) => {
    const when = new Date(e.at).toISOString();
    return `${when} | ${e.tool} | ${STATUS_WORD[e.status]} | ${e.summary}\n    ${e.detail.replace(/\n/g, '\n    ')}`;
  }).join('\n');
}
