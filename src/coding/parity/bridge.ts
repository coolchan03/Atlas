/** CLI/IDE bridge protocol and dispatcher. Files are path-checked; commands use argv arrays, never shell strings. */
import type { CommandRunner, ParityErrorCode } from './types';
import type { WorktreeInfo, WorktreeManager } from './worktrees';
import type { AdminPolicy } from '../../admin/types';
import { evaluatePolicy } from '../../admin/policy';
import { buildDiffPreview } from './diff';
import { boundText, formatArgv, safeMessage } from './util';

export interface BridgeFileSystem {
  readText(absolutePath: string): Promise<string>;
  writeText(absolutePath: string, content: string): Promise<void>;
  /** Resolves symlinks to the real path. Required so file access cannot escape the workspace. */
  realpath?(absolutePath: string): Promise<string>;
}

export interface BridgeApprovalRequest {
  id: string;
  method: string;
  action: string;
  preview: string;
}

export interface BridgeDeps {
  workspaceRoot: string;
  runner: CommandRunner;
  files: BridgeFileSystem;
  worktrees?: WorktreeManager;
  commandAllowlist?: string[];
  /** Out-of-band approval callback. A request flag alone never authorizes a write or command. */
  approve?: (request: BridgeApprovalRequest) => boolean | Promise<boolean>;
  policy?: AdminPolicy;
}

export interface BridgeRequest {
  id: string;
  method: string;
  params?: Record<string, unknown>;
}

export interface BridgeResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
  code?: ParityErrorCode;
}

export interface BridgeTransport {
  send(line: string): void;
  onLine(handler: (line: string) => void): () => void;
}

export const DEFAULT_SAFE_COMMANDS: readonly string[] = [
  'git', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'deno', 'node', 'python', 'python3', 'pytest',
  'cargo', 'go', 'dotnet', 'make', 'cmake', 'rg', 'ls', 'cat',
];

const TEST_FRAMEWORKS: Record<string, { command: string; args: string[] }> = {
  'npm-test': { command: 'npm', args: ['test'] },
  'yarn-test': { command: 'yarn', args: ['test'] },
  'pnpm-test': { command: 'pnpm', args: ['test'] },
  jest: { command: 'npx', args: ['jest'] },
  vitest: { command: 'npx', args: ['vitest', 'run'] },
  pytest: { command: 'pytest', args: [] },
  unittest: { command: 'python', args: ['-m', 'unittest'] },
  'cargo-test': { command: 'cargo', args: ['test'] },
  'go-test': { command: 'go', args: ['test', './...'] },
  'dotnet-test': { command: 'dotnet', args: ['test'] },
};

const MAX_LINE_CHARS = 2_000_000;
const MAX_FILE_CHARS = 200_000;
const MAX_WRITE_CHARS = 512_000;
const MAX_ARGS = 64;
const MAX_ARG_CHARS = 4_000;
const MAX_OUTPUT_CHARS = 12_000;

class BridgeError extends Error {
  readonly code: ParityErrorCode;
  constructor(code: ParityErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Normalises a workspace-relative path and rejects traversal, absolute paths and control characters. */
export function normalizeRelativePath(input: unknown): string {
  if (typeof input !== 'string') throw new BridgeError('invalid-path', 'A file path is required.');
  const raw = input.trim().replace(/\\/g, '/');
  if (!raw || raw.length > 240 || raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) {
    throw new BridgeError('invalid-path', 'Use a relative file path inside the workspace.');
  }
  if (raw.split('').some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) throw new BridgeError('invalid-path', 'The file path contains control characters.');
  const segments = raw.split('/');
  if (segments.some((part) => !part || part === '.' || part === '..')) {
    throw new BridgeError('invalid-path', 'The file path must not contain empty, dot or parent segments.');
  }
  return segments.join('/');
}

export function resolveWorkspacePath(root: string, relativePath: string): string {
  const cleanRoot = root.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!cleanRoot || cleanRoot.includes('\0')) throw new BridgeError('bad-request', 'The workspace folder is not set.');
  const relative = normalizeRelativePath(relativePath);
  return `${cleanRoot}/${relative}`;
}

function canonicalPath(value: string): string {
  const normalized = value.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!normalized || normalized.includes('\0')) throw new BridgeError('invalid-path', 'The resolved path is not safe.');
  return normalized;
}

async function resolveSafeWorkspacePath(deps: BridgeDeps, relativePath: string): Promise<string> {
  const lexical = resolveWorkspacePath(deps.workspaceRoot, relativePath);
  if (!deps.files.realpath) throw new BridgeError('not-allowed', 'The bridge cannot verify that the path stays inside the workspace.');
  let root: string;
  try { root = canonicalPath(await deps.files.realpath(deps.workspaceRoot)); }
  catch { throw new BridgeError('failed', 'Could not resolve the workspace folder.'); }
  let resolved: string | null = null;
  try {
    resolved = canonicalPath(await deps.files.realpath(lexical));
  } catch {
    const separator = lexical.lastIndexOf('/');
    const parent = separator > 0 ? lexical.slice(0, separator) : lexical;
    const leaf = separator > 0 ? lexical.slice(separator + 1) : '';
    try {
      const realParent = canonicalPath(await deps.files.realpath(parent));
      resolved = leaf ? `${realParent}/${leaf}` : realParent;
    } catch {
      throw new BridgeError('failed', 'Could not resolve the file path.');
    }
  }
  if (resolved !== root && !resolved.startsWith(`${root}/`)) {
    throw new BridgeError('invalid-path', 'The file path resolves outside the workspace.');
  }
  return lexical;
}

function isMissingFileError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ENOENT' || code === 'ENOTDIR') return true;
  return /ENOENT|ENOTDIR|no such file|does not exist/i.test(safeMessage(error, ''));
}

function enforceBridgePolicy(policy: AdminPolicy | undefined, id: string, options: { approved?: boolean; externalSend?: boolean } = {}): void {
  if (!policy) return;
  const approved = options.approved === true;
  const decision = evaluatePolicy(policy, { kind: 'tool', id, ...(options.externalSend ? { externalSend: true } : {}), approved });
  if (!decision.allowed && !(decision.requiresApproval && !approved)) throw new Error(decision.reason);
}

async function approvedOutOfBand(deps: BridgeDeps, request: BridgeApprovalRequest): Promise<{ approved: boolean; unavailable: boolean }> {
  if (!deps.approve) return { approved: false, unavailable: true };
  try {
    const result = await deps.approve(request);
    return { approved: result === true, unavailable: false };
  } catch {
    return { approved: false, unavailable: false };
  }
}

function stringParam(params: Record<string, unknown>, key: string, max = 400): string {
  const value = params[key];
  if (typeof value !== 'string' || !value.trim()) throw new BridgeError('bad-request', `Missing ${key}.`);
  if (value.length > max) throw new BridgeError('bad-request', `${key} is too long.`);
  return value;
}

function safeArgs(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new BridgeError('bad-request', 'Arguments must be a list of strings.');
  }
  if (value.length > MAX_ARGS) throw new BridgeError('bad-request', 'Too many command arguments.');
  for (const arg of value as string[]) {
    if (arg.length > MAX_ARG_CHARS || arg.split('').some((ch) => ch === '\0' || ch === '\r' || ch === '\n')) {
      throw new BridgeError('bad-request', 'A command argument is too long or contains a line break.');
    }
  }
  return value as string[];
}

function commandAllowlist(extra?: string[]): string[] {
  const all = [...DEFAULT_SAFE_COMMANDS, ...(extra ?? [])];
  return Array.from(new Set(all.filter((name) => /^[A-Za-z0-9._-]+$/.test(name))));
}

function boundedExecution(result: { code: number; stdout: string; stderr: string; truncated?: boolean }) {
  const out = boundText(result.stdout, MAX_OUTPUT_CHARS);
  const err = boundText(result.stderr, MAX_OUTPUT_CHARS);
  return { executed: true, exitCode: result.code, stdout: out.text, stderr: err.text, truncated: !!result.truncated || out.truncated || err.truncated };
}

async function runSafe(input: { runner: CommandRunner; command: string; args: string[]; cwd: string; timeoutMs?: number }) {
  const result = await input.runner.run(input.command, input.args, {
    cwd: input.cwd, ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs }),
  });
  return boundedExecution(result);
}

interface BridgeCallContext { allow: string[]; requestId: string }

async function handleCommand(params: Record<string, unknown>, deps: BridgeDeps, context: BridgeCallContext) {
  const command = stringParam(params, 'command', 80);
  if (!context.allow.includes(command)) throw new BridgeError('not-allowed', `Command "${command}" is not in the coding bridge allowlist.`);
  const args = safeArgs(params.args);
  const preview = formatArgv(command, args);
  try { enforceBridgePolicy(deps.policy, `coding-bridge:${command}`, { approved: params.approved === true, externalSend: true }); }
  catch (error) { throw new BridgeError('not-allowed', safeMessage(error)); }
  if (params.approved !== true) return { requiresApproval: true, executed: false, preview };
  const approval = await approvedOutOfBand(deps, { id: context.requestId, method: 'command.run', action: `Run ${preview}`, preview });
  if (!approval.approved) return { requiresApproval: true, executed: false, preview, ...(approval.unavailable ? { approvalUnavailable: true } : {}) };
  const timeoutMs = typeof params.timeoutMs === 'number' && Number.isFinite(params.timeoutMs)
    ? Math.min(300_000, Math.max(1_000, Math.floor(params.timeoutMs))) : undefined;
  return runSafe({ runner: deps.runner, command, args, cwd: deps.workspaceRoot, timeoutMs });
}

async function handleTests(params: Record<string, unknown>, deps: BridgeDeps, requestId: string) {
  const framework = stringParam(params, 'framework', 40);
  const selected = TEST_FRAMEWORKS[framework];
  if (!selected) throw new BridgeError('not-allowed', `Unknown test framework "${framework}".`);
  const extra = safeArgs(params.args);
  const preview = formatArgv(selected.command, [...selected.args, ...extra]);
  try { enforceBridgePolicy(deps.policy, `coding-bridge:tests:${framework}`, { approved: params.approved === true, externalSend: true }); }
  catch (error) { throw new BridgeError('not-allowed', safeMessage(error)); }
  if (params.approved !== true) return { requiresApproval: true, executed: false, preview };
  const approval = await approvedOutOfBand(deps, { id: requestId, method: 'tests.run', action: `Run tests with ${framework}`, preview });
  if (!approval.approved) return { requiresApproval: true, executed: false, preview, ...(approval.unavailable ? { approvalUnavailable: true } : {}) };
  const timeoutMs = typeof params.timeoutMs === 'number' && Number.isFinite(params.timeoutMs)
    ? Math.min(600_000, Math.max(1_000, Math.floor(params.timeoutMs))) : undefined;
  return runSafe({ runner: deps.runner, command: selected.command, args: [...selected.args, ...extra], cwd: deps.workspaceRoot, timeoutMs });
}

async function handleRead(params: Record<string, unknown>, deps: BridgeDeps) {
  const relative = normalizeRelativePath(params.path);
  try { enforceBridgePolicy(deps.policy, 'coding-bridge:file.read', { approved: true }); }
  catch (error) { throw new BridgeError('not-allowed', safeMessage(error)); }
  const absolute = await resolveSafeWorkspacePath(deps, relative);
  const content = await deps.files.readText(absolute);
  if (content.length > MAX_FILE_CHARS) throw new BridgeError('failed', 'The file is too large to read through the bridge.');
  return { path: relative, content, bytes: content.length };
}

async function handleWrite(params: Record<string, unknown>, deps: BridgeDeps, requestId: string) {
  const relative = normalizeRelativePath(params.path);
  const content = params.content;
  if (typeof content !== 'string') throw new BridgeError('bad-request', 'File content must be text.');
  if (content.length > MAX_WRITE_CHARS) throw new BridgeError('bad-request', 'The file is too large to write through the bridge.');
  try { enforceBridgePolicy(deps.policy, 'coding-bridge:file.write', { approved: params.approved === true }); }
  catch (error) { throw new BridgeError('not-allowed', safeMessage(error)); }
  const absolute = await resolveSafeWorkspacePath(deps, relative);
  let before = '';
  try { before = await deps.files.readText(absolute); }
  catch (error) {
    if (!isMissingFileError(error)) throw new BridgeError('failed', 'The existing file could not be read; refusing to overwrite it.');
  }
  const diff = buildDiffPreview({ filePath: relative, before, after: content });
  if (params.approved !== true) {
    return { path: relative, applied: false, requiresApproval: true, diff: diff.text, added: diff.added, removed: diff.removed, truncated: diff.truncated, bytes: content.length };
  }
  const approval = await approvedOutOfBand(deps, { id: requestId, method: 'file.write', action: `Write ${relative}`, preview: relative });
  if (!approval.approved) {
    return { path: relative, applied: false, requiresApproval: true, diff: diff.text, added: diff.added, removed: diff.removed, truncated: diff.truncated, bytes: content.length, ...(approval.unavailable ? { approvalUnavailable: true } : {}) };
  }
  await deps.files.writeText(absolute, content);
  return { path: relative, applied: true, diff: diff.text, added: diff.added, removed: diff.removed, truncated: diff.truncated, bytes: content.length };
}

function errorResponse(id: string, error: unknown): BridgeResponse {
  if (error instanceof BridgeError) return { id, ok: false, error: error.message, code: error.code };
  return { id, ok: false, error: safeMessage(error, 'The bridge request failed.'), code: 'failed' };
}

export function createBridgeDispatcher(deps: BridgeDeps) {
  if (!deps.workspaceRoot.trim()) throw new Error('A workspace folder is needed.');
  const allow = commandAllowlist(deps.commandAllowlist);

  const dispatch = async (request: BridgeRequest): Promise<BridgeResponse> => {
    const id = typeof request?.id === 'string' ? request.id.slice(0, 80) : '';
    try {
      if (!id || typeof request?.method !== 'string') throw new BridgeError('bad-request', 'A request needs an id and a method.');
      const params = request.params && typeof request.params === 'object' ? request.params : {};
      switch (request.method) {
        case 'workspace.open':
          return { id, ok: true, result: { workspaceRoot: deps.workspaceRoot, commands: allow, fileWritesNeedApproval: true } };
        case 'file.read':
          return { id, ok: true, result: await handleRead(params, deps) };
        case 'file.write':
          return { id, ok: true, result: await handleWrite(params, deps, id) };
        case 'command.run':
          return { id, ok: true, result: await handleCommand(params, deps, { allow, requestId: id }) };
        case 'tests.run':
          return { id, ok: true, result: await handleTests(params, deps, id) };
        case 'worktrees.list': {
          if (!deps.worktrees) throw new BridgeError('not-allowed', 'No worktree manager is configured.');
          const list: WorktreeInfo[] = await deps.worktrees.list();
          return { id, ok: true, result: { worktrees: list } };
        }
        case 'status': {
          const worktrees = deps.worktrees ? await deps.worktrees.list() : [];
          return { id, ok: true, result: { workspaceRoot: deps.workspaceRoot, gitAvailable: !!deps.worktrees, worktreeCount: worktrees.length } };
        }
        default:
          throw new BridgeError('not-allowed', `Unknown bridge method "${String(request.method).slice(0, 80)}".`);
      }
    } catch (error) {
      return errorResponse(id, error);
    }
  };

  const handleLine = async (line: string): Promise<string> => {
    if (line.length > MAX_LINE_CHARS) return JSON.stringify(errorResponse('', new BridgeError('bad-request', 'The bridge message is too large.')));
    let parsed: unknown;
    try { parsed = JSON.parse(line); } catch { return JSON.stringify(errorResponse('', new BridgeError('bad-request', 'The bridge message is not valid JSON.'))); }
    if (!parsed || typeof parsed !== 'object') return JSON.stringify(errorResponse('', new BridgeError('bad-request', 'The bridge message must be a JSON object.')));
    const response = await dispatch(parsed as BridgeRequest);
    return JSON.stringify(response);
  };

  const connect = (transport: BridgeTransport): (() => void) => transport.onLine((line) => {
    handleLine(line).then((reply) => transport.send(reply)).catch((error: unknown) => {
      transport.send(JSON.stringify(errorResponse('', error)));
    });
  });

  return { dispatch, handleLine, connect };
}
