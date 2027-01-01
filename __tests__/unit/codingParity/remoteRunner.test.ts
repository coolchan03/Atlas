/** Remote runner: allowlisted hosts, safe argv quoting, approval, output bounds and no shell interpolation. */
import {
  RemoteHostRegistry, RemoteRunner, buildRemoteCommand, buildSshInvocation, shellQuoteToken, validateRemoteHost,
  type RemoteTransport, type RemoteTransportRequest,
} from '../../../src/coding/parity/remoteRunner';
import type { CommandResult } from '../../../src/coding/parity/types';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';

function host(extra: Record<string, unknown> = {}) {
  return { id: 'work', host: 'dev.example.com', user: 'sam', port: 2222, label: 'Dev box', allowedCommands: ['git', 'npm'], ...extra };
}

it('validates hosts, ports, users and allowlisted commands', () => {
  expect(validateRemoteHost(host() as any)).toMatchObject({ id: 'work', host: 'dev.example.com', user: 'sam', port: 2222 });
  expect(validateRemoteHost(host({ allowedCommands: undefined }) as any).allowedCommands).toContain('git');
  for (const bad of [
    { id: 'bad id' }, { host: '-oProxyCommand=evil' }, { host: 'dev example.com' }, { user: 'root;rm' },
    { port: 0 }, { port: 70000 }, { port: 1.5 }, { allowedCommands: ['sh'] }, { allowedCommands: ['bash'] },
    { allowedCommands: ['git;rm'] }, { allowedCommands: [] },
  ]) {
    expect(() => validateRemoteHost(host(bad) as any)).toThrow();
  }
});

it('quotes every remote token and builds a safe ssh argv', () => {
  expect(shellQuoteToken('plain')).toBe("'plain'");
  expect(shellQuoteToken("a'b; rm -rf /")).toBe("'a'\\''b; rm -rf /'");
  expect(() => shellQuoteToken('bad\nline')).toThrow();
  expect(() => shellQuoteToken('bad\0')).toThrow();
  expect(() => buildRemoteCommand([])).toThrow();
  expect(buildRemoteCommand(['git', 'status'])).toBe("'git' 'status'");
  expect(buildRemoteCommand(['git', 'log', '--format=%h; rm -rf /'])).toBe("'git' 'log' '--format=%h; rm -rf /'");
  const invocation = buildSshInvocation(host() as any, buildRemoteCommand(['git', 'status']));
  expect(invocation).toEqual({
    command: 'ssh',
    args: ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-p', '2222', 'sam@dev.example.com', "'git' 'status'"],
  });
});

it('stores hosts in a registry and returns copies', () => {
  const registry = new RemoteHostRegistry([host() as any]);
  expect(registry.list()).toHaveLength(1);
  expect(registry.get('work')?.host).toBe('dev.example.com');
  expect(() => registry.add(host({ id: 'bad id' }) as any)).toThrow();
  expect(registry.remove('work')).toBe(true);
  expect(registry.remove('work')).toBe(false);
  expect(registry.get('work')).toBeUndefined();
});

it('requires approval, rejects unknown hosts/commands and passes quoted argv to the transport', async () => {
  const registry = new RemoteHostRegistry([host() as any]);
  const run = jest.fn(async (_request: RemoteTransportRequest): Promise<CommandResult> => ({ code: 0, stdout: 'ok', stderr: '' }));
  const runner = new RemoteRunner(registry, { run });

  await expect(runner.run({ hostId: 'missing', argv: ['git', 'status'] })).rejects.toThrow(/allowlist/);
  await expect(runner.run({ hostId: 'work', argv: ['rm', '-rf', '/'] })).rejects.toThrow(/not allowed/);
  await expect(runner.run({ hostId: 'work', argv: ['git', 'status\nrm'] })).rejects.toThrow();
  await expect(runner.run({ hostId: 'work', argv: [] })).rejects.toThrow(/command/);

  const preview = await runner.run({ hostId: 'work', argv: ['git', 'log', '--format=%h; rm -rf /'] });
  expect(preview).toMatchObject({ executed: false, requiresApproval: true, hostId: 'work' });
  expect(preview.remotePreview).toBe('git log "--format=%h; rm -rf /"');
  expect(run).not.toHaveBeenCalled();

  const done = await runner.run({ hostId: 'work', argv: ['git', 'log', '--format=%h; rm -rf /'], approved: true, timeoutMs: 1 });
  expect(done).toMatchObject({ executed: true, code: 0, stdout: 'ok', stderr: '', hostId: 'work' });
  expect(run).toHaveBeenCalledWith(expect.objectContaining({
    argv: ['git', 'log', '--format=%h; rm -rf /'],
    remoteCommand: "'git' 'log' '--format=%h; rm -rf /'",
    timeoutMs: 1_000,
  }));
});

it('bounds output, reports non-zero exits and redacts transport errors', async () => {
  const registry = new RemoteHostRegistry([host() as any]);
  const transport: RemoteTransport = {
    run: jest.fn(async (request) => request.argv[1] === 'fail'
      ? { code: 2, stdout: 'x'.repeat(50), stderr: 'bad' }
      : { code: 0, stdout: 'y'.repeat(5_000), stderr: '', truncated: false }),
  };
  const runner = new RemoteRunner(registry, transport, { maxOutputChars: 500 });
  const large = await runner.run({ hostId: 'work', argv: ['git', 'big'], approved: true });
  expect(large.truncated).toBe(true);
  expect(large.stdout.length).toBeLessThan(560);
  const nonzero = await runner.run({ hostId: 'work', argv: ['git', 'fail'], approved: true });
  expect(nonzero).toMatchObject({ code: 2, stderr: 'bad', truncated: false });

  const broken = new RemoteRunner(registry, { run: async () => { throw new Error('connect failed with token=ghp_abcdefghijklmnopqrstuvwxyz123456'); } });
  let error = '';
  try { await broken.run({ hostId: 'work', argv: ['git', 'status'], approved: true }); } catch (caught) { error = (caught as Error).message; }
  expect(error).toContain('remote command failed');
  expect(error).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz123456');

  const noTransport = new RemoteRunner(registry);
  await expect(noTransport.run({ hostId: 'work', argv: ['git', 'status'], approved: true })).rejects.toThrow(/No remote transport/);
});

it('redacts stdout and stderr and enforces admin policy', async () => {
  const registry = new RemoteHostRegistry([host() as any]);
  const secret = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
  const runner = new RemoteRunner(registry, { run: async () => ({ code: 0, stdout: `token ${secret}`, stderr: `key ${secret}` }) });
  const outcome = await runner.run({ hostId: 'work', argv: ['git', 'status'], approved: true });
  expect(outcome.stdout).not.toContain(secret);
  expect(outcome.stderr).not.toContain(secret);
  expect(outcome.stdout).toContain('[redacted]');
  expect(outcome.stderr).toContain('[redacted]');

  const blocked = new RemoteRunner(registry, { run: async () => ({ code: 0, stdout: '', stderr: '' }) }, {
    policy: { ...EMPTY_ADMIN_POLICY, blockedTools: ['remote:work'] },
  });
  await expect(blocked.run({ hostId: 'work', argv: ['git', 'status'], approved: true })).rejects.toThrow(/blocked by policy/);
  const offline = new RemoteRunner(registry, { run: async () => ({ code: 0, stdout: '', stderr: '' }) }, {
    policy: { ...EMPTY_ADMIN_POLICY, offlineOnly: true },
  });
  await expect(offline.run({ hostId: 'work', argv: ['git', 'status'] })).rejects.toThrow(/Offline-only/);
});
