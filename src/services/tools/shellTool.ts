/**
 * Runs one PowerShell command on the Windows computer through the desktop shell (`atlasHost.shell`). Windows only: on Android and
 * the web there is no host, and the tool is not offered. The tool gate asks the person before every call; the desktop shell then
 * refuses a short list of destructive commands even when approved (desktop/lib/shell.cjs).
 */
import type { ToolDefinition } from './types';
import { folderForCommand } from '../../coding/workFolder';
import { decideShell, useShellPolicy } from './shellPolicy';

type ShellReply = { code?: number; output?: string; truncated?: boolean; __err?: { message: string } };
type ShellHost = { shell?: { run: (req: Record<string, unknown>) => Promise<ShellReply> } };

const host = (): ShellHost | undefined => (globalThis as { atlasHost?: ShellHost }).atlasHost;

/** True when this build can run shell commands (the Windows app). */
export const shellAvailable = (): boolean => typeof host()?.shell?.run === 'function';

/** True when this build offers the tool (a Windows-only tool is hidden on Android and the web). */
export const toolOfferedHere = (tool: ToolDefinition): boolean => !tool.windowsOnly || shellAvailable();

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
  const { mode, allowed } = useShellPolicy.getState();
  const decision = decideShell(mode, allowed, command);
  if (!decision.allowed) return `The command did not run. ${decision.reason}`;
  const reply = await run({ command, cwd: folderForCommand(folder), enabled: true, approved: true });
  if (reply.__err) return `The command did not run: ${reply.__err.message}`;
  const out = String(reply.output ?? '');
  const shown = out.length > REPLY_CHARS ? `[earlier output left out]\n${out.slice(-REPLY_CHARS)}` : out;
  const note = reply.truncated ? '\n[the command printed more than the app keeps; the end was cut]' : '';
  return `Exit code ${reply.code ?? -1}.${shown.trim() ? `\n${shown}` : '\n(no output)'}${note}`;
}

/** The tool's definition, spread into the tool list by registry.ts. */
export const SHELL_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'run_shell', name: 'run_shell', displayName: 'Run a command', windowsOnly: true,
    description: 'Run one PowerShell command on the Windows computer (build, test, git, install, list files) and get its exit code and output. The user approves every command first. Commands that wipe drives, change boot or security settings, or shut the PC down are refused.', icon: 'terminal',
    parameters: {
      command: { type: 'string', description: 'The PowerShell command', required: true },
      folder: { type: 'string', description: 'Folder to run in, e.g. C:\\Users\\me\\project (default: the work folder chosen in Coding rules, else the home folder)' },
    },
  },
];
