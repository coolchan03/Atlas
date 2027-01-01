/** Remote runner: allowlisted hosts only, argv commands, POSIX single-quote wrapping, explicit approval and bounded output. */
import type { CommandResult } from './types';
import type { AdminPolicy } from '../../admin/types';
import { evaluatePolicy } from '../../admin/policy';
import { redactForSharing } from '../../utils/explainError';
import { boundText, clampInt, formatArgv, safeMessage } from './util';

export interface RemoteHost {
  id: string;
  host: string;
  user: string;
  port?: number;
  label?: string;
  /** Reference to a key in the secret store. The key itself is never kept here. */
  keyRef?: string;
  allowedCommands?: string[];
}

export interface RemoteTransportRequest {
  host: RemoteHost;
  argv: string[];
  remoteCommand: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface RemoteTransport {
  run(request: RemoteTransportRequest): Promise<CommandResult>;
}

export interface RemoteRunInput {
  hostId: string;
  argv: string[];
  approved?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  policy?: AdminPolicy;
}

export interface RemoteRunOutcome {
  executed: boolean;
  requiresApproval?: boolean;
  hostId: string;
  code: number;
  stdout: string;
  stderr: string;
  truncated?: boolean;
  remotePreview?: string;
}

export const DEFAULT_REMOTE_COMMANDS: readonly string[] = [
  'git', 'npm', 'npx', 'pnpm', 'yarn', 'node', 'python', 'python3', 'pytest',
  'cargo', 'go', 'dotnet', 'make', 'cmake', 'ls', 'cat', 'rg', 'grep', 'pwd', 'whoami',
];

const FORBIDDEN_COMMANDS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish', 'ksh', 'csh', 'cmd', 'powershell', 'pwsh', 'eval', 'exec']);

export function validateRemoteHost(host: RemoteHost): RemoteHost {
  const id = String(host?.id ?? '').trim();
  const address = String(host?.host ?? '').trim();
  const user = String(host?.user ?? '').trim();
  const port = host?.port === undefined ? 22 : Number(host.port);
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(id)) throw new Error('The remote host needs a safe id.');
  if (!/^(?:localhost|[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)$/.test(address)) {
    throw new Error('The remote host address is not valid.');
  }
  if (!/^[A-Za-z_][A-Za-z0-9._-]{0,31}$/.test(user)) throw new Error('The remote user name is not valid.');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('The remote port must be between 1 and 65535.');
  const commands = (host.allowedCommands ?? [...DEFAULT_REMOTE_COMMANDS]).map((command) => String(command).trim());
  if (!commands.length) throw new Error('Allow at least one remote command.');
  for (const command of commands) {
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(command) || FORBIDDEN_COMMANDS.has(command.toLowerCase())) {
      throw new Error(`The remote command "${command}" is not allowed; shell interpreters cannot be allowlisted.`);
    }
  }
  return {
    id, host: address, user, port,
    ...(host.label ? { label: boundText(String(host.label), 80).text } : {}),
    ...(host.keyRef ? { keyRef: String(host.keyRef).slice(0, 200) } : {}),
    allowedCommands: Array.from(new Set(commands)),
  };
}

/** POSIX single-quote every token so shell expansion never runs on input text. Rejects control characters. */
export function shellQuoteToken(token: string): string {
  if (typeof token !== 'string' || token.length > 4_000 || token.split('').some((ch) => ch === '\0' || ch === '\r' || ch === '\n')) {
    throw new Error('A remote argument is too long or contains a line break.');
  }
  const escaped = token.replace(/'/g, "'\\''");
  return `'${escaped}'`;
}

/** One quoted command line for the remote shell. Each argv token is already fully quoted. */
export function buildRemoteCommand(argv: readonly string[]): string {
  if (!argv.length) throw new Error('A remote command is needed.');
  if (argv.length > 64) throw new Error('Too many remote arguments.');
  return argv.map(shellQuoteToken).join(' ');
}

export function buildSshInvocation(host: RemoteHost, remoteCommand: string): { command: string; args: string[] } {
  const clean = validateRemoteHost(host);
  return {
    command: 'ssh',
    args: ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-p', String(clean.port ?? 22), `${clean.user}@${clean.host}`, remoteCommand],
  };
}

function enforceRemotePolicy(policy: AdminPolicy | undefined, hostId: string, approved: boolean): void {
  if (!policy) return;
  const decision = evaluatePolicy(policy, { kind: 'tool', id: `remote:${hostId}`, requiresNetwork: true, externalSend: true, approved });
  if (!decision.allowed && !(decision.requiresApproval && !approved)) throw new Error(decision.reason);
}

export class RemoteHostRegistry {
  private readonly hosts = new Map<string, RemoteHost>();

  constructor(hosts: readonly RemoteHost[] = []) {
    for (const host of hosts) this.add(host);
  }

  add(host: RemoteHost): RemoteHost {
    const clean = validateRemoteHost(host);
    this.hosts.set(clean.id, clean);
    return { ...clean, allowedCommands: [...(clean.allowedCommands ?? [])] };
  }

  remove(id: string): boolean {
    return this.hosts.delete(id);
  }

  get(id: string): RemoteHost | undefined {
    const found = this.hosts.get(id);
    return found ? { ...found, allowedCommands: [...(found.allowedCommands ?? [])] } : undefined;
  }

  list(): RemoteHost[] {
    return Array.from(this.hosts.values()).map((host) => ({ ...host, allowedCommands: [...(host.allowedCommands ?? [])] }));
  }
}

export class RemoteRunner {
  private readonly registry: RemoteHostRegistry;
  private readonly transport?: RemoteTransport;
  private readonly maxOutputChars: number;
  private readonly defaultTimeoutMs: number;
  private readonly policy?: AdminPolicy;

  constructor(registry: RemoteHostRegistry, transport?: RemoteTransport, options: { maxOutputChars?: number; defaultTimeoutMs?: number; policy?: AdminPolicy } = {}) {
    this.registry = registry;
    this.transport = transport;
    this.maxOutputChars = clampInt(options.maxOutputChars, 12_000, [500, 100_000]);
    this.defaultTimeoutMs = clampInt(options.defaultTimeoutMs, 60_000, [1_000, 600_000]);
    this.policy = options.policy;
  }

  async run(input: RemoteRunInput): Promise<RemoteRunOutcome> {
    const host = this.registry.get(input.hostId);
    if (!host) throw new Error('That remote host is not in the allowlist.');
    if (!Array.isArray(input.argv) || input.argv.length < 1 || input.argv.some((arg) => typeof arg !== 'string')) {
      throw new Error('A remote command and string arguments are needed.');
    }
    const [command, ...args] = input.argv;
    const allowed = host.allowedCommands ?? [...DEFAULT_REMOTE_COMMANDS];
    if (!allowed.includes(command) || FORBIDDEN_COMMANDS.has(command.toLowerCase())) throw new Error(`Command "${command}" is not allowed on this remote host.`);
    const remoteCommand = buildRemoteCommand(input.argv);
    const timeoutMs = clampInt(input.timeoutMs, this.defaultTimeoutMs, [1_000, 600_000]);
    enforceRemotePolicy(input.policy ?? this.policy, host.id, input.approved === true);
    if (input.approved !== true) {
      return {
        executed: false, requiresApproval: true, code: 0, stdout: '', stderr: '', hostId: host.id,
        remotePreview: redactForSharing(formatArgv(command, args)),
      };
    }
    if (!this.transport) throw new Error('No remote transport is configured on this device.');
    let result: CommandResult;
    try {
      result = await this.transport.run({ host, argv: input.argv, remoteCommand, timeoutMs, signal: input.signal });
    } catch (error) {
      throw new Error(`The remote command failed: ${safeMessage(error)}`);
    }
    const out = boundText(redactForSharing(String(result.stdout ?? '')), this.maxOutputChars);
    const err = boundText(redactForSharing(String(result.stderr ?? '')), this.maxOutputChars);
    return {
      executed: true, hostId: host.id, code: Number.isFinite(result.code) ? result.code : 1,
      stdout: out.text, stderr: err.text,
      truncated: !!result.truncated || out.truncated || err.truncated,
    };
  }
}

