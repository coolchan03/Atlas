/**
 * Tools for SSH: keep a small list of hosts (name, address, port, user, login mode, key file) and run commands or move
 * files on them. The connection uses the OpenSSH client on the Windows computer through src/remote/sshClient.ts and
 * src/remote/sftp.ts. Key login is the default; password login keeps the password only in the OS keychain (saved from
 * Settings > SSH hosts) and never in the chat. Android and the web have no OpenSSH client, so the tool tells the truth
 * instead of failing silently.
 */
import type { ToolDefinition } from '../services/tools/types';
import { findSshHost, runSshScript, sshExec, sshTest, useSshHosts, type CommandRunner, type SshHostInput } from './sshClient';
import { runSftp, type SftpAction } from './sftp';

export const SSH_TOOL_IDS = new Set(['ssh_hosts', 'ssh_exec', 'ssh_transfer']);

const MAX_TIMEOUT_SECONDS = 600;

function listHosts(): string {
  const hosts = useSshHosts.getState().hosts;
  if (!hosts.length) {
    return 'No SSH hosts are saved. Add one with ssh_hosts action add: name (a short label), host (name or IP), user, port (default 22), auth (key or password) and identity_file (the private key path on this computer). For password login the person saves the password in Settings > SSH hosts.';
  }
  const lines = hosts.map((h) => {
    const login = h.auth === 'password'
      ? 'password login (saved in Settings > SSH hosts)'
      : h.identityFile ? `key ${h.identityFile}` : 'SSH agent or default key';
    return `- ${h.name} (${h.id}): ${h.user}@${h.host}:${h.port}, ${login}`;
  });
  return `Saved SSH hosts:\n${lines.join('\n')}`;
}

function authMode(value: unknown): SshHostInput['auth'] {
  return String(value ?? '').trim().toLowerCase() === 'password' ? 'password' : 'key';
}

function addHost(args: Record<string, unknown>): string {
  const auth = authMode(args.auth ?? args.login);
  const saved = useSshHosts.getState().addHost({
    name: String(args.name ?? ''), host: String(args.host ?? args.address ?? ''),
    user: String(args.user ?? ''), port: Number(args.port || 22), identityFile: String(args.identity_file ?? ''), auth,
  });
  if (saved.auth === 'password') {
    return `Saved SSH host "${saved.name}" (${saved.user}@${saved.host}:${saved.port}). Login: password. Ask the person to save the password in Settings > SSH hosts.`;
  }
  return `Saved SSH host "${saved.name}" (${saved.user}@${saved.host}:${saved.port}).`;
}

function requireHost(ref: string) {
  const saved = findSshHost(ref);
  if (!saved) {
    throw new Error(`There is no SSH host called "${ref}". Use ssh_hosts action list to see the saved hosts, or action add to save one.`);
  }
  return saved;
}

function timeoutMsFrom(value: unknown, fallbackSeconds = 60): number {
  const seconds = Number(value);
  const clean = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, MAX_TIMEOUT_SECONDS) : fallbackSeconds;
  return Math.round(clean * 1000);
}

/** Runs the ssh_hosts tool: list, add, remove or test a host. */
export async function runSshHostsTool(args: Record<string, unknown>, runner?: CommandRunner): Promise<string> {
  const action = String(args.action ?? 'list').trim().toLowerCase();
  if (action === 'list') return listHosts();
  if (action === 'add') return addHost(args);
  if (action === 'remove') {
    const ref = String(args.name ?? args.host ?? args.id ?? '').trim();
    if (!ref) throw new Error('Say which host to remove (its name or id).');
    if (!useSshHosts.getState().removeHost(ref)) throw new Error(`There is no SSH host called "${ref}".`);
    return `Removed the SSH host "${ref}".`;
  }
  if (action === 'test') {
    const saved = requireHost(String(args.name ?? args.host ?? args.id ?? '').trim());
    return sshTest(saved, { runner });
  }
  throw new Error(`Unknown ssh_hosts action "${action}". Use list, add, remove or test.`);
}

/** Runs the ssh_exec tool: one command on a saved host. */
export async function runSshExecTool(args: Record<string, unknown>, runner?: CommandRunner): Promise<string> {
  const ref = String(args.host ?? args.name ?? '').trim();
  if (!ref) throw new Error('Missing the SSH host. Give the host name (or id) from ssh_hosts action list.');
  const saved = requireHost(ref);
  const command = String(args.command ?? '');
  return sshExec(saved, command, { timeoutMs: timeoutMsFrom(args.timeout_seconds), runner });
}

const SFTP_ACTIONS: SftpAction[] = ['upload', 'download', 'list', 'mkdir'];

/** Runs the ssh_transfer tool: upload, download, list or make a folder through OpenSSH SFTP. */
export async function runSshTransferTool(args: Record<string, unknown>, runner?: CommandRunner): Promise<string> {
  const ref = String(args.host ?? args.name ?? '').trim();
  if (!ref) throw new Error('Missing the SSH host. Give the host name (or id) from ssh_hosts action list.');
  const saved = requireHost(ref);
  const action = String(args.action ?? 'list').trim().toLowerCase() as SftpAction;
  if (!SFTP_ACTIONS.includes(action)) {
    throw new Error(`Unknown ssh_transfer action "${action}". Use upload, download, list or mkdir.`);
  }
  return runSftp(saved, {
    action, localPath: String(args.local_path ?? ''), remotePath: String(args.remote_path ?? ''),
    timeoutMs: timeoutMsFrom(args.timeout_seconds, 120),
  }, { runner });
}

/** Routes an SSH tool call to its runner. */
export async function runSshTool(name: string, args: Record<string, unknown>, runner?: CommandRunner): Promise<string> {
  if (name === 'ssh_hosts') return runSshHostsTool(args, runner);
  if (name === 'ssh_exec') return runSshExecTool(args, runner);
  if (name === 'ssh_transfer') return runSshTransferTool(args, runner);
  throw new Error(`Unknown SSH tool: ${name}`);
}

/** Runs a script on a saved host for the sandbox backend. Not offered to the model; used by src/services/sandbox/sandboxBackends.ts. */
export async function runSshSandboxScript(hostRef: string, remoteScript: string, runner?: CommandRunner): Promise<string> {
  const saved = requireHost(hostRef);
  return runSshScript(saved, remoteScript, { timeoutMs: 180_000, runner });
}

/** The SSH tools, spread into the tool list by registry.ts. */
export const SSH_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'ssh_hosts', name: 'ssh_hosts', displayName: 'SSH hosts', icon: 'server', windowsOnly: true,
    description: 'Keep the list of remote computers (SSH hosts) Atlantis can reach from the Windows computer: list them, add one (a short name, host name or IP address, user name, port default 22, login mode auth key or password, and the path of the private key file on this computer for key login), remove one, or test a connection. Key login is the default. For password login, the person saves the password in Settings > SSH hosts; never ask for the password in the chat. Do not add a host until the person gives its details.',
    parameters: {
      action: { type: 'string', description: 'list, add, remove or test (default list)', enum: ['list', 'add', 'remove', 'test'] },
      name: { type: 'string', description: 'Short label for the host (used by add, remove and test)' },
      host: { type: 'string', description: 'Host name or IP address (for add); for remove and test, the host name may also go here' },
      user: { type: 'string', description: 'SSH user name (for add)' },
      port: { type: 'string', description: 'SSH port, 1 to 65535 (default 22)' },
      identity_file: { type: 'string', description: 'Path of the private key file on this computer, e.g. C:\\\\Users\\\\me\\\\.ssh\\\\id_ed25519 (key login; leave empty to use the SSH agent or default key)' },
      auth: { type: 'string', description: 'Login mode for add: key (default) or password. For password login, ask the person to save the password in Settings > SSH hosts', enum: ['key', 'password'] },
    },
  },
  {
    id: 'ssh_exec', name: 'ssh_exec', displayName: 'SSH command', icon: 'terminal', windowsOnly: true,
    description: 'Run one command on a saved SSH host from the Windows computer and get its exit code and output. The remote host needs a POSIX shell and base64. Login uses the saved key or, for a password host, the password saved in the app keychain. A new host key is accepted the first time it connects. The user approves every command first. The command is read-only work such as listing files, checking services, disk use or logs; do not run destructive commands unless the person asks for that exact action. Keep the command short (about 1800 characters); upload a script with ssh_transfer to run longer work.',
    parameters: {
      host: { type: 'string', description: 'Saved host name or id (from ssh_hosts action list)', required: true },
      command: { type: 'string', description: 'The command to run on the remote host', required: true },
      timeout_seconds: { type: 'string', description: 'Time limit in seconds (default 60, maximum 600)' },
    },
  },
  {
    id: 'ssh_transfer', name: 'ssh_transfer', displayName: 'SSH files (SFTP)', icon: 'folder', windowsOnly: true,
    description: 'Move files to or from a saved SSH host from the Windows computer with OpenSSH SFTP (sftp.exe): upload a local file, download a remote file, list a remote folder, or make a remote folder. Local paths must be full Windows paths (such as C:\\\\Users\\\\me\\\\report.txt) and must stay inside the folders allowed under Coding rules when any are set. Remote paths use forward slashes and plain characters (letters, numbers, dots, dashes, spaces). Files are limited to 100 MB. Login uses the saved key or the password saved in the app keychain; the password is never part of a call. Tell the person what will be moved or overwritten before you call it.',
    parameters: {
      host: { type: 'string', description: 'Saved host name or id (from ssh_hosts action list)', required: true },
      action: { type: 'string', description: 'upload, download, list or mkdir (default list)', enum: ['upload', 'download', 'list', 'mkdir'] },
      local_path: { type: 'string', description: 'Full path on this Windows computer (upload: the file to send; download: where to save it)' },
      remote_path: { type: 'string', description: 'Path on the SSH host with forward slashes (upload, download and mkdir need it; list defaults to .)' },
      timeout_seconds: { type: 'string', description: 'Time limit in seconds (default 120, maximum 600)' },
    },
  },
];
