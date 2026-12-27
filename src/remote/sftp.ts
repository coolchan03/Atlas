/**
 * SFTP transfers through the Windows OpenSSH client (sftp.exe).
 *
 * The batch file travels as base64 inside the command text, so the local PowerShell never expands a path. Remote paths
 * are limited to plain POSIX characters and local paths to plain Windows paths inside the folders allowed under Coding
 * rules. Password hosts use the same askpass helper as ssh: the password is passed in the environment and never in the
 * command text, the batch file or an error message.
 */
import { base64Utf8, capOutput } from './textEncode';
import {
  cleanSshHost, desktopCommandRunner, shellEnvAvailable, sshFolders, sshRunToken, sshRunnerAvailable,
  MAX_SHELL_COMMAND_CHARS, SSH_NEEDS_WINDOWS, SSH_PASSWORD_NEEDS_UPDATE,
  type CommandRunner, type RemoteResult, type SshHost,
} from './sshClient';
import { loadSshPassword } from './sshSecrets';
import { folderForCommand } from '../coding/workFolder';

export type SftpAction = 'upload' | 'download' | 'list' | 'mkdir';

/** The largest file Atlantis moves over SFTP in one call (100 MB). */
export const SFTP_MAX_BYTES = 100 * 1024 * 1024;

export interface SftpRequest {
  action: SftpAction;
  localPath?: string;
  remotePath?: string;
  timeoutMs?: number;
}

export interface SftpRunOptions {
  runner?: CommandRunner;
  /** Test hook: the password to use instead of reading it from the keychain. */
  password?: string;
  /** Test hook: the allowed local folders. Defaults to the saved Coding rules folders. */
  folders?: string[];
}

const LOCAL_MAX_CHARS = 1024;
const REMOTE_MAX_CHARS = 1024;
/** Plain POSIX path characters. Quotes, backslashes, control characters and shell symbols are refused. */
const REMOTE_PATH = /^[A-Za-z0-9._~/@+,= -]+$/;
const LOCAL_UNSAFE = /[\x00-\x1f\x7f"']/;
const WINDOWS_ABS = /^[A-Za-z]:[\\/]/;
const UNC_ABS = /^\\\\[^\\/]+[\\/][^\\/]+/;

/** Checks a remote path used in an SFTP batch line. */
export function cleanRemotePath(input: unknown, fallback = ''): string {
  const path = String(input ?? '').trim() || fallback;
  if (!path) throw new Error('Missing the remote path on the SSH host.');
  if (path.length > REMOTE_MAX_CHARS) throw new Error('The remote path is too long (limit 1024 characters).');
  if (path.startsWith('-')) throw new Error('The remote path cannot start with a dash.');
  if (!REMOTE_PATH.test(path)) {
    throw new Error('The remote path holds characters that are not allowed. Use plain names with forward slashes, letters, numbers, dots, dashes and spaces.');
  }
  return path;
}

/** Resolves the . and .. parts of a slash path and lowercases it for a Windows compare. */
function windowsKey(path: string): string {
  const slash = path.replace(/\\/g, '/');
  const unc = slash.startsWith('//');
  const parts: string[] = [];
  for (const seg of slash.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { parts.pop(); continue; }
    parts.push(seg.toLowerCase());
  }
  return `${unc ? '//' : ''}${parts.join('/')}`;
}

/** True when a Windows path is the folder itself or inside it. Letter case is ignored. */
function insideFolder(target: string, folder: string): boolean {
  const root = windowsKey(folder).replace(/\/+$/, '');
  const file = windowsKey(target);
  if (!root) return false;
  if (/^[a-z]:$/.test(root)) return file.startsWith(`${root}/`);
  return file === root || file.startsWith(`${root}/`);
}

/**
 * Checks a local Windows path used by upload or download. The path must be absolute, hold no quotes or control
 * characters, and stay inside the folders allowed under Coding rules when any are set. Returns the path with forward
 * slashes, which OpenSSH on Windows accepts and which avoids backslash escapes in the batch file.
 */
export function cleanLocalPath(input: unknown, folders: string[] = []): string {
  const path = String(input ?? '').trim();
  if (!path) throw new Error('Missing the local file path on this computer.');
  if (path.length > LOCAL_MAX_CHARS) throw new Error('The local path is too long (limit 1024 characters).');
  if (LOCAL_UNSAFE.test(path)) throw new Error('The local path holds characters that are not allowed (control characters or quotes).');
  if (!WINDOWS_ABS.test(path) && !UNC_ABS.test(path)) {
    throw new Error('Give the full path on this computer, such as C:\\Users\\me\\report.txt.');
  }
  if (path.startsWith('-')) throw new Error('The local path cannot start with a dash.');
  if (folders.length && !folders.some((folder) => insideFolder(path, folder))) {
    throw new Error(`The local path is outside the folders allowed under Coding rules (${folders.join(', ')}).`);
  }
  const slashed = path.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  return UNC_ABS.test(path) ? `/${slashed}` : slashed;
}

/** The SFTP batch lines for one request. Paths were already checked, so double quotes only hold spaces. */
export function sftpBatch(action: SftpAction, localPath: string, remotePath: string): string {
  if (action === 'upload') return `put "${localPath}" "${remotePath}"`;
  if (action === 'download') return `get "${remotePath}" "${localPath}"`;
  if (action === 'mkdir') return `mkdir "${remotePath}"`;
  return `ls -la "${remotePath}"`;
}

export interface SftpCommandOptions {
  token: string;
  action: SftpAction;
  localPath?: string;
  connectSeconds?: number;
}

function sftpOptions(saved: ReturnType<typeof cleanSshHost>, connectSeconds: number, passwordMode: boolean): string {
  const seconds = Math.max(1, Math.round(connectSeconds));
  const authOptions = passwordMode
    ? ['-o BatchMode=no', '-o NumberOfPasswordPrompts=1', '-o PubkeyAuthentication=no', '-o PreferredAuthentications=password,keyboard-interactive']
    : ['-o BatchMode=yes'];
  const key = !passwordMode && saved.identityFile ? ` -i "${saved.identityFile}"` : '';
  const options = [...authOptions, `-o ConnectTimeout=${seconds}`, '-o StrictHostKeyChecking=accept-new'].join(' ');
  return `${options} -P ${saved.port}${key} ${saved.user}@${saved.host}`;
}

function askpassParts(safeToken: string): string[] {
  const askpass = `atlas-askpass-${safeToken}.cmd`;
  const helper = '@powershell.exe -NoProfile -NonInteractive -Command "[Console]::Out.Write($env:ATLAS_SSH_PASSWORD)"';
  return [
    `$askpass = Join-Path $env:TEMP '${askpass}'`,
    `[IO.File]::WriteAllText($askpass, '${helper}', [Text.Encoding]::ASCII)`,
    '$env:SSH_ASKPASS = $askpass',
    "$env:SSH_ASKPASS_REQUIRE = 'force'",
  ];
}

function sizeCheckParts(action: SftpAction, localPath: string): string[] {
  if (action === 'upload') {
    return [
      `$src = '${localPath}'`,
      "if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { Write-Output 'The local file was not found.'; exit 2 }",
      `if ((Get-Item -LiteralPath $src).Length -gt ${SFTP_MAX_BYTES}) { Write-Output 'The local file is larger than the 100 MB limit.'; exit 2 }`,
    ];
  }
  if (action === 'download') {
    const limit = SFTP_MAX_BYTES;
    return [
      `$dst = '${localPath}'`,
      `if ((Test-Path -LiteralPath $dst -PathType Leaf) -and ((Get-Item -LiteralPath $dst).Length -gt ${limit})) { [IO.File]::Delete($dst); Write-Output 'The downloaded file is larger than the 100 MB limit and was removed.'; exit 2 }`,
    ];
  }
  return [];
}

/** Builds the local PowerShell command for one SFTP request. The batch text is base64, so paths stay out of the shell text. */
export function buildSftpCommand(saved: SshHost, batchText: string, opts: SftpCommandOptions): string {
  const cleaned = cleanSshHost(saved);
  const passwordMode = cleaned.auth === 'password';
  const safe = String(opts.token ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'run';
  const batchFile = `atlas-sftp-${safe}.txt`;
  const encoded = base64Utf8(batchText);
  const parts: string[] = [];
  if (opts.localPath) parts.push(...sizeCheckParts(opts.action, opts.localPath));
  parts.push(`$batch = Join-Path $env:TEMP '${batchFile}'`);
  parts.push(`[IO.File]::WriteAllBytes($batch, [Convert]::FromBase64String('${encoded}'))`);
  if (passwordMode) parts.push(...askpassParts(safe));
  parts.push(`sftp -b $batch ${sftpOptions(cleaned, opts.connectSeconds ?? 10, passwordMode)}`);
  parts.push('$code = $LASTEXITCODE');
  parts.push('if (Test-Path -LiteralPath $batch) { [IO.File]::Delete($batch) }');
  if (passwordMode) parts.push('if (Test-Path -LiteralPath $askpass) { [IO.File]::Delete($askpass) }');
  parts.push('exit $code');
  return parts.join('; ');
}

interface SftpReport {
  action: SftpAction;
  localPath?: string;
  remotePath?: string;
  timeoutMs: number;
}

function describeSftp(result: RemoteResult, saved: SshHost, report: SftpReport): string {
  const out = capOutput(result.output.trim());
  const note = out ? `\n${out}` : '';
  const seconds = Math.round(report.timeoutMs / 1000);
  if (result.timedOut) return `The SFTP command reached the time limit (${seconds} s) and was stopped.${note}`;
  if (result.stopped) return `The SFTP command was stopped.${note}`;
  if (result.code !== 0) return `Exit code ${result.code}.\n${out || '(no output)'}`;
  if (report.action === 'list') return `Exit code 0.\n${out || '(no output)'}`;
  if (report.action === 'upload') return `Uploaded ${report.localPath} to ${saved.name}:${report.remotePath}.`;
  if (report.action === 'download') return `Downloaded ${saved.name}:${report.remotePath} to ${report.localPath}.`;
  return `Made the folder ${report.remotePath} on ${saved.name}.`;
}

/** Runs one SFTP request on a saved host: upload, download, list or mkdir. */
export async function runSftp(saved: SshHost, request: SftpRequest, opts: SftpRunOptions = {}): Promise<string> {
  const cleaned = cleanSshHost(saved);
  const runner = opts.runner;
  const passwordMode = cleaned.auth === 'password';
  if (!runner && !sshRunnerAvailable()) throw new Error(SSH_NEEDS_WINDOWS);
  if (passwordMode && !runner && !shellEnvAvailable()) throw new Error(SSH_PASSWORD_NEEDS_UPDATE);
  const action = request.action;
  const remotePath = cleanRemotePath(request.remotePath, action === 'list' ? '.' : '');
  let localPath = '';
  if (action === 'upload' || action === 'download') {
    localPath = cleanLocalPath(request.localPath, opts.folders ?? sshFolders());
  }
  let password: string | null = null;
  if (passwordMode) {
    password = typeof opts.password === 'string' ? opts.password : await loadSshPassword(saved.id);
    if (!password) throw new Error(`No password is saved for the SSH host "${cleaned.name}". Add the password in Settings > SSH hosts, or use key login.`);
  }
  const batch = sftpBatch(action, localPath, remotePath);
  const command = buildSftpCommand(saved, batch, { token: sshRunToken(), action, localPath: localPath || undefined });
  if (command.length > MAX_SHELL_COMMAND_CHARS) {
    throw new Error('The SFTP command is too long for one run. Use shorter paths (under about 400 characters each).');
  }
  const timeoutMs = request.timeoutMs ?? 120_000;
  const run = runner ?? desktopCommandRunner;
  const result = await run({
    command, cwd: folderForCommand(), folders: sshFolders(), timeoutMs,
    ...(password ? { env: { ATLAS_SSH_PASSWORD: password } } : {}),
  });
  if (result.error) throw new Error(result.error);
  return describeSftp(result, saved, { action, localPath, remotePath, timeoutMs });
}
