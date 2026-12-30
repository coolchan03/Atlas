/**
 * Stops a reply that has made no progress for a long time. A file write waiting on a prompt nobody could see, a
 * native call that never returned or a model that stopped producing tokens all left the chat on "working" for as
 * long as the app stayed open (a reported half hour). Progress is anything that changes what the chat shows: more
 * answer text, more thinking text, or a new message (a tool result).
 */
const STALL_LIMIT_MS = 5 * 60 * 1000;
/**
 * Before the first word the model is still reading the prompt, which shows nothing. On a slow phone (about 15 tokens a second)
 * a coding chat's prompt, with its tools, project and rules, takes several minutes to read, and the 5 minute limit stopped it
 * while it read. Until the reply first shows something, the wait is longer.
 */
const FIRST_PROGRESS_LIMIT_MS = 20 * 60 * 1000;
const CHECK_EVERY_MS = 15 * 1000;

/**
 * The LiteRT runtime (used for NPU models) reports nothing while it writes a tool call, such as the contents of
 * a file, so a silent stretch there is allowed to be as long as the first wait. undefined keeps the usual limit.
 */
export function toolTurnStallLimit(engine: string | undefined): number | undefined {
  return engine === 'litert' ? FIRST_PROGRESS_LIMIT_MS : undefined;
}

export interface StallWatchdogOptions {
  /** A string that changes whenever the reply makes progress. */
  signature: () => string;
  onStall: () => void;
  limitMs?: number;
  /** The wait before anything has changed at all (the prompt is being read). */
  firstLimitMs?: number;
  checkEveryMs?: number;
  now?: () => number;
}

export function startStallWatchdog(opts: StallWatchdogOptions): () => void {
  const now = opts.now ?? Date.now;
  const limit = opts.limitMs ?? STALL_LIMIT_MS;
  const firstLimit = Math.max(limit, opts.firstLimitMs ?? FIRST_PROGRESS_LIMIT_MS);
  let last = opts.signature();
  let changedAt = now();
  let fired = false;
  let progressed = false;
  const timer = setInterval(() => {
    const sig = opts.signature();
    if (sig !== last) { last = sig; changedAt = now(); progressed = true; return; }
    if (!fired && now() - changedAt >= (progressed ? limit : firstLimit)) {
      fired = true;
      clearInterval(timer);
      opts.onStall();
    }
  }, opts.checkEveryMs ?? CHECK_EVERY_MS);
  return () => clearInterval(timer);
}
