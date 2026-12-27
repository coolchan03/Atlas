/**
 * Runs the person's lifecycle hooks, based on Hermes Agent's event hooks (gateway/hooks.py). A hook is a shell command
 * with the event name and a JSON payload in its environment (ATLAS_HOOK_EVENT and ATLAS_HOOK_PAYLOAD). A hook that
 * fails or hangs never throws into the tool loop: it is reported in the notes. A "before a tool runs" hook that fails,
 * times out or breaks stops that tool call, so a person can enforce a rule with their own command. Commands run only in
 * the Windows app; other builds get a skipped note. The command runner can be replaced, so tests need no device.
 *
 * Known limit: on Windows every hook command goes through the desktop shell, which shows its own native approval dialog
 * for each command (desktop/lib/grants.cjs). A hook that is not approved in time reaches its time limit and blocks the
 * tool call it guards. Grants are never bypassed from here.
 */
import { logIgnored } from '../utils/logIgnored';
import { folderForCommand } from '../coding/workFolder';
import { useHookStore, hooksFor, type ExtensionHook, type HookEvent } from './hookStore';

export type HookStatus = 'passed' | 'failed' | 'timed-out' | 'skipped' | 'error';

/** One hook's result. */
export interface HookRunResult {
  id: string;
  name: string;
  event: HookEvent;
  tool: string;
  status: HookStatus;
  code: number;
  output: string;
  note: string;
}

/** What runHooks reports back: blocked is true when a matching "before a tool runs" hook failed, timed out or broke. */
export interface HookRunSummary {
  event: HookEvent;
  ran: HookRunResult[];
  blocked: boolean;
  notes: string[];
}

/** The reply of the command runner. Set skipped when the build cannot run commands. */
export interface HookCommandResult {
  code: number;
  output?: string;
  skipped?: boolean;
  note?: string;
}

export interface HookCommandOptions {
  timeoutMs: number;
  event: HookEvent;
  payload: string;
  /** Folder to run the command in. Empty means the work folder, or the home folder in the Windows app. */
  cwd?: string;
}

/** Runs one command with the event variables in its environment. */
export type HookCommandRunner = (command: string, options: HookCommandOptions) => Promise<HookCommandResult>;

export interface HookRunDeps {
  /** The hooks to use. Defaults to the saved ones. */
  hooks?: ExtensionHook[];
  /** Replaces the Windows shell runner, for tests or other hosts. */
  run?: HookCommandRunner;
  /** Replaces the per-hook time limit (kept between the hook limits). */
  timeoutMs?: number;
  /** The folder the command runs in. Defaults to the work folder, or the home folder in the Windows app. */
  cwd?: string;
}

const MAX_PAYLOAD_CHARS = 8000;
const MAX_OUTPUT_CHARS = 400;
const payloadStart = '{"truncated":true,"preview":"';

interface HookHost {
  platform?: string;
  shell?: {
    run?: (req: Record<string, unknown>) => Promise<{
      code?: number; output?: string; timedOut?: boolean; skipped?: boolean; __err?: { message: string };
    }>;
  };
}

const host = (): HookHost | undefined => (globalThis as { atlasHost?: HookHost }).atlasHost;

/** The JSON payload for both environment variables, kept small. Pure. */
export function hookPayloadJson(event: HookEvent, payload?: Record<string, unknown>): string {
  let json: string;
  try { json = JSON.stringify({ event, ...(payload ?? {}) }); } catch { json = JSON.stringify({ event }); }
  if (json.length <= MAX_PAYLOAD_CHARS) return json;
  const room = MAX_PAYLOAD_CHARS - payloadStart.length - 2;
  let preview = json.slice(0, room).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  if (preview.length > room) {
    preview = preview.slice(0, room);
    let slashes = 0;
    for (let i = preview.length - 1; i >= 0 && preview[i] === '\\'; i--) slashes++;
    if (slashes % 2 === 1) preview = preview.slice(0, -1);
  }
  return `${payloadStart}${preview}"}`;
}

const quote = (value: string, powershell: boolean): string => (powershell
  ? `'${value.replace(/'/g, "''")}'`
  : `'${value.replace(/'/g, "'\\''")}'`);

/** The command with the event and payload in its environment, for PowerShell (Windows) or a plain shell. Pure. */
export function commandWithHookEnv(command: string, event: HookEvent, payload: string): string {
  const powershell = host()?.platform === 'win32';
  const eventValue = quote(event, powershell);
  const payloadValue = quote(payload, powershell);
  return powershell
    ? `$env:ATLAS_HOOK_EVENT=${eventValue}; $env:ATLAS_HOOK_PAYLOAD=${payloadValue}; ${command}`
    : `ATLAS_HOOK_EVENT=${eventValue} ATLAS_HOOK_PAYLOAD=${payloadValue} ${command}`;
}

/** Runs a hook command through the Windows desktop shell. Other builds skip it with a note. */
export const runHookCommand: HookCommandRunner = async (command, options) => {
  const shell = host()?.shell;
  if (typeof shell?.run !== 'function') {
    return { code: -1, output: '', skipped: true, note: 'Hooks run only in the Windows app. The hook was skipped.' };
  }
  const full = commandWithHookEnv(command, options.event, options.payload);
  // A hook runs even when the chat's shell policy would ask: the person wrote the command themselves. The desktop
  // shell still refuses commands that wipe a drive or power off the PC.
  const reply = await shell.run({
    command: full, enabled: true, approved: true, timeoutMs: options.timeoutMs,
    cwd: options.cwd ?? folderForCommand(undefined),
  });
  if (reply?.__err) return { code: -1, output: reply.__err.message, note: `The hook did not run: ${reply.__err.message}` };
  if (reply?.skipped) return { code: -1, output: '', skipped: true, note: 'Hooks run only in the Windows app. The hook was skipped.' };
  if (reply?.timedOut) return { code: -1, output: String(reply.output ?? ''), note: `The hook reached its time limit (${options.timeoutMs} ms) and was stopped.` };
  return { code: Number.isFinite(reply?.code) ? Number(reply?.code) : -1, output: String(reply?.output ?? '') };
};

/** Keeps the end of a hook's output, like the shell tool does. Pure. */
const shortOutput = (text: string): string => {
  const clean = text.trim();
  return clean.length > MAX_OUTPUT_CHARS ? `[earlier output left out]\n${clean.slice(-MAX_OUTPUT_CHARS)}` : clean;
};

interface TimeoutResult { timedOut: true }
const TIMED_OUT: TimeoutResult = { timedOut: true };

/** Where and how one hook runs. */
interface RunContext {
  event: HookEvent;
  tool: string;
  payload: string;
  run: HookCommandRunner;
  timeoutMs: number;
  cwd?: string;
}

/** Turns one command reply into the hook's result. Pure. */
function resultFor(hook: ExtensionHook, reply: HookCommandResult, ctx: { event: HookEvent; tool: string }): HookRunResult {
  const base = { id: hook.id, name: hook.name, event: ctx.event, tool: ctx.tool };
  const output = shortOutput(String(reply.output ?? ''));
  if (reply.skipped) return { ...base, status: 'skipped', code: -1, output, note: reply.note ?? 'The hook was skipped.' };
  if (reply.code === 0) return { ...base, status: 'passed', code: 0, output, note: '' };
  const tail = output ? ` Output: ${output}` : '';
  return { ...base, status: 'failed', code: reply.code, output, note: `${hook.name} failed with exit code ${reply.code}.${tail}` };
}

/** Runs one command with a time limit. A late reply after the limit is ignored, and a late error is caught. */
function withTimeout(run: HookCommandRunner, command: string, options: HookCommandOptions): Promise<HookCommandResult | TimeoutResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(TIMED_OUT);
    }, options.timeoutMs);
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    Promise.resolve().then(() => run(command, options)).then(
      (result) => settle(() => resolve(result)),
      (error) => settle(() => reject(error)),
    );
  });
}

async function runOne(hook: ExtensionHook, ctx: RunContext): Promise<HookRunResult> {
  try {
    const options: HookCommandOptions = {
      timeoutMs: ctx.timeoutMs, event: ctx.event, payload: ctx.payload,
      ...(ctx.cwd ? { cwd: ctx.cwd } : {}),
    };
    const reply = await withTimeout(ctx.run, hook.command, options);
    if ('timedOut' in reply) {
      return { id: hook.id, name: hook.name, event: ctx.event, tool: ctx.tool, status: 'timed-out', code: -1, output: '', note: `${hook.name} reached its time limit (${ctx.timeoutMs} ms) and was stopped.` };
    }
    return resultFor(hook, reply, ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { id: hook.id, name: hook.name, event: ctx.event, tool: ctx.tool, status: 'error', code: -1, output: '', note: `${hook.name} could not run: ${message}` };
  }
}

const toolNameOf = (payload?: Record<string, unknown>): string => {
  const value = payload?.tool ?? payload?.toolName ?? payload?.name;
  return typeof value === 'string' ? value : '';
};

/**
 * Runs every saved hook for one event and returns what happened. Never throws: a broken hook becomes a note.
 * For "pre_tool_call", blocked is true when any matching hook failed (code other than zero), timed out or threw.
 * A skipped hook (a build without the Windows shell) does not block. Session events have no tool name, so a hook with a
 * tool matcher other than empty or "*" never matches them.
 */
export async function runHooks(event: HookEvent, payload: Record<string, unknown> = {}, deps: HookRunDeps = {}): Promise<HookRunSummary> {
  const hooks = deps.hooks ?? useHookStore.getState().hooks;
  const tool = toolNameOf(payload);
  const matching = hooksFor(hooks, event, tool || undefined);
  if (matching.length === 0) return { event, ran: [], blocked: false, notes: [] };
  const run = deps.run ?? runHookCommand;
  const payloadJson = hookPayloadJson(event, payload);
  const ran: HookRunResult[] = [];
  for (const hook of matching) {
    const timeoutMs = deps.timeoutMs ?? hook.timeoutMs;
    const result = await runOne(hook, {
      event, tool, payload: payloadJson, run, timeoutMs,
      ...(deps.cwd ? { cwd: deps.cwd } : {}),
    });
    ran.push(result);
    if (result.status !== 'passed' && result.note) logIgnored(`hook ${hook.name}`)(new Error(result.note));
  }
  const notes = ran.filter((r) => r.note).map((r) => r.note);
  const blocked = event === 'pre_tool_call' && ran.some((r) =>
    r.status === 'failed' || r.status === 'timed-out' || r.status === 'error');
  return { event, ran, blocked, notes };
}

/** A one-line reason for the assistant when a "before a tool runs" hook blocked the tool. Empty when it did not block. */
export function blockedToolMessage(summary: HookRunSummary, toolName: string): string {
  if (!summary.blocked) return '';
  const stopped = summary.ran.filter((r) =>
    r.status === 'failed' || r.status === 'timed-out' || r.status === 'error');
  const why = stopped.map((r) => r.note).filter(Boolean).join(' ');
  return `The "${toolName}" tool did not run because a hook stopped it. ${why}`;
}
