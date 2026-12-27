import * as Keychain from 'react-native-keychain';
import {
  buildSshCommand, buildSshPasswordCommand, cleanSshHost, findSshHost, runSshRemote, runSshScript, sshExec,
  shellEnvAvailable, sshRunnerAvailable, SSH_NEEDS_WINDOWS, SSH_PASSWORD_NEEDS_UPDATE,
  useSshHosts, type CommandRunner, type SshHost,
} from '../../../src/remote/sshClient';
import { clearSshPassword, loadSshPassword, saveSshPassword, sshPasswordService } from '../../../src/remote/sshSecrets';
import {
  buildSftpCommand, cleanLocalPath, cleanRemotePath, runSftp, sftpBatch, SFTP_MAX_BYTES,
} from '../../../src/remote/sftp';
import {
  runSshExecTool, runSshHostsTool, runSshTool, runSshTransferTool, SSH_TOOL_IDS, SSH_TOOL_SPECS,
} from '../../../src/remote/sshTool';
import { useShellPolicy } from '../../../src/services/tools/shellPolicy';

const g = globalThis as unknown as { atlasHost?: unknown };
const keychain = Keychain as unknown as {
  setGenericPassword: jest.Mock; getGenericPassword: jest.Mock; resetGenericPassword: jest.Mock;
};
const SECRET = 'p@ss "word" $HOME; 42';

const box: SshHost = {
  id: 'ssh-1', name: 'Box', host: 'example.com', port: 2222, user: 'tester', identityFile: 'C:\\keys\\id_ed25519',
};
const pwBox: SshHost = {
  id: 'ssh-pw', name: 'PwBox', host: 'example.com', port: 22, user: 'tester', identityFile: '', auth: 'password',
};

let keychainStore: Map<string, string>;

beforeEach(() => {
  keychainStore = new Map();
  keychain.setGenericPassword.mockImplementation(async (_user: string, password: string, opts: { service: string }) => {
    keychainStore.set(opts.service, password);
    return true;
  });
  keychain.getGenericPassword.mockImplementation(async (opts: { service: string }) => {
    const password = keychainStore.get(opts.service);
    return password === undefined ? false : { username: 'ssh', password, service: opts.service, storage: 'mock' };
  });
  keychain.resetGenericPassword.mockImplementation(async (opts: { service: string }) => {
    keychainStore.delete(opts.service);
    return true;
  });
  useSshHosts.setState({ hosts: [] });
  useShellPolicy.setState({ folders: [] });
});

afterEach(() => {
  delete g.atlasHost;
  jest.restoreAllMocks();
});

function batchFrom(command: string): string {
  const match = command.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/);
  return match ? Buffer.from(match[1], 'base64').toString('utf8') : '';
}

describe('SSH password hosts and commands', () => {
  it('keeps key hosts unchanged and marks password hosts without a key file', () => {
    expect(cleanSshHost({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' }))
      .toEqual({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
    expect(cleanSshHost({ ...pwBox, identityFile: 'C:\\keys\\id' })).toEqual({
      name: 'PwBox', host: 'example.com', user: 'tester', port: 22, identityFile: '', auth: 'password',
    });
  });

  it('builds a password command with askpass and without the password or a key flag', () => {
    const cmd = buildSshPasswordCommand(pwBox, 'uname -a', { token: 'tag-1' });
    expect(cmd).toContain('-o BatchMode=no');
    expect(cmd).toContain('-o NumberOfPasswordPrompts=1');
    expect(cmd).toContain('-o PubkeyAuthentication=no');
    expect(cmd).not.toContain('BatchMode=yes');
    expect(cmd).not.toContain(' -i ');
    expect(cmd).toContain('atlas-askpass-tag-1.cmd');
    expect(cmd).toContain('SSH_ASKPASS');
    expect(cmd).toContain('SSH_ASKPASS_REQUIRE');
    expect(cmd).toContain('$env:ATLAS_SSH_PASSWORD');
    expect(cmd).toContain('tester@example.com');
    expect(cmd).not.toContain(SECRET);
    expect(cmd).not.toMatch(/ATLAS_SSH_PASSWORD\s*=/);
    const encoded = cmd.match(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d \| sh/)![1];
    expect(Buffer.from(encoded, 'base64').toString('utf8')).toBe('uname -a');
  });

  it('refuses a password host on the key-only command builder and cleans the run tag', () => {
    expect(() => buildSshCommand(pwBox, 'true')).toThrow('uses password login');
    const cmd = buildSshPasswordCommand(pwBox, 'true', { token: 'a b;$(x)!' });
    expect(cmd).toContain('atlas-askpass-abx.cmd');
    expect(cmd).not.toContain('atlas-askpass-a b');
  });

  it('sends the password only in the environment of the runner', async () => {
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: 'ok' }));
    await runSshRemote(pwBox, 'uname -a', { runner: runner as unknown as CommandRunner, password: SECRET });
    const req = runner.mock.calls[0][0] as unknown as { command: string; env?: Record<string, string>; timeoutMs: number };
    expect(req.env).toEqual({ ATLAS_SSH_PASSWORD: SECRET });
    expect(req.command).not.toContain(SECRET);
    expect(req.command).not.toContain('p@ss');
    expect(req.timeoutMs).toBe(60000);
    await expect(runSshScript(pwBox, 'uname -a', { runner: runner as unknown as CommandRunner, password: SECRET }))
      .resolves.toBe('Exit code 0.\nok');
  });

  it('uses key login with no password environment for a key host', async () => {
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: 'done' }));
    await runSshRemote(box, 'true', { runner: runner as unknown as CommandRunner });
    const req = runner.mock.calls[0][0] as unknown as { command: string; env?: Record<string, string>; timeoutMs?: number };
    expect(req.command).toMatch(/^ssh -o BatchMode=yes /);
    expect(req.env).toBeUndefined();
  });

  it('says plainly when the password is missing or the build has no safe password path', async () => {
    const runner = jest.fn(async () => ({ code: 0, output: '' }));
    await expect(runSshRemote(pwBox, 'true', { runner: runner as unknown as CommandRunner })).rejects.toThrow('No password is saved');
    expect(runner).not.toHaveBeenCalled();
    await expect(runSshRemote(pwBox, 'true', { password: SECRET })).rejects.toThrow(SSH_NEEDS_WINDOWS);
    g.atlasHost = { shell: { run: jest.fn(), env: false } };
    expect(shellEnvAvailable()).toBe(false);
    await expect(runSshRemote(pwBox, 'true', { password: SECRET })).rejects.toThrow(SSH_PASSWORD_NEEDS_UPDATE);
    g.atlasHost = { shell: { run: jest.fn(async () => ({ code: 0, output: 'atlas-ssh-ok' })), env: true } };
    expect(shellEnvAvailable()).toBe(true);
    expect(sshRunnerAvailable()).toBe(true);
    await expect(runSshRemote(pwBox, 'true', { password: SECRET })).resolves.toMatchObject({ code: 0 });
  });

  it('throws a clear needs-Windows sentence for key login when no desktop shell exists', async () => {
    expect(sshRunnerAvailable()).toBe(false);
    await expect(sshExec(box, 'true')).rejects.toThrow('SSH needs the Windows desktop app');
    await expect(sshExec(box, 'true')).rejects.toThrow('Android or the web');
  });
});

describe('SSH password keychain helpers', () => {
  it('saves, loads and clears a password under a per-host service', async () => {
    await saveSshPassword('ssh-9', SECRET);
    expect(keychainStore.get(sshPasswordService('ssh-9'))).toBe(SECRET);
    await expect(loadSshPassword('ssh-9')).resolves.toBe(SECRET);
    await clearSshPassword('ssh-9');
    expect(keychainStore.has(sshPasswordService('ssh-9'))).toBe(false);
    await expect(loadSshPassword('ssh-9')).resolves.toBeNull();
  });

  it('rejects a bad host id, an empty password and line breaks', async () => {
    await expect(saveSshPassword('', 'x')).rejects.toThrow('Save the SSH host');
    await expect(saveSshPassword('ssh-1', '')).rejects.toThrow('Type the SSH password first');
    await expect(saveSshPassword('ssh-1', 'a\nb')).rejects.toThrow('line breaks');
    expect(keychain.setGenericPassword).not.toHaveBeenCalled();
  });

  it('treats a keychain read error as no saved password and keeps the password out of the host list', async () => {
    keychain.getGenericPassword.mockRejectedValueOnce(new Error('keychain locked'));
    await expect(loadSshPassword('ssh-9')).resolves.toBeNull();
    const saved = useSshHosts.getState().addHost({ ...pwBox, name: 'Pw', host: 'example.org' });
    await saveSshPassword(saved.id, SECRET);
    expect(JSON.stringify(useSshHosts.getState().hosts)).not.toContain(SECRET);
    expect(saved.auth).toBe('password');
    expect(saved.identityFile).toBe('');
  });

  it('clears the saved password when a host is removed or switched back to key login', async () => {
    const saved = useSshHosts.getState().addHost({ name: 'Pw', host: 'example.org', user: 'tester', port: 22, identityFile: '', auth: 'password' });
    await saveSshPassword(saved.id, SECRET);
    const updated = useSshHosts.getState().updateHost('pw', { name: 'Pw2', host: 'example.org', user: 'tester', port: 22, identityFile: 'C:\\keys\\id', auth: 'key' });
    expect(updated.id).toBe(saved.id);
    expect(updated.auth).toBeUndefined();
    expect(findSshHost('pw2')?.name).toBe('Pw2');
    expect(keychainStore.has(sshPasswordService(saved.id))).toBe(false);
    useSshHosts.getState().updateHost('pw2', { name: 'Pw2', host: 'example.org', user: 'tester', port: 22, identityFile: '', auth: 'password' });
    await saveSshPassword(saved.id, SECRET);
    expect(useSshHosts.getState().removeHost('pw2')).toBe(true);
    expect(keychainStore.has(sshPasswordService(saved.id))).toBe(false);
    expect(() => useSshHosts.getState().updateHost('gone', { ...pwBox })).toThrow('no SSH host called');
  });
});

describe('SFTP path checks and batch files', () => {
  it('accepts plain remote paths and refuses injection characters', () => {
    expect(cleanRemotePath(' /home/me/My Files/report.txt ')).toBe('/home/me/My Files/report.txt');
    expect(cleanRemotePath('', '.')).toBe('.');
    for (const bad of ['', 'a\nb', 'a"; rm -rf /', 'a\\b', '$(whoami)', 'a;b', '-rf', '/tmp/`id`', 'a|b', '/a'.repeat(600)]) {
      expect(() => cleanRemotePath(bad)).toThrow();
    }
    expect(() => cleanRemotePath('', '')).toThrow('Missing the remote path');
  });

  it('cleans local Windows paths and keeps them inside the allowed folders', () => {
    expect(cleanLocalPath('C:\\Users\\me\\report.txt')).toBe('C:/Users/me/report.txt');
    expect(cleanLocalPath('\\\\server\\share\\file.txt')).toBe('//server/share/file.txt');
    expect(cleanLocalPath('C:\\code\\shop\\src\\a.txt', ['C:\\code\\shop'])).toBe('C:/code/shop/src/a.txt');
    expect(cleanLocalPath('c:\\CODE\\SHOP\\A.TXT', ['C:\\code\\shop\\'])).toBe('c:/CODE/SHOP/A.TXT');
    expect(cleanLocalPath('C:\\code\\shop2\\a.txt', ['C:\\code\\shop2'])).toBe('C:/code/shop2/a.txt');
    expect(cleanLocalPath('D:\\any\\file.txt', [])).toBe('D:/any/file.txt');
    expect(() => cleanLocalPath('C:\\code\\shop2\\a.txt', ['C:\\code\\shop'])).toThrow('outside the folders allowed');
    expect(() => cleanLocalPath('C:\\code\\shop\\..\\other\\a.txt', ['C:\\code\\shop'])).toThrow('outside the folders allowed');
    expect(() => cleanLocalPath('relative\\file.txt')).toThrow('full path on this computer');
    expect(() => cleanLocalPath('C:\\Users\\me\\a"b.txt')).toThrow('characters that are not allowed');
    expect(() => cleanLocalPath('C:\\Users\\me\\a\nb.txt')).toThrow('characters that are not allowed');
    expect(() => cleanLocalPath('')).toThrow('Missing the local file path');
  });

  it('builds batch lines for each action', () => {
    expect(sftpBatch('upload', 'C:/Users/me/a.txt', '/home/me/a.txt')).toBe('put "C:/Users/me/a.txt" "/home/me/a.txt"');
    expect(sftpBatch('download', 'C:/Users/me/a.txt', '/home/me/a.txt')).toBe('get "/home/me/a.txt" "C:/Users/me/a.txt"');
    expect(sftpBatch('list', '', '/home/me')).toBe('ls -la "/home/me"');
    expect(sftpBatch('mkdir', '', '/home/me/new')).toBe('mkdir "/home/me/new"');
  });

  it('builds a key-mode sftp command with the batch in base64 and the size guard', () => {
    const batch = sftpBatch('upload', 'C:/Users/me/report.txt', '/home/me/report.txt');
    const cmd = buildSftpCommand(box, batch, { token: 't1', action: 'upload', localPath: 'C:/Users/me/report.txt' });
    expect(cmd).toContain('sftp -b $batch -o BatchMode=yes');
    expect(cmd).toContain('-o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new -P 2222 -i "C:\\keys\\id_ed25519" tester@example.com');
    expect(cmd).toContain(`-gt ${SFTP_MAX_BYTES}`);
    expect(cmd).toContain('atlas-sftp-t1.txt');
    expect(batchFrom(cmd)).toBe(batch);
    expect(cmd).not.toContain('/home/me/report.txt');
    expect(cmd).toContain('[IO.File]::Delete($batch)');
  });

  it('builds a password-mode sftp command without the password or a key flag', () => {
    const cmd = buildSftpCommand(pwBox, 'ls -la "/home/me"', { token: 't2', action: 'list' });
    expect(cmd).toContain('sftp -b $batch -o BatchMode=no -o NumberOfPasswordPrompts=1');
    expect(cmd).toContain('-P 22 tester@example.com');
    expect(cmd).not.toContain(' -i ');
    expect(cmd).toContain('atlas-askpass-t2.cmd');
    expect(cmd).toContain('[IO.File]::Delete($askpass)');
    expect(cmd).not.toContain(SECRET);
    expect(batchFrom(cmd)).toBe('ls -la "/home/me"');
  });
});

describe('running SFTP requests', () => {
  it('uploads with key login and returns a short result', async () => {
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: '' }));
    const out = await runSftp(box, { action: 'upload', localPath: 'C:\\Users\\me\\report.txt', remotePath: '/home/me/report.txt' }, { runner: runner as unknown as CommandRunner });
    expect(out).toBe('Uploaded C:/Users/me/report.txt to Box:/home/me/report.txt.');
    const req = runner.mock.calls[0][0] as unknown as { command: string; env?: Record<string, string>; timeoutMs: number };
    expect(req.env).toBeUndefined();
    expect(req.timeoutMs).toBe(120000);
    expect(batchFrom(req.command)).toBe('put "C:/Users/me/report.txt" "/home/me/report.txt"');
  });

  it('downloads and lists with password login and passes the password only in the environment', async () => {
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: 'drwxr-xr-x 2 me me 4096 report.txt' }));
    const out = await runSftp(pwBox, { action: 'list', remotePath: '/home/me' }, { runner: runner as unknown as CommandRunner, password: SECRET });
    expect(out).toBe('Exit code 0.\ndrwxr-xr-x 2 me me 4096 report.txt');
    const req = runner.mock.calls[0][0] as unknown as { command: string; env?: Record<string, string>; timeoutMs?: number };
    expect(req.env).toEqual({ ATLAS_SSH_PASSWORD: SECRET });
    expect(req.command).not.toContain(SECRET);
    const down = await runSftp(pwBox, { action: 'download', localPath: 'C:\\Users\\me\\a.txt', remotePath: '/home/me/a.txt' }, { runner: runner as unknown as CommandRunner, password: SECRET });
    expect(down).toBe('Downloaded PwBox:/home/me/a.txt to C:/Users/me/a.txt.');
    const downReq = runner.mock.calls[1][0] as unknown as { command: string; env?: Record<string, string>; timeoutMs?: number };
    expect(downReq.command).toContain('$dst');
    expect(batchFrom(downReq.command)).toBe('get "/home/me/a.txt" "C:/Users/me/a.txt"');
  });

  it('reports a non-zero exit code, a runner error and a timeout', async () => {
    const fail = jest.fn(async () => ({ code: 1, output: 'remote open "/nope": No such file' }));
    const out = await runSftp(box, { action: 'list', remotePath: '/nope' }, { runner: fail as unknown as CommandRunner });
    expect(out).toBe('Exit code 1.\nremote open "/nope": No such file');
    const broken = jest.fn(async () => ({ code: -1, output: '', error: SSH_NEEDS_WINDOWS }));
    await expect(runSftp(box, { action: 'list' }, { runner: broken as unknown as CommandRunner })).rejects.toThrow(SSH_NEEDS_WINDOWS);
    const slow = jest.fn(async () => ({ code: -1, output: 'partial', timedOut: true }));
    await expect(runSftp(box, { action: 'list' }, { runner: slow as unknown as CommandRunner, })).resolves.toContain('reached the time limit');
  });

  it('checks the build, the password and the allowed folders before it runs', async () => {
    const runner = jest.fn(async () => ({ code: 0, output: '' }));
    await expect(runSftp(box, { action: 'list' })).rejects.toThrow(SSH_NEEDS_WINDOWS);
    await expect(runSftp(pwBox, { action: 'list' }, { runner: runner as unknown as CommandRunner })).rejects.toThrow('No password is saved');
    g.atlasHost = { shell: { run: jest.fn(), env: false } };
    await expect(runSftp(pwBox, { action: 'list' }, { password: SECRET })).rejects.toThrow(SSH_PASSWORD_NEEDS_UPDATE);
    const blocked = runSftp(box, { action: 'upload', localPath: 'D:\\secret\\a.txt', remotePath: '/home/me/a.txt' }, { runner: runner as unknown as CommandRunner, folders: ['C:\\code\\shop'] });
    await expect(blocked).rejects.toThrow('outside the folders allowed');
    expect(runner).not.toHaveBeenCalled();
  });
});

describe('SSH tools with password login and SFTP', () => {
  it('declares three Windows-only tools with ids that match the dispatcher', () => {
    expect(SSH_TOOL_SPECS.map((t) => t.id).sort()).toEqual([...SSH_TOOL_IDS].sort());
    expect(SSH_TOOL_SPECS.every((t) => t.windowsOnly)).toBe(true);
    expect(SSH_TOOL_IDS.has('ssh_transfer')).toBe(true);
    expect(SSH_TOOL_SPECS.find((t) => t.id === 'ssh_transfer')?.parameters.action?.enum).toEqual(['upload', 'download', 'list', 'mkdir']);
  });

  it('adds a password host, points the person to Settings and runs with the saved password', async () => {
    const added = await runSshTool('ssh_hosts', { action: 'add', name: 'PwBox', host: 'example.com', user: 'tester', port: '2222', auth: 'password' });
    expect(added).toContain('Login: password');
    expect(added).toContain('Settings > SSH hosts');
    expect(await runSshHostsTool({ action: 'list' })).toContain('password login');
    const saved = findSshHost('PwBox')!;
    await saveSshPassword(saved.id, SECRET);
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: 'atlas-ssh-ok' }));
    await expect(runSshHostsTool({ action: 'test', name: 'PwBox' }, runner as unknown as CommandRunner)).resolves.toContain('Connected to PwBox');
    const req = runner.mock.calls[0][0] as unknown as { command: string; env?: Record<string, string>; timeoutMs?: number };
    expect(req.env).toEqual({ ATLAS_SSH_PASSWORD: SECRET });
    expect(req.command).not.toContain(SECRET);
    await expect(runSshExecTool({ host: 'PwBox', command: 'uptime', timeout_seconds: '30' }, runner as unknown as CommandRunner)).resolves.toContain('Exit code 0.');
    expect((runner.mock.calls[1][0] as unknown as { timeoutMs: number }).timeoutMs).toBe(30000);
    await expect(runSshHostsTool({ action: 'remove', name: 'PwBox' })).resolves.toContain('Removed');
    expect(keychainStore.has(sshPasswordService(saved.id))).toBe(false);
  });

  it('runs upload, download, list and mkdir through ssh_transfer', async () => {
    useSshHosts.getState().addHost({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
    useShellPolicy.setState({ folders: ['C:\\code\\shop'] });
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: '' }));
    const call = (args: Record<string, unknown>) => runSshTransferTool({ host: 'Box', ...args }, runner as unknown as CommandRunner);
    await expect(call({ action: 'upload', local_path: 'C:\\code\\shop\\a.txt', remote_path: '/home/me/a.txt' })).resolves.toBe('Uploaded C:/code/shop/a.txt to Box:/home/me/a.txt.');
    await expect(call({ action: 'mkdir', remote_path: '/home/me/new' })).resolves.toBe('Made the folder /home/me/new on Box.');
    await expect(call({ action: 'list' })).resolves.toBe('Exit code 0.\n(no output)');
    const batches = runner.mock.calls.map((c) => batchFrom((c[0] as unknown as { command: string }).command));
    expect(batches).toEqual(['put "C:/code/shop/a.txt" "/home/me/a.txt"', 'mkdir "/home/me/new"', 'ls -la "."']);
    await expect(call({ action: 'upload', local_path: 'C:\\elsewhere\\a.txt', remote_path: '/home/me/a.txt' })).rejects.toThrow('outside the folders allowed');
    await expect(call({ action: 'explode' })).rejects.toThrow('Unknown ssh_transfer action');
    await expect(runSshTransferTool({ action: 'list' })).rejects.toThrow('Missing the SSH host');
    await expect(runSshTransferTool({ host: 'Ghost', action: 'list' })).rejects.toThrow('no SSH host called "Ghost"');
  });

  it('routes ssh_transfer through runSshTool', async () => {
    useSshHosts.getState().addHost({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
    const runner = jest.fn(async (_req: unknown) => ({ code: 0, output: '' }));
    await expect(runSshTool('ssh_transfer', { host: 'Box', action: 'list', remote_path: '/tmp' }, runner as unknown as CommandRunner))
      .resolves.toBe('Exit code 0.\n(no output)');
  });
});
