/** In the Windows app, a tool server on the home network must still be reachable. Only the two request paths are faked. */
import { initializeServer } from '../../src/mcp/client';

const reply = { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18', serverInfo: { name: 's' } } }) };
const viaDesktop = jest.fn(async () => reply);

beforeEach(() => {
  (globalThis as { atlasHost?: unknown }).atlasHost = { httpRequest: viaDesktop };
  global.fetch = jest.fn(async () => ({ status: 200, ok: true, headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? 'application/json' : null) }, text: async () => reply.body })) as unknown as typeof fetch;
  viaDesktop.mockClear();
});
afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('sends secure addresses through the desktop process and home-network http from the window', async () => {
  await initializeServer({ url: 'https://tools.example.com/mcp' }).catch(() => undefined);
  expect(viaDesktop).toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();

  viaDesktop.mockClear();
  await initializeServer({ url: 'http://192.168.1.20:3000/mcp' }).catch(() => undefined);
  expect(global.fetch).toHaveBeenCalled();
  expect(viaDesktop).not.toHaveBeenCalled();
});
