/**
 * SSH hosts and commands for the desktop build.
 *
 * Atlantis does not carry its own SSH stack. It runs the OpenSSH client (ssh.exe and sftp.exe, part of Windows 10 and 11)
 * through the desktop shell. Hosts are saved on this device: host name, port, user, login mode and the path of the private
 * key on this computer. A password for the password login mode lives only in the OS keychain (src/remote/sshSecrets.ts);
 * it is never in the host list, the command text, logs or errors.
 *
 * The remote command travels as base64 through the remote login shell and runs under `sh`, so the person's command text is
 * never expanded by the local PowerShell or by the remote shell. Remote hosts are expected to have a POSIX shell and `base64`.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { base64Utf8, capOutput } from './textEncode';
import { folderForCommand } from '../coding/workFolder';
import { clearSshPassword, loadSshPassword } from './sshSecrets';

export type SshAuthMode = 'key' | 'password';

export interface SshHost {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  /** Path of the private key file on this computer. Empty uses the SSH agent or the default key. */
  identityFile: string;
  /** Login mode. Missing means 'key'. A 'password' host keeps its password only in the OS keychain. */
  auth?: SshAuthMode;
}

export type SshHostInput = Omit<SshHost, 'id'>;

export interface RemoteCommand {
  command: string;
  cwd?: string;
  folders?: string[];
  timeoutMs?: number;
  /** Extra non-secret environment for the command. Only the SSH password is passed here, never in the command text. */
  env?: Record<string, string>;
}

export interface RemoteResult {
  code: number;
  output: string;
  truncated?: boolean;
  stopped?: boolean;
  timedOut?: boolean;
  error?: string;
}

/** Runs one command on this computer. Tests pass a fake runner; the app uses the desktop shell. */
export type CommandRunner = (req: RemoteCommand) => Promise<RemoteResult>;

export interface SshRunOptions {
  timeoutMs?: number;
  runner?: CommandRunner;
  /** Test hook: the password to use instead of reading it from the keychain. */
  password?: string;
}

type ShellReply = {
  code?: number; output?: string; truncated?: boolean; stopped?: boolean; timedOut?: boolean;
  __err?: { message: string };
};
type ShellHost = {
  shell?: {
    run?: (req: Record<string, unknown>) => Promise<ShellReply>;
    /** True when the desktop shell passes the SSH password environment to the command (preload capability flag). */
    env?: boolean;
  };
};

const host = (): ShellHost | undefined => (globalThis as { atlasHost?: ShellHost }).atlasHost;

/** The sentence shown on builds without the Windows OpenSSH client. */
export const SSH_NEEDS_WINDOWS = 'SSH needs the Windows desktop app with the built-in OpenSSH client (ssh.exe and sftp.exe). It does not work on Android or the web.';

/** Shown when the Windows build in use has no safe SSH password channel yet. */
export const SSH_PASSWORD_NEEDS_UPDATE = 'SSH password login needs the updated Windows desktop app with SSH secret support. Use key login in this build, or install the latest Windows app.';

/** The desktop shell refuses commands longer than 4000 characters, so a remote script has to stay well below that. */
export const MAX_SHELL_COMMAND_CHARS = 4000;
const TOO_LONG_FOR_ONE_RUN = 'The SSH command is too long for one run (limit about 1800 characters of remote script). Use ssh_transfer to upload a script file to the host, then run that file.';

/** True when this build has the desktop shell that can run ssh.exe. */
export const sshRunnerAvailable = (): boolean => typeof host()?.shell?.run === 'function';

/** True when the desktop shell passes the SSH password to the command through the environment, not the command text. */
export const shellEnvAvailable = (): boolean => host()?.shell?.env === true;

/** Runs the command through the desktop shell. Shell access and each approved tool call are already decided by the caller. */
export const desktopCommandRunner: CommandRunner = async (req) => {
  const run = host()?.shell?.run;
  if (!run) return { code: -1, output: '', error: SSH_NEEDS_WINDOWS };
  try {
    const reply = await run({
      command: req.command, cwd: req.cwd, enabled: true, approved: true, timeoutMs: req.timeoutMs,
      folders: Array.isArray(req.folders) ? req.folders : [],
      ...(req.env ? { env: req.env } : {}),
    });
    return {
      code: reply.code ?? -1, output: String(reply.output ?? ''), truncated: reply.truncated,
      stopped: reply.stopped, timedOut: reply.timedOut, error: reply.__err?.message,
    };
  } catch (error) {
    return { code: -1, output: '', error: error instanceof Error ? error.message : String(error) };
  }
};

const HOST_ADDRESS = /^[A-Za-z0-9][A-Za-z0-9.:_[\]-]*$/;
const USER_NAME = /^[A-Za-z0-9._-]+$/;
/** Characters that could break out of the quoted argument or expand in a local shell. */
const UNSAFE_KEY = /["'`$;&|<>()\r\n]/;

let seq = 0;

/** Checks the fields of a host and returns the cleaned copy, or throws a sentence the person can act on. */
export function cleanSshHost(input: SshHostInput): SshHostInput {
  const name = String(input.name ?? '').trim();
  const address = String(input.host ?? '').trim();
  const user = String(input.user ?? '').trim();
  const passwordMode = input.auth === 'password';
  // A password host does not use a key file, so it is cleared.
  const identityFile = passwordMode ? '' : String(input.identityFile ?? '').trim();
  const port = Number(input.port || 22);
  if (!name || name.length > 60) throw new Error('Give the host a short name (up to 60 characters).');
  if (!HOST_ADDRESS.test(address) || address.length > 255) throw new Error(`"${address}" is not a host name or IP address.`);
  if (!USER_NAME.test(user)) throw new Error(`"${user}" is not a valid SSH user name.`);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('The port must be a whole number from 1 to 65535.');
  if (identityFile && (identityFile.length > 500 || UNSAFE_KEY.test(identityFile))) {
    throw new Error('The identity file path holds characters that are not allowed. Use a plain path such as C:\\Users\\me\\.ssh\\id_ed25519.');
  }
  const base: SshHostInput = { name, host: address, port, user, identityFile };
  return passwordMode ? { ...base, auth: 'password' } : base;
}

function findIn(hosts: SshHost[], ref: string): SshHost | undefined {
  const wanted = String(ref ?? '').trim().toLowerCase();
  if (!wanted) return undefined;
  return hosts.find((h) => h.id.toLowerCase() === wanted || h.name.toLowerCase() === wanted);
}

interface SshHostsState {
  hosts: SshHost[];
  addHost: (input: SshHostInput) => SshHost;
  updateHost: (ref: string, input: SshHostInput) => SshHost;
  removeHost: (ref: string) => boolean;
}

/** Hosts the person saved for SSH. Kept on this device; no secrets are in it. */
export const useSshHosts = create<SshHostsState>()(
  persist(
    (set, get) => ({
      hosts: [],
      addHost: (input) => {
        const cleaned = cleanSshHost(input);
        const same = get().hosts.find((h) => h.name.toLowerCase() === cleaned.name.toLowerCase());
        if (same) throw new Error(`There is already an SSH host called "${cleaned.name}". Remove it first, or use another name.`);
        const saved: SshHost = { ...cleaned, id: `ssh-${Date.now().toString(36)}-${++seq}` };
        set({ hosts: [...get().hosts, saved] });
        return saved;
      },
      updateHost: (ref, input) => {
        const found = findIn(get().hosts, ref);
        if (!found) throw new Error(`There is no SSH host called "${ref}".`);
        const cleaned = cleanSshHost(input);
        const clash = get().hosts.find((h) => h.id !== found.id && h.name.toLowerCase() === cleaned.name.toLowerCase());
        if (clash) throw new Error(`There is already an SSH host called "${cleaned.name}". Use another name.`);
        const saved: SshHost = { ...cleaned, id: found.id };
        set({ hosts: get().hosts.map((h) => (h.id === found.id ? saved : h)) });
        // Switching back to key login drops the saved password.
        if (saved.auth !== 'password') void clearSshPassword(found.id);
        return saved;
      },
      removeHost: (ref) => {
        const found = findIn(get().hosts, ref);
        if (!found) return false;
        set({ hosts: get().hosts.filter((h) => h.id !== found.id) });
        void clearSshPassword(found.id);
        return true;
      },
    }),
    { name: 'atlas-ssh-hosts', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** A saved host by id or by name (letter case is ignored). */
export function findSshHost(ref: string): SshHost | undefined {
  return findIn(useSshHosts.getState().hosts, ref);
}

function sshOptions(saved: SshHostInput, connectSeconds: number, passwordMode: boolean): string {
  const seconds = Math.max(1, Math.round(connectSeconds));
  const authOptions = passwordMode
    ? ['-o BatchMode=no', '-o NumberOfPasswordPrompts=1', '-o PubkeyAuthentication=no', '-o PreferredAuthentications=password,keyboard-interactive']
    : ['-o BatchMode=yes'];
  return [
    ...authOptions, `-o ConnectTimeout=${seconds}`,
    '-o ServerAliveInterval=15', '-o StrictHostKeyChecking=accept-new',
  ].join(' ');
}

function keyFlag(saved: SshHostInput): string {
  return saved.identityFile ? ` -i "${saved.identityFile}"` : '';
}

/** The remote command line: base64 text decoded and run with sh on the host. */
function remoteArgument(remoteScript: string): string {
  const encoded = base64Utf8(remoteScript);
  return `printf '%s' '${encoded}' | base64 -d | sh`;
}

/**
 * The local command that sends a remote script over SSH with key login. The script is base64 text, so the local shell
 * only sees safe characters; the remote login shell decodes it and runs it with `sh`.
 */
export function buildSshCommand(saved: SshHost, remoteScript: string, connectSeconds = 10): string {
  const cleaned = cleanSshHost(saved);
  if (cleaned.auth === 'password') {
    throw new Error('This SSH host uses password login. Run the command through runSshRemote so the password stays out of the command text.');
  }
  return `ssh ${sshOptions(cleaned, connectSeconds, false)} -p ${cleaned.port}${keyFlag(cleaned)} ${cleaned.user}@${cleaned.host} -- "${remoteArgument(remoteScript)}"`;
}

/** A short random tag for temporary askpass and batch file names. */
export function sshRunToken(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The local PowerShell command for password login. The password is never in this text: the askpass helper reads it
 * from the ATLAS_SSH_PASSWORD environment variable, which the desktop shell passes to this one command only. The helper
 * holds no secret and is removed after ssh ends.
 */
export function buildSshPasswordCommand(saved: SshHost, remoteScript: string, opts: { token: string; connectSeconds?: number }): string {
  const cleaned = cleanSshHost(saved);
  if (cleaned.auth !== 'password') throw new Error('This SSH host uses key login. Build its command with buildSshCommand.');
  const safe = String(opts.token ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'run';
  const askpass = `atlas-askpass-${safe}.cmd`;
  const helper = '@powershell.exe -NoProfile -NonInteractive -Command "[Console]::Out.Write($env:ATLAS_SSH_PASSWORD)"';
  const sshLine = `ssh ${sshOptions(cleaned, opts.connectSeconds ?? 10, true)} -p ${cleaned.port} ${cleaned.user}@${cleaned.host} -- "${remoteArgument(remoteScript)}"`;
  return [
    `$askpass = Join-Path $env:TEMP '${askpass}'`,
    `[IO.File]::WriteAllText($askpass, '${helper}', [Text.Encoding]::ASCII)`,
    '$env:SSH_ASKPASS = $askpass',
    "$env:SSH_ASKPASS_REQUIRE = 'force'",
    sshLine,
    '$code = $LASTEXITCODE',
    'if (Test-Path -LiteralPath $askpass) { [IO.File]::Delete($askpass) }',
    'exit $code',
  ].join('; ');
}

function describeFailure(result: RemoteResult, seconds: number): string {
  const output = result.output.trim() ? `\n${capOutput(result.output.trim())}` : '';
  if (result.timedOut) return `The SSH command reached the time limit (${seconds} s) and was stopped.${output}`;
  if (result.stopped) return `The SSH command was stopped.${output}`;
  return `Exit code ${result.code}.${output || '\n(no output)'}`;
}

function checkCommandLength(command: string): void {
  if (command.length > MAX_SHELL_COMMAND_CHARS) throw new Error(TOO_LONG_FOR_ONE_RUN);
}

/** The folders the person allowed under Coding rules. Read lazily to keep this module light for host-list callers. */
export function sshFolders(): string[] {
  try {
    const { useShellPolicy } = require('../services/tools/shellPolicy') as typeof import('../services/tools/shellPolicy');
    return useShellPolicy.getState().folders ?? [];
  } catch {
    return [];
  }
}

/**
 * Runs one remote script and returns the raw result. For a password host the password is read from the keychain and
 * passed only in the environment; the command text holds an askpass helper that reads that variable.
 */
export async function runSshRemote(saved: SshHost, remoteScript: string, opts: SshRunOptions = {}): Promise<RemoteResult> {
  const cleaned = cleanSshHost(saved);
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const runner = opts.runner ?? desktopCommandRunner;
  const cwd = folderForCommand();
  const folders = sshFolders();
  if (cleaned.auth === 'password') {
    if (!opts.runner && !sshRunnerAvailable()) throw new Error(SSH_NEEDS_WINDOWS);
    if (!opts.runner && !shellEnvAvailable()) throw new Error(SSH_PASSWORD_NEEDS_UPDATE);
    const password = typeof opts.password === 'string' ? opts.password : await loadSshPassword(saved.id);
    if (!password) {
      throw new Error(`No password is saved for the SSH host "${cleaned.name}". Add the password in Settings > SSH hosts, or use key login.`);
    }
    const command = buildSshPasswordCommand(saved, remoteScript, { token: sshRunToken() });
    checkCommandLength(command);
    return runner({ command, cwd, folders, timeoutMs, env: { ATLAS_SSH_PASSWORD: password } });
  }
  const command = buildSshCommand(saved, remoteScript);
  checkCommandLength(command);
  return runner({ command, cwd, folders, timeoutMs });
}

/** Runs a remote script and returns the exit code and output as text the model can read. */
export async function runSshScript(saved: SshHost, remoteScript: string, opts: SshRunOptions = {}): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const result = await runSshRemote(saved, remoteScript, { ...opts, timeoutMs });
  if (result.error) throw new Error(result.error);
  const out = capOutput(result.output.trim());
  if (result.timedOut || result.stopped) return describeFailure({ ...result, output: result.output.trim() }, Math.round(timeoutMs / 1000));
  if (result.code === 0) return `Exit code 0.\n${out || '(no output)'}`;
  return `Exit code ${result.code}.\n${out || '(no output)'}`;
}

/** Runs a command on the remote host, from the user's text. The text is base64-encoded and run with `sh` on the remote. */
export async function sshExec(saved: SshHost, command: string, opts: SshRunOptions = {}): Promise<string> {
  const text = String(command ?? '').trim();
  if (!text) throw new Error('Missing the command to run on the remote host.');
  if (text.length > 20_000) throw new Error('The remote command is too long (limit 20000 characters).');
  return runSshScript(saved, text, opts);
}

/** Checks that a host answers: prints a fixed marker and checks it came back. */
export async function sshTest(saved: SshHost, opts: SshRunOptions = {}): Promise<string> {
  const result = await sshExec(saved, 'printf atlas-ssh-ok', { timeoutMs: 20_000, runner: opts.runner, password: opts.password });
  if (!result.includes('atlas-ssh-ok')) throw new Error(`The host did not answer as expected. ${result.trim()}`);
  return `Connected to ${saved.name} (${saved.user}@${saved.host}:${saved.port}).`;
}
