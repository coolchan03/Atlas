/**
 * End to end (with a fake desktop shell): save an SSH host, run a command on it through the tool, then pick the SSH and
 * docker sandbox backends and make sure run_code sends the program there and returns its output.
 */
import { useSshHosts } from '../../../src/remote/sshClient';
import { runSshTool } from '../../../src/remote/sshTool';
import { useSandboxBackends } from '../../../src/services/sandbox/sandboxBackends';
import { runSandboxTool } from '../../../src/services/sandbox/sandboxTools';
import { pythonSandbox } from '../../../src/services/sandbox/pythonSandbox';

type Host = { atlasHost?: unknown };
const g = globalThis as unknown as Host;
const shellRun = jest.fn();

function decodeRemoteScript(command: string): string {
  const marker = `-- "printf '%s' '`;
  const start = command.indexOf(marker);
  if (start < 0) return '';
  const rest = command.slice(start + marker.length);
  const encoded = rest.slice(0, rest.indexOf(`' | base64 -d | sh"`));
  return Buffer.from(encoded, 'base64').toString('utf8');
}

describe('SSH tools and sandbox backends together', () => {
  beforeEach(() => {
    g.atlasHost = { shell: { run: shellRun } };
    shellRun.mockReset();
    useSshHosts.setState({ hosts: [] });
    useSandboxBackends.setState({ backend: 'local', sshHost: '' });
  });

  afterEach(() => {
    delete g.atlasHost;
    jest.restoreAllMocks();
  });

  it('saves a host, runs a remote command, and keeps the command text encoded', async () => {
    shellRun.mockResolvedValueOnce({ code: 0, output: 'Linux box 6.8' });
    await runSshTool('ssh_hosts', { action: 'add', name: 'Box', host: 'example.com', user: 'tester', port: '2222', identity_file: 'C:\\keys\\id' });
    const out = await runSshTool('ssh_exec', { host: 'Box', command: 'uname -a' });
    expect(out).toBe('Exit code 0.\nLinux box 6.8');
    const req = shellRun.mock.calls[0][0] as { command: string; enabled: boolean; approved: boolean; timeoutMs: number };
    expect(req.command).toContain('tester@example.com');
    expect(req.command).toContain('-p 2222 -i "C:\\keys\\id"');
    expect(req.enabled).toBe(true);
    expect(req.approved).toBe(true);
    expect(req.timeoutMs).toBe(60000);
    expect(decodeRemoteScript(req.command)).toBe('uname -a');
  });

  it('runs Python on the SSH sandbox backend through run_code', async () => {
    await runSshTool('ssh_hosts', { action: 'add', name: 'Box', host: 'example.com', user: 'tester' });
    useSandboxBackends.getState().setBackend('ssh');
    useSandboxBackends.getState().setSshHost('Box');
    shellRun.mockResolvedValueOnce({ code: 0, output: '42\n' });
    const local = jest.spyOn(pythonSandbox, 'run');
    const out = await runSandboxTool({ code: 'print(6 * 7)', language: 'python' });
    expect(out).toBe('42');
    expect(local).not.toHaveBeenCalled();
    const script = decodeRemoteScript((shellRun.mock.calls[0][0] as { command: string }).command);
    expect(script).toContain('mkdir -p');
    expect(script).toContain('| python3 ');
    const codePart = script.match(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d > /)![1];
    expect(Buffer.from(codePart, 'base64').toString('utf8')).toBe('print(6 * 7)');
  });

  it('runs JavaScript in docker through run_code and keeps the sandbox locked down', async () => {
    useSandboxBackends.getState().setBackend('docker');
    shellRun.mockResolvedValueOnce({ code: 0, output: '7' });
    const out = await runSandboxTool({ code: 'console.log(7)', language: 'javascript' });
    expect(out).toBe('7');
    const command = (shellRun.mock.calls[0][0] as { command: string }).command;
    expect(command).toContain('docker run --rm --memory 256m --cpus 1 --read-only --tmpfs /tmp node:22-alpine');
    expect(command).not.toContain('--network none');
  });

  it('tells the model why a docker failure happened', async () => {
    useSandboxBackends.getState().setBackend('docker');
    shellRun.mockResolvedValueOnce({ code: 125, output: 'Cannot connect to the Docker daemon' });
    const out = await runSandboxTool({ code: 'print(1)', language: 'python' });
    expect(out).toContain('The code failed.');
    expect(out).toContain('docker backend exited with code 125');
    expect(out).toContain('Cannot connect to the Docker daemon');
  });

  it('keeps run_code local when the backend is local, even with a desktop shell present', async () => {
    const local = jest.spyOn(pythonSandbox, 'run').mockResolvedValue({ ok: true, output: 'local run' });
    const out = await runSandboxTool({ code: 'print(1)', language: 'python' });
    expect(out).toBe('local run');
    expect(local).toHaveBeenCalled();
    expect(shellRun).not.toHaveBeenCalled();
  });

  it('reports an unsupported language on a remote backend instead of running it locally', async () => {
    useSandboxBackends.getState().setBackend('docker');
    const local = jest.spyOn(pythonSandbox, 'run');
    const out = await runSandboxTool({ code: 'let a: number = 1; console.log(a)', language: 'typescript' });
    expect(out).toContain('The code failed.');
    expect(out).toContain('Only JavaScript and Python');
    expect(local).not.toHaveBeenCalled();
    expect(shellRun).not.toHaveBeenCalled();
  });
});
