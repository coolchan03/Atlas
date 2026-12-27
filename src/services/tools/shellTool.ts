/**
 * Runs one PowerShell command on the Windows computer through the desktop shell (`atlasHost.shell`). Windows only: on Android and
 * the web there is no host, and the tool is not offered. The tool gate asks the person before every call; the desktop shell then
 * refuses a short list of destructive commands even when approved (desktop/lib/shell.cjs).
 */
import type { ToolDefinition } from './types';
import { folderForCommand } from '../../coding/workFolder';
import { currentTarget, type BuildTarget } from '../../platform/featureSupport';
import { toolHostReady } from '../../platform/toolAvailability';
import { cachedToolRuntimeState } from '../../platform/toolRuntimeState';
import { decideShell, isElevatedShellCommand, useShellPolicy } from './shellPolicy';

type ShellReply = { code?: number; output?: string; truncated?: boolean; stopped?: boolean; timedOut?: boolean; __err?: { message: string } };
type ShellHost = { shell?: {
  run: (req: Record<string, unknown>) => Promise<ShellReply>;
  start?: (req: Record<string, unknown>) => Promise<ShellReply>;
  stop?: (id: string) => Promise<boolean>;
  onData?: (cb: (id: string, chunk: string) => void) => () => void;
} };

const host = (): ShellHost | undefined => (globalThis as { atlasHost?: ShellHost }).atlasHost;

/** True when this build can run shell commands (the Windows app). */
export const shellAvailable = (): boolean => typeof host()?.shell?.run === 'function';

/** True when this build offers the tool: the capability registry says its operations are available, a Windows-only tool needs the desktop shell host, a browser tool is hidden on the plain web build (no WebView the agent can drive), and a phone calendar tool is hidden where there is no phone calendar. */
export const toolOfferedHere = (tool: ToolDefinition, target: BuildTarget = currentTarget()): boolean => {
  // Use the same platform and host check as dispatch. Keys are checked only when a tool runs, so keyed tools stay visible.
  if (!toolHostReady(tool.id, target, cachedToolRuntimeState(target))) return false;
  if (tool.needsWebView && target === 'web') return false;
  return !(tool.deviceCalendar && target !== 'android');
};

const REPLY_CHARS = 8000;

/** The tool call's arguments in, the reply text out. */
export async function runShellTool(args: Record<string, unknown>): Promise<string> {
  const command = typeof args.command === 'string' ? args.command.trim() : '';
  if (!command) throw new Error('Missing required parameter: command');
  return runShellCommand(command, typeof args.folder === 'string' ? args.folder : undefined);
}

/** Runs the command and says what happened: the exit code and the end of the output, which is where errors and results sit. */
export async function runShellCommand(command: string, folder?: string): Promise<string> {
  const run = host()?.shell?.run;
  if (!run) return 'Shell commands only run in the Windows app.';
  if (isElevatedShellCommand(command)) {
    return 'The command did not run. Elevated commands that ask for administrator rights or another account are not allowed.';
  }
  const { mode, allowed } = useShellPolicy.getState();
  const decision = decideShell(mode, allowed, command);
  if (!decision.allowed) return `The command did not run. ${decision.reason}`;
  let reply: ShellReply;
  try {
    reply = await runWatched({ command, cwd: folderForCommand(folder), folders: useShellPolicy.getState().folders ?? [] });
  } catch (error) {
    return `The command did not run: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (reply.__err) return `The command did not run: ${reply.__err.message}`;
  const partial = String(reply.output ?? '').trim() ? `\n${String(reply.output).slice(-REPLY_CHARS)}` : '';
  if (reply.stopped) return `The person stopped the command.${partial}`;
  if (reply.timedOut) return `The command reached the time limit (30 minutes) and was stopped.${partial}`;
  const out = String(reply.output ?? '');
  const shown = out.length > REPLY_CHARS ? `[earlier output left out]\n${out.slice(-REPLY_CHARS)}` : out;
  const note = reply.truncated ? '\n[the command printed more than the app keeps; the end was cut]' : '';
  return `Exit code ${reply.code ?? -1}.${shown.trim() ? `\n${shown}` : '\n(no output)'}${note}`;
}

let lastId = 0;

/**
 * Runs the command with its output shown live in the chat when the desktop app can stream it, and with a plain run otherwise.
 * The live view's Stop button ends the command through stopLiveShell.
 */
async function runWatched(req: { command: string; cwd?: string; folders: string[] }): Promise<ShellReply> {
  const shell = host()?.shell;
  const base = { ...req, enabled: true, approved: true };
  if (!shell?.start || !shell.onData) return shell!.run(base);
  const { useLiveShell } = require('./liveShell') as typeof import('./liveShell');
  const id = `sh-${Date.now()}-${++lastId}`;
  const live = useLiveShell.getState();
  live.begin({ id, command: req.command, folder: req.cwd ?? 'home folder' });
  const off = shell.onData((from, chunk) => { if (from === id) useLiveShell.getState().append(id, chunk); });
  try {
    const reply = await shell.start({ ...base, id });
    useLiveShell.getState().finish(id, { code: reply.code ?? -1, stopped: reply.stopped });
    return reply;
  } catch (error) {
    useLiveShell.getState().finish(id, { code: -1 });
    throw error;
  } finally {
    off();
  }
}

/** Stops the command shown in the live view. True when one was running. */
export async function stopLiveShell(): Promise<boolean> {
  const { useLiveShell } = require('./liveShell') as typeof import('./liveShell');
  const current = useLiveShell.getState().current;
  const stop = host()?.shell?.stop;
  if (!current?.running || !stop) return false;
  return stop(current.id);
}

/** The tool's definition, spread into the tool list by registry.ts. */
export const SHELL_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'run_shell', name: 'run_shell', displayName: 'Run a command', windowsOnly: true,
    description: 'Run one PowerShell command on the Windows computer and get its exit code and output. Use it to build, test, install, use git, list, move, rename and organize files, and diagnose PC problems (system information, processes, disk, network, event logs, installed apps). The user approves every command first. Commands that wipe drives, change boot or security settings, or shut the PC down are refused.', icon: 'terminal',
    parameters: {
      command: { type: 'string', description: 'The PowerShell command', required: true },
      folder: { type: 'string', description: 'Folder to run in, e.g. C:\\Users\\me\\project (default: the work folder chosen in Coding rules, else the home folder)' },
    },
  },
];
