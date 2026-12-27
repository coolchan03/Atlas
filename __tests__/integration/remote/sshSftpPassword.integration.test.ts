/**
 * End to end with a fake Windows desktop shell and a fake keychain: save a password SSH host, run a command and SFTP
 * transfers through the tools, and check that the password travels only in the command environment while other builds
 * get a clear "needs Windows" message.
 */
import * as Keychain from 'react-native-keychain';
import { findSshHost, useSshHosts } from '../../../src/remote/sshClient';
import { saveSshPassword } from '../../../src/remote/sshSecrets';
import { runSshTool } from '../../../src/remote/sshTool';
import { useShellPolicy } from '../../../src/services/tools/shellPolicy';

const g = globalThis as unknown as { atlasHost?: unknown };
const keychain = Keychain as unknown as { setGenericPassword: jest.Mock; getGenericPassword: jest.Mock; resetGenericPassword: jest.Mock };
const shellRun = jest.fn();
const SECRET = 'correct horse battery staple';
let keychainStore: Map<string, string>;

function decodeRemoteScript(command: string): string {
  const match = command.match(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d \| sh/);
  return match ? Buffer.from(match[1], 'base64').toString('utf8') : '';
}

function decodeBatch(command: string): string {
  const match = command.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/);
  return match ? Buffer.from(match[1], 'base64').toString('utf8') : '';
}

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
  shellRun.mockReset();
  useSshHosts.setState({ hosts: [] });
  useShellPolicy.setState({ folders: [] });
  // A Windows desktop build with the SSH password capability flag.
  g.atlasHost = { shell: { run: shellRun, env: true } };
});

afterEach(() => {
  delete g.atlasHost;
  jest.restoreAllMocks();
});

describe('SSH password and SFTP flow with the desktop shell', () => {
  it('runs a command on a password host and keeps the password out of the command text', async () => {
    shellRun.mockResolvedValueOnce({ code: 0, output: 'Linux box 6.8' });
    await runSshTool('ssh_hosts', { action: 'add', name: 'Pw', host: 'example.com', user: 'tester', port: '2222', auth: 'password' });
    await saveSshPassword(findSshHost('Pw')!.id, SECRET);
    const out = await runSshTool('ssh_exec', { host: 'Pw', command: 'uname -a' });
    expect(out).toBe('Exit code 0.\nLinux box 6.8');
    const req = shellRun.mock.calls[0][0] as { command: string; env?: Record<string, string>; approved: boolean; timeoutMs: number };
    expect(req.approved).toBe(true);
    expect(req.timeoutMs).toBe(60000);
    expect(req.env).toEqual({ ATLAS_SSH_PASSWORD: SECRET });
    expect(req.command).not.toContain(SECRET);
    expect(req.command).toContain('-o BatchMode=no');
    expect(req.command).toContain('-o NumberOfPasswordPrompts=1');
    expect(req.command).toContain('SSH_ASKPASS');
    expect(decodeRemoteScript(req.command)).toBe('uname -a');
  });

  it('uploads and lists files over SFTP on a password host', async () => {
    await runSshTool('ssh_hosts', { action: 'add', name: 'Pw', host: 'example.com', user: 'tester', auth: 'password' });
    await saveSshPassword(findSshHost('Pw')!.id, SECRET);
    shellRun.mockResolvedValueOnce({ code: 0, output: '' });
    const uploaded = await runSshTool('ssh_transfer', {
      host: 'Pw', action: 'upload', local_path: 'C:\\Users\\me\\report.txt', remote_path: '/home/tester/report.txt',
    });
    expect(uploaded).toBe('Uploaded C:/Users/me/report.txt to Pw:/home/tester/report.txt.');
    const upReq = shellRun.mock.calls[0][0] as { command: string; env?: Record<string, string>; timeoutMs: number };
    expect(upReq.env).toEqual({ ATLAS_SSH_PASSWORD: SECRET });
    expect(upReq.command).not.toContain(SECRET);
    expect(upReq.command).toContain('sftp -b $batch -o BatchMode=no');
    expect(upReq.command).toContain('-P 22 tester@example.com');
    expect(decodeBatch(upReq.command)).toBe('put "C:/Users/me/report.txt" "/home/tester/report.txt"');
    expect(upReq.timeoutMs).toBe(120000);

    shellRun.mockResolvedValueOnce({ code: 0, output: 'drwxr-xr-x report.txt' });
    const listed = await runSshTool('ssh_transfer', { host: 'Pw', action: 'list', remote_path: '/home/tester' });
    expect(listed).toBe('Exit code 0.\ndrwxr-xr-x report.txt');
    expect(decodeBatch((shellRun.mock.calls[1][0] as { command: string }).command)).toBe('ls -la "/home/tester"');
  });

  it('refuses a password host with no saved password before it calls the shell', async () => {
    await runSshTool('ssh_hosts', { action: 'add', name: 'Pw', host: 'example.com', user: 'tester', auth: 'password' });
    await expect(runSshTool('ssh_exec', { host: 'Pw', command: 'uptime' })).rejects.toThrow('No password is saved for the SSH host "Pw"');
    await expect(runSshTool('ssh_transfer', { host: 'Pw', action: 'list' })).rejects.toThrow('No password is saved');
    expect(shellRun).not.toHaveBeenCalled();
  });

  it('tells the person to update when the shell has no password channel', async () => {
    g.atlasHost = { shell: { run: shellRun, env: false } };
    await runSshTool('ssh_hosts', { action: 'add', name: 'Pw', host: 'example.com', user: 'tester', auth: 'password' });
    await saveSshPassword(findSshHost('Pw')!.id, SECRET);
    await expect(runSshTool('ssh_exec', { host: 'Pw', command: 'uptime' })).rejects.toThrow('needs the updated Windows desktop app');
    await expect(runSshTool('ssh_transfer', { host: 'Pw', action: 'list' })).rejects.toThrow('needs the updated Windows desktop app');
    expect(shellRun).not.toHaveBeenCalled();
  });

  it('gives a clear needs-Windows message on other builds without a fake runner', async () => {
    delete g.atlasHost;
    await runSshTool('ssh_hosts', { action: 'add', name: 'KeyBox', host: 'example.com', user: 'tester', identity_file: 'C:\\keys\\id' });
    const needs = 'SSH needs the Windows desktop app with the built-in OpenSSH client';
    await expect(runSshTool('ssh_exec', { host: 'KeyBox', command: 'uptime' })).rejects.toThrow(needs);
    await expect(runSshTool('ssh_hosts', { action: 'test', name: 'KeyBox' })).rejects.toThrow(needs);
    await expect(runSshTool('ssh_transfer', { host: 'KeyBox', action: 'list' })).rejects.toThrow(needs);
    await expect(runSshTool('ssh_hosts', { action: 'add', name: 'Pw', host: 'example.com', user: 'tester', auth: 'password' })).resolves.toContain('Login: password');
  });
});
