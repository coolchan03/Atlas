import { createServerSyncClient } from '../../../src/collaboration/syncServerClient';
import { SharedSpaceService } from '../../../src/collaboration/sharedSpaceService';

function snapshot() {
  const service = new SharedSpaceService();
  const space = service.createSpace({ name: 'Team', createdBy: 'owner' });
  return service.exportSnapshot('owner', space.id);
}

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

it('pushes a valid snapshot with a bearer token and reads the revision', async () => {
  const fetchImpl = jest.fn(async () => response({ ok: true, revision: 'rev-2' }));
  const client = createServerSyncClient({ baseUrl: 'https://sync.example.com/', getAccessToken: async () => 'secret-token', fetchImpl: fetchImpl as unknown as typeof fetch });
  const data = snapshot();
  await expect(client.push(data)).resolves.toEqual({ ok: true, revision: 'rev-2' });
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://sync.example.com/spaces/sync/push');
  expect(init.method).toBe('POST');
  expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer secret-token' });
  expect(String(init.body)).toContain('"version":1');
  expect(String(init.body)).not.toContain('secret-token');
});

it('pulls a snapshot and rejects invalid or unconfirmed replies', async () => {
  const data = snapshot();
  const fetchImpl = jest.fn(async () => response({ ok: true, snapshot: data, revision: 'rev-3' }));
  const client = createServerSyncClient({ baseUrl: 'https://sync.example.com', getAccessToken: () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch });
  await expect(client.pull('space-1')).resolves.toMatchObject({ ok: true, revision: 'rev-3', snapshot: data });
  expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe('https://sync.example.com/spaces/sync/pull?spaceId=space-1');

  const bad = createServerSyncClient({ baseUrl: 'https://sync.example.com', getAccessToken: () => 'token', fetchImpl: (async () => response({ ok: true, snapshot: { version: 2 } })) as unknown as typeof fetch });
  await expect(bad.pull()).rejects.toThrow('invalid snapshot');

  const unconfirmed = createServerSyncClient({ baseUrl: 'https://sync.example.com', getAccessToken: () => 'token', fetchImpl: (async () => response({ ok: false })) as unknown as typeof fetch });
  await expect(unconfirmed.push(data)).rejects.toThrow('not confirmed');

  const unauthorized = createServerSyncClient({ baseUrl: 'https://sync.example.com', getAccessToken: () => 'secret-token', fetchImpl: (async () => response({}, 401)) as unknown as typeof fetch });
  const err = await unauthorized.push(data).catch((error: Error) => error.message);
  expect(err).toBe('Shared-space sync failed (HTTP 401).');
  expect(err).not.toContain('secret-token');

  const injected = createServerSyncClient({ baseUrl: 'https://sync.example.com', getAccessToken: () => 'token\r\nX-Evil: 1', fetchImpl: fetchImpl as unknown as typeof fetch });
  await expect(injected.pull()).rejects.toThrow('access token is not valid');
});

it('rejects invalid snapshots, insecure remote addresses and network failures without leaking tokens', async () => {
  const fetchImpl = jest.fn(async () => response({ ok: true }));
  const client = createServerSyncClient({ baseUrl: 'https://sync.example.com', getAccessToken: () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch });
  await expect(client.push({ version: 2 } as any)).rejects.toThrow('invalid shared-space snapshot');
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(() => createServerSyncClient({ baseUrl: 'http://sync.example.com', getAccessToken: () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch })).toThrow('HTTPS');
  expect(() => createServerSyncClient({ baseUrl: 'https://user:pass@sync.example.com', getAccessToken: () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch })).toThrow('credentials');
  expect(() => createServerSyncClient({ baseUrl: 'https://sync.example.com?token=x', getAccessToken: () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch })).toThrow('query');
  expect(() => createServerSyncClient({ baseUrl: 'http://localhost:8080', getAccessToken: () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch })).not.toThrow();
  const offline = createServerSyncClient({
    baseUrl: 'https://sync.example.com', getAccessToken: () => 'token',
    fetchImpl: (async () => { throw new Error('offline'); }) as unknown as typeof fetch,
  });
  const message = await offline.pull().catch((error: Error) => error.message);
  expect(message).toContain('Could not reach the shared-space server');
  expect(message).not.toContain('token');
});
