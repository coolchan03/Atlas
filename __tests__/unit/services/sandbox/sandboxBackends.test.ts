import {
  SANDBOX_BACKENDS, backendLabel, buildDockerCommand, buildSshRemoteScript, DOCKER_RUNTIMES,
  runOnSandboxBackend, selectedSandboxBackend, useSandboxBackends,
} from '../../../../src/services/sandbox/sandboxBackends';
import { useSshHosts } from '../../../../src/remote/sshClient';
import type { CommandRunner } from '../../../../src/remote/sshClient';
import { useShellPolicy } from '../../../../src/services/tools/shellPolicy';

const decode = (b64: string): string => Buffer.from(b64, 'base64').toString('utf8');

describe('sandbox backend choice', () => {
  beforeEach(() => {
    useSandboxBackends.setState({ backend: 'local', sshHost: '' });
  });

  it('starts local and saves a new choice', () => {
    expect(selectedSandboxBackend()).toBe('local');
    useSandboxBackends.getState().setBackend('docker');
    expect(selectedSandboxBackend()).toBe('docker');
    useSandboxBackends.getState().setSshHost('  Box  ');
    expect(useSandboxBackends.getState().sshHost).toBe('Box');
    expect(SANDBOX_BACKENDS.map((b) => b.id)).toEqual(['local', 'docker', 'ssh']);
    expect(backendLabel('ssh')).toBe('SSH host');
  });
});

describe('docker command', () => {
  it('keeps the container locked down with network access and sends the program and input as base64', () => {
    const cmd = buildDockerCommand('python', 'print(input() + "!")', 'héllo');
    expect(cmd).toMatch(/^docker run --rm --memory 256m --cpus 1 --read-only --tmpfs \/tmp python:3\.12-alpine sh -c "/);
    expect(cmd).not.toContain('--network none');
    const matches = [...cmd.matchAll(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d/g)];
    expect(matches).toHaveLength(2);
    expect(decode(matches[0][1])).toBe('print(input() + "!")');
    expect(decode(matches[1][1])).toBe('héllo');
    expect(cmd).toContain('| python3 /tmp/app.py');
  });

  it('uses node for JavaScript', () => {
    const cmd = buildDockerCommand('javascript', 'console.log(1)', '');
    expect(cmd).toContain('node:22-alpine');
    expect(cmd).toContain('| node /tmp/app.js');
    expect(DOCKER_RUNTIMES.javascript.image).toBe('node:22-alpine');
  });

  it('refuses other languages and oversized payloads', () => {
    expect(() => buildDockerCommand('typescript', 'let a = 1', '')).toThrow('Only JavaScript and Python');
    expect(() => buildDockerCommand('javascript', 'x'.repeat(6001), '')).toThrow('program is too long');
    expect(() => buildDockerCommand('javascript', 'x', 'y'.repeat(6001))).toThrow('input is too long');
  });
});

describe('SSH remote script', () => {
  it('writes the program and input on the remote side, then runs it and cleans up', () => {
    const script = buildSshRemoteScript('javascript', 'console.log(input())', '42');
    expect(script).toMatch(/mkdir -p '\/tmp\/atlas-run-[a-z0-9]+-[a-z0-9]+'/);
    const matches = [...script.matchAll(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d/g)];
    expect(matches).toHaveLength(2);
    expect(decode(matches[0][1])).toBe('console.log(input())');
    expect(decode(matches[1][1])).toBe('42');
    expect(script).toContain('| node \'/tmp/atlas-run-');
    expect(script).toContain('rm -rf \'/tmp/atlas-run-');
    expect(script.endsWith('exit $rc')).toBe(true);
  });
});

describe('runOnSandboxBackend', () => {
  beforeEach(() => {
    useSandboxBackends.setState({ backend: 'local', sshHost: '' });
    useSshHosts.setState({ hosts: [] });
  });

  it('returns null for the local backend and for JSON', async () => {
    await expect(runOnSandboxBackend('python', 'print(1)')).resolves.toBeNull();
    useSandboxBackends.getState().setBackend('docker');
    await expect(runOnSandboxBackend('json', '{}')).resolves.toBeNull();
  });

  it('runs JavaScript in docker and returns the output', async () => {
    useSandboxBackends.getState().setBackend('docker');
    const runner = jest.fn(async (_req: { command: string }) => ({ code: 0, output: '42\n' }));
    const result = await runOnSandboxBackend('javascript', 'console.log(42)', { runner: runner as unknown as CommandRunner });
    expect(result).toEqual({ ok: true, output: '42' });
    expect(runner.mock.calls[0][0].command).toContain('docker run');
  });

  it('reports a docker failure without throwing', async () => {
    useSandboxBackends.getState().setBackend('docker');
    const runner = jest.fn(async () => ({ code: 125, output: 'Cannot connect to the Docker daemon' }));
    const result = await runOnSandboxBackend('python', 'print(1)', { runner: runner as unknown as CommandRunner });
    expect(result?.ok).toBe(false);
    expect(result?.output).toContain('Cannot connect');
    expect(result?.error).toContain('exited with code 125');
    expect(result?.error).toContain('python:3.12-alpine');
  });

  it('returns a failed result for a language the remote backends do not know', async () => {
    useSandboxBackends.getState().setBackend('docker');
    const result = await runOnSandboxBackend('typescript', 'let a = 1', {});
    expect(result?.ok).toBe(false);
    expect(result?.error).toContain('Only JavaScript and Python');
  });

  it('reports an empty or unknown SSH host', async () => {
    useSandboxBackends.getState().setBackend('ssh');
    expect((await runOnSandboxBackend('python', 'print(1)'))?.error).toContain('No SSH host is chosen');
    useSandboxBackends.getState().setSshHost('Ghost');
    expect((await runOnSandboxBackend('python', 'print(1)'))?.error).toContain('"Ghost"');
  });

  it('runs JavaScript on the saved SSH host', async () => {
    useSshHosts.getState().addHost({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
    useSandboxBackends.getState().setBackend('ssh');
    useSandboxBackends.getState().setSshHost('Box');
    const runner = jest.fn(async (_req: { command: string }) => ({ code: 0, output: '7' }));
    const result = await runOnSandboxBackend('javascript', 'console.log(7)', { input: '', runner: runner as unknown as CommandRunner });
    expect(result).toEqual({ ok: true, output: '7' });
    const command = runner.mock.calls[0][0].command;
    expect(command).toContain('tester@example.com');
    expect(command).toContain('base64 -d | sh');
  });

  it('reports a missing shell as a failed result, not a throw', async () => {
    useSshHosts.getState().addHost({ name: 'Box', host: 'example.com', user: 'tester', port: 22, identityFile: '' });
    const result = await runOnSandboxBackend('python', 'print(1)', { backend: 'ssh', sshHost: 'Box' });
    expect(result?.ok).toBe(false);
    expect(result?.error).toContain('SSH needs the Windows desktop app');
  });

  it('tells Docker apart from SSH when the Windows desktop app is not there', async () => {
    const result = await runOnSandboxBackend('python', 'print(1)', { backend: 'docker' });
    expect(result?.ok).toBe(false);
    expect(result?.error).toContain('Docker needs the Windows desktop app');
    expect(result?.error).toContain('Docker Desktop');
    expect(result?.error).not.toContain('SSH');
  });

  it('gives the desktop shell the same allowed folders as the shell tool', async () => {
    useShellPolicy.setState({ folders: ['/work'] });
    try {
      const runner = jest.fn(async (_req: { folders?: string[] }) => ({ code: 0, output: 'ok' }));
      await runOnSandboxBackend('javascript', 'console.log(1)', { backend: 'docker', runner: runner as unknown as CommandRunner });
      expect(runner.mock.calls[0][0].folders).toEqual(['/work']);
    } finally {
      useShellPolicy.setState({ folders: [] });
    }
  });
});
