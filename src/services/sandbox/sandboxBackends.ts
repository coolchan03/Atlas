/**
 * Where run_code runs a program, beyond the phone's own playground:
 * - local: the built-in JavaScript and Python sandbox (always available, no setup);
 * - docker: a throwaway container on the Windows computer (`docker run --rm`), no network, 256 MB memory, 1 CPU, read-only
 *   filesystem with a small writable /tmp;
 * - ssh: an interpreter on a saved SSH host, run over the OpenSSH client.
 *
 * The backend choice is saved on this device. Only JavaScript and Python run on docker or ssh. Test suites and saved suites
 * stay in the local playground. The program and its input travel as base64 text to keep every quote safe.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SandboxResult } from './codeSandbox';
import { base64Utf8, capOutput } from '../../remote/textEncode';
import { desktopCommandRunner, findSshHost, runSshRemote, sshFolders, type CommandRunner, type RemoteResult, type SshHost } from '../../remote/sshClient';
import { folderForCommand } from '../../coding/workFolder';

export type SandboxBackendId = 'local' | 'docker' | 'ssh';

export const SANDBOX_BACKENDS: Array<{ id: SandboxBackendId; name: string; note: string }> = [
  { id: 'local', name: 'Built-in sandbox', note: 'Runs on this device. No setup, works offline.' },
  { id: 'docker', name: 'Docker (Windows PC)', note: 'Runs JavaScript or Python in a locked-down container on the Windows computer. Needs Docker Desktop.' },
  { id: 'ssh', name: 'SSH host', note: 'Runs JavaScript or Python on a saved SSH host through the OpenSSH client on the Windows computer.' },
];

interface SandboxBackendsState {
  backend: SandboxBackendId;
  sshHost: string;
  /** Lets Rust, Java, Kotlin and other compiled languages be sent to an online compiler. Off until the person turns it on. */
  onlineCompilers: boolean;
  setOnlineCompilers: (on: boolean) => void;
  setBackend: (backend: SandboxBackendId) => void;
  setSshHost: (host: string) => void;
}

/** The saved choice of where run_code runs. Local by default. */
export const useSandboxBackends = create<SandboxBackendsState>()(
  persist(
    (set) => ({
      backend: 'local', sshHost: '', onlineCompilers: false,
      setOnlineCompilers: (onlineCompilers) => set({ onlineCompilers }),
      setBackend: (backend) => set({ backend }),
      setSshHost: (sshHost) => set({ sshHost: sshHost.trim() }),
    }),
    { name: 'atlas-sandbox-backend', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const selectedSandboxBackend = (): SandboxBackendId => useSandboxBackends.getState().backend;

/** How each supported language runs inside the remote images. Keep in step with src/services/sandbox/languages.ts. */
export const DOCKER_RUNTIMES: Record<string, { image: string; interpreter: string; ext: string }> = {
  javascript: { image: 'node:22-alpine', interpreter: 'node', ext: 'js' },
  python: { image: 'python:3.12-alpine', interpreter: 'python3', ext: 'py' },
};

/** Largest program or input sent to docker or ssh, in characters. Keeps the base64 command well under the shell's command-line limit. */
export const REMOTE_SOURCE_LIMIT = 6000;
const DOCKER_TIMEOUT_MS = 180_000;
export const DOCKER_NEEDS_WINDOWS = 'Docker needs the Windows desktop app with Docker Desktop. The code was not run.';
export const SSH_NEEDS_WINDOWS = 'SSH needs the Windows desktop app with the built-in OpenSSH client. The code was not run.';

/** True when the Windows host can run a shell command. Other builds have no shell bridge. */
function hasDesktopShell(): boolean {
  const shell = (globalThis as { atlasHost?: { shell?: { run?: unknown } } }).atlasHost?.shell;
  return typeof shell?.run === 'function';
}

/** The failure message for a backend that needs the Windows host, or null when the host can run commands. */
function missingHost(usingOwnRunner: boolean, message: string): SandboxResult | null {
  if (usingOwnRunner || hasDesktopShell()) return null;
  return { ok: false, output: '', error: message };
}

function checkPayload(code: string, input: string): void {
  if (code.length > REMOTE_SOURCE_LIMIT) {
    throw new Error(`The program is too long for a docker or ssh backend (${code.length} characters; limit ${REMOTE_SOURCE_LIMIT}). Use the built-in sandbox, or shorten the program.`);
  }
  if (input.length > REMOTE_SOURCE_LIMIT) {
    throw new Error(`The input is too long for a docker or ssh backend (${input.length} characters; limit ${REMOTE_SOURCE_LIMIT}). Use the built-in sandbox, or shorten the input.`);
  }
}

function runtimeFor(language: string): { image: string; interpreter: string; ext: string } {
  const runtime = DOCKER_RUNTIMES[language];
  if (!runtime) throw new Error('Only JavaScript and Python run on a docker or ssh backend.');
  return runtime;
}

/** The remote shell script that writes the program and input on the remote side and runs it. Used for ssh. */
export function buildSshRemoteScript(language: string, code: string, input: string): string {
  const runtime = runtimeFor(language);
  checkPayload(code, input);
  const dir = `/tmp/atlas-run-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const file = `${dir}/app.${runtime.ext}`;
  return [
    `mkdir -p '${dir}'`,
    `printf '%s' '${base64Utf8(code)}' | base64 -d > '${file}'`,
    `printf '%s' '${base64Utf8(input)}' | base64 -d | ${runtime.interpreter} '${file}'`,
    'rc=$?',
    `rm -rf '${dir}'`,
    'exit $rc',
  ].join('\n');
}

/** The local command that runs the program in a locked-down docker container. */
export function buildDockerCommand(language: string, code: string, input: string): string {
  const runtime = runtimeFor(language);
  checkPayload(code, input);
  const file = `/tmp/app.${runtime.ext}`;
  const script = [
    `printf '%s' '${base64Utf8(code)}' | base64 -d > ${file}`,
    `printf '%s' '${base64Utf8(input)}' | base64 -d | ${runtime.interpreter} ${file}`,
  ].join(' && ');
  const flags = '--rm --network none --memory 256m --cpus 1 --read-only --tmpfs /tmp';
  return `docker run ${flags} ${runtime.image} sh -c "${script}"`;
}

function toSandboxResult(result: RemoteResult, backend: SandboxBackendId, language: string): SandboxResult {
  const runtime = DOCKER_RUNTIMES[language];
  if (result.error) return { ok: false, output: '', error: result.error };
  const output = capOutput(result.output.trim());
  if (result.timedOut) return { ok: false, output, error: `The ${backend} backend reached the time limit and was stopped.` };
  if (result.code !== 0) {
    const image = runtime ? ` (${runtime.image})` : '';
    return { ok: false, output, error: `The ${backend} backend exited with code ${result.code}${image}.` };
  }
  return { ok: true, output };
}

/** What a test passes to replace the desktop shell and the saved settings. */
export interface BackendRunOptions {
  /** The program's input text. */
  input?: string;
  runner?: CommandRunner;
  backend?: SandboxBackendId;
  sshHost?: string;
}

interface Payload {
  language: string;
  code: string;
  input: string;
  opts: BackendRunOptions;
}

async function runDocker(payload: Payload): Promise<SandboxResult> {
  const { language, code, input, opts } = payload;
  const command = buildDockerCommand(language, code, input);
  const missing = missingHost(!!opts.runner, DOCKER_NEEDS_WINDOWS);
  if (missing) return missing;
  const runner = opts.runner ?? desktopCommandRunner;
  const result = await runner({ command, cwd: folderForCommand(), folders: sshFolders(), timeoutMs: DOCKER_TIMEOUT_MS });
  return toSandboxResult(result, 'docker', language);
}

function sshRunFailure(hostRef: string): SandboxResult | null {
  if (!hostRef) {
    return { ok: false, output: '', error: 'No SSH host is chosen for the sandbox. Add one in the sandbox settings or switch the backend to local.' };
  }
  return findSshHost(hostRef) ? null : {
    ok: false, output: '', error: `The SSH host "${hostRef}" for the sandbox was not found. Add it again or choose another host.`,
  };
}

async function runSshBackend(payload: Payload): Promise<SandboxResult> {
  const { language, code, input, opts } = payload;
  const hostRef = (opts.sshHost ?? useSandboxBackends.getState().sshHost).trim();
  const failed = sshRunFailure(hostRef);
  if (failed) return failed;
  const saved = findSshHost(hostRef) as SshHost;
  const missing = missingHost(!!opts.runner, SSH_NEEDS_WINDOWS);
  if (missing) return missing;
  const remoteScript = buildSshRemoteScript(language, code, input);
  try {
    const result = await runSshRemote(saved, remoteScript, { timeoutMs: DOCKER_TIMEOUT_MS, runner: opts.runner });
    return toSandboxResult(result, 'ssh', language);
  } catch (error) {
    return { ok: false, output: '', error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Runs a program on the chosen backend. Returns null when the built-in sandbox should run it (the local backend, or JSON
 * which is parsed locally). Setup problems come back as a failed result so the model can read the reason and change course.
 */
export async function runOnSandboxBackend(language: string, code: string, opts: BackendRunOptions = {}): Promise<SandboxResult | null> {
  const backend = opts.backend ?? useSandboxBackends.getState().backend;
  if (backend === 'local' || language === 'json') return null;
  if (!Object.prototype.hasOwnProperty.call(DOCKER_RUNTIMES, language)) {
    return { ok: false, output: '', error: 'Only JavaScript and Python run on the docker or ssh backend. Switch back to the built-in sandbox for this language.' };
  }
  const payload: Payload = { language, code, input: opts.input ?? '', opts };
  try {
    return backend === 'docker' ? await runDocker(payload) : await runSshBackend(payload);
  } catch (error) {
    return { ok: false, output: '', error: error instanceof Error ? error.message : String(error) };
  }
}

/** The label of a backend, for the run summary and tests. */
export function backendLabel(id: SandboxBackendId): string {
  return SANDBOX_BACKENDS.find((b) => b.id === id)?.name ?? id;
}
