import { base64Utf8, capOutput, utf8Bytes } from '../../../src/remote/textEncode';
import {
  buildSshCommand, cleanSshHost, findSshHost, runSshScript, sshExec, sshRunnerAvailable, sshTest,
  useSshHosts, type CommandRunner, type SshHost, type SshHostInput,
} from '../../../src/remote/sshClient';
import { runSshHostsTool, runSshTool, runSshExecTool, SSH_TOOL_IDS, SSH_TOOL_SPECS } from '../../../src/remote/sshTool';

const box: SshHost = {
  id: 'ssh-1', name: 'Box', host: 'example.com', port: 2222, user: 'tester', identityFile: 'C:\\Users\\me\\.ssh\\id_ed25519',
};

const okRunner = (output = 'done'): jest.Mock => jest.fn(async () => ({ code: 0, output }));

describe('text encode helpers', () => {
  it('encodes plain ASCII and UTF-8 text as base64', () => {
    expect(base64Utf8('hello')).toBe('aGVsbG8=');
    expect(base64Utf8('print("héllo")')).toBe(Buffer.from('print("héllo")', 'utf8').toString('base64'));
    expect(base64Utf8('a')).toBe('YQ==');
    expect(base64Utf8('')).toBe('');
  });

  it('handles a surrogate pair as one character', () => {
    expect(utf8Bytes('😀')).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(base64Utf8('😀')).toBe(Buffer.from('😀', 'utf8').toString('base64'));
  });

  it('cuts long output with a note', () => {
    expect(capOutput('abcdef', 3)).toBe('abc\n[output cut at 3 characters]');
    expect(capOutput('abc', 3)).toBe('abc');
  });
});

describe('SSH host validation', () => {
  it('cleans a valid host and fills the default port', () => {
    expect(cleanSshHost({ name: ' Box ', host: ' example.com ', user: 'tester', port: 0 as unknown as number, identityFile: '' }))
      .toEqual({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
  });

  it('accepts IPv6 and host names with dashes', () => {
    expect(cleanSshHost({ name: 'v6', host: '2001:db8::1', user: 'me', port: 2200, identityFile: '' }).host).toBe('2001:db8::1');
  });

  it('rejects a bad host with a sentence the person can act on', () => {
    const cases: Array<{ input: SshHostInput; message: string }> = [
      { input: { name: '', host: 'a', user: 'u', port: 22, identityFile: '' }, message: 'short name' },
      { input: { name: 'Box', host: 'bad host', user: 'u', port: 22, identityFile: '' }, message: 'not a host name' },
      { input: { name: 'Box', host: 'a', user: 'bad user', port: 22, identityFile: '' }, message: 'valid SSH user' },
      { input: { name: 'Box', host: 'a', user: 'u', port: 70000, identityFile: '' }, message: 'port' },
      { input: { name: 'Box', host: 'a', user: 'u', port: 22, identityFile: 'C:\\keys\\"evil".pem' }, message: 'identity file path' },
      { input: { name: 'Box', host: 'a', user: 'u', port: 22, identityFile: '$(whoami)' }, message: 'identity file path' },
    ];
    for (const { input, message } of cases) expect(() => cleanSshHost(input)).toThrow(message);
  });
});

describe('SSH command building', () => {
  it('uses key login, the saved port and the key file, and keeps the script in base64', () => {
    const cmd = buildSshCommand(box, 'echo "hi $HOME"');
    expect(cmd).toMatch(/^ssh -o BatchMode=yes -o ConnectTimeout=10 /);
    expect(cmd).toContain('-o StrictHostKeyChecking=accept-new');
    expect(cmd).toContain('-p 2222 -i "C:\\Users\\me\\.ssh\\id_ed25519" tester@example.com -- "');
    const encoded = cmd.match(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d \| sh/)![1];
    expect(Buffer.from(encoded, 'base64').toString('utf8')).toBe('echo "hi $HOME"');
    // The local shell sees only safe characters inside the quoted remote command.
    expect(encoded).not.toMatch(/["'$`]/);
  });

  it('leaves out the key flag when no key file is set and clamps the connect timeout', () => {
    const cmd = buildSshCommand({ ...box, identityFile: '' }, 'true', 0);
    expect(cmd).not.toContain(' -i ');
    expect(cmd).toContain('-o ConnectTimeout=1 ');
  });
});

describe('running SSH commands', () => {
  it('returns exit code and output from the runner', async () => {
    const runner = okRunner('Linux box');
    const out = await runSshScript(box, 'uname -a', { runner: runner as unknown as CommandRunner });
    expect(out).toBe('Exit code 0.\nLinux box');
    const req = runner.mock.calls[0][0] as { command: string; timeoutMs: number; folders: string[] };
    expect(req.command).toContain('tester@example.com');
    expect(req.timeoutMs).toBe(60000);
    expect(Array.isArray(req.folders)).toBe(true);
  });

  it('reports a non-zero exit code with the remote output', async () => {
    const runner = jest.fn(async () => ({ code: 2, output: 'no such file' }));
    await expect(sshExec(box, 'cat missing', { runner: runner as unknown as CommandRunner })).resolves.toBe('Exit code 2.\nno such file');
  });

  it('says when the command reached the time limit', async () => {
    const runner = jest.fn(async () => ({ code: -1, output: 'still running', timedOut: true }));
    const out = await runSshScript(box, 'sleep 100', { timeoutMs: 5000, runner: runner as unknown as CommandRunner });
    expect(out).toBe('The SSH command reached the time limit (5 s) and was stopped.\nstill running');
  });

  it('passes on a runner error such as a missing ssh.exe', async () => {
    const runner = jest.fn(async () => ({ code: -1, output: '', error: 'SSH needs the Windows desktop app' }));
    await expect(runSshScript(box, 'true', { runner: runner as unknown as CommandRunner })).rejects.toThrow('SSH needs the Windows desktop app');
  });

  it('refuses an empty or very long command', async () => {
    const runner = okRunner();
    await expect(sshExec(box, '   ', { runner: runner as unknown as CommandRunner })).rejects.toThrow('Missing the command');
    await expect(sshExec(box, 'x'.repeat(20001), { runner: runner as unknown as CommandRunner })).rejects.toThrow('too long');
    expect(runner).not.toHaveBeenCalled();
  });

  it('test connection checks for the marker', async () => {
    const runner = okRunner('atlas-ssh-ok');
    await expect(sshTest(box, { runner: runner as unknown as CommandRunner })).resolves.toBe('Connected to Box (tester@example.com:2222).');
    const bad = jest.fn(async () => ({ code: 0, output: 'something else' }));
    await expect(sshTest(box, { runner: bad as unknown as CommandRunner })).rejects.toThrow('did not answer as expected');
  });

  it('says plainly when this build has no shell for ssh', () => {
    expect(sshRunnerAvailable()).toBe(false);
  });
});

describe('SSH host store', () => {
  beforeEach(() => {
    useSshHosts.setState({ hosts: [] });
  });

  it('adds, finds and removes hosts', () => {
    const saved = useSshHosts.getState().addHost({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
    expect(findSshHost('box')?.id).toBe(saved.id);
    expect(findSshHost(saved.id)?.name).toBe('Box');
    expect(findSshHost('nope')).toBeUndefined();
    expect(() => useSshHosts.getState().addHost({ name: 'box', host: 'other.com', user: 'tester', port: 22, identityFile: '' })).toThrow('already an SSH host');
    expect(useSshHosts.getState().removeHost('BOX')).toBe(true);
    expect(useSshHosts.getState().removeHost('Box')).toBe(false);
  });
});

describe('SSH tools', () => {
  beforeEach(() => {
    useSshHosts.setState({ hosts: [] });
  });

  it('lists an empty list with instructions', async () => {
    await expect(runSshHostsTool({})).resolves.toContain('No SSH hosts are saved');
  });

  it('adds, lists, tests and removes through the tool', async () => {
    const added = await runSshTool('ssh_hosts', { action: 'add', name: 'Box', host: 'example.com', user: 'tester', port: '2222', identity_file: '/home/me/.ssh/id_ed25519' });
    expect(added).toBe('Saved SSH host "Box" (tester@example.com:2222).');
    expect(await runSshHostsTool({ action: 'list' })).toContain('- Box (');
    const runner = jest.fn(async (_req: { timeoutMs?: number }) => ({ code: 0, output: 'atlas-ssh-ok' }));
    await expect(runSshHostsTool({ action: 'test', name: 'Box' }, runner as unknown as CommandRunner)).resolves.toContain('Connected to Box');
    await expect(runSshExecTool({ host: 'Box', command: 'uptime', timeout_seconds: '30' }, runner as unknown as CommandRunner)).resolves.toContain('Exit code 0.');
    expect(runner.mock.calls[1][0].timeoutMs).toBe(30000);
    await expect(runSshHostsTool({ action: 'remove', name: 'Box' })).resolves.toContain('Removed');
    await expect(runSshHostsTool({ action: 'remove', name: 'Box' })).rejects.toThrow('no SSH host called');
  });

  it('rejects an unknown action and a missing host', async () => {
    await expect(runSshHostsTool({ action: 'explode' })).rejects.toThrow('Unknown ssh_hosts action');
    await expect(runSshExecTool({ host: 'Ghost', command: 'ls' })).rejects.toThrow('no SSH host called "Ghost"');
    await expect(runSshExecTool({ command: 'ls' })).rejects.toThrow('Missing the SSH host');
    await expect(runSshTool('ssh_other', {})).rejects.toThrow('Unknown SSH tool');
  });

  it('sends remove with just a host name in the host field', async () => {
    await runSshHostsTool({ action: 'add', name: 'Box', host: 'example.com', user: 'tester' });
    await expect(runSshHostsTool({ action: 'remove', host: 'Box' })).resolves.toContain('Removed');
  });

  it('declares two Windows-only tools with ids that match the dispatcher', () => {
    expect(SSH_TOOL_SPECS.map((t) => t.id).sort()).toEqual([...SSH_TOOL_IDS].sort());
    expect(SSH_TOOL_SPECS.every((t) => t.windowsOnly)).toBe(true);
  });
});
