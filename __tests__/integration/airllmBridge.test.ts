/** AirLLM in the Windows app: when it is ready it is listed as a model server, when it stops the entry goes away. Only the Windows host is faked. */
import { installNativeBoundary } from '../harness/nativeBoundary';

afterEach(() => { delete (globalThis as any).atlasHost; });

function setup(status: { running: boolean; endpoint: string | null }) {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  let push: (s: any) => void = (_s: any) => undefined;
  (globalThis as any).atlasHost = { airllm: { status: async () => status, onState: (cb: (s: any) => void) => { push = cb; return () => undefined; } } };
  const manager = require('../../src/services/remoteServerManager').remoteServerManager;
  const watch = (): void => { require('../../web/src/airllmBridge').watchAirllm(); };
  return { manager, push: (s: any): void => { push(s); }, watch };
}
const flush = () => new Promise((r) => setTimeout(r, 30));

it('lists AirLLM as a server when it is ready and removes it when it stops', async () => {
  const { manager, push, watch } = setup({ running: false, endpoint: null });
  watch(); await flush();
  expect(manager.getServers()).toHaveLength(0);
  push({ phase: 'loading', detail: 'loading' }); await flush();
  expect(manager.getServers()).toHaveLength(0); // not yet: it can take a long while to load
  push({ phase: 'ready', endpoint: 'http://127.0.0.1:8765' }); await flush();
  expect(manager.getServers().map((s: any) => [s.name, s.endpoint, s.providerType])).toEqual([['AirLLM (big model, slow)', 'http://127.0.0.1:8765', 'openai-compatible']]);
  push({ phase: 'ready', endpoint: 'http://127.0.0.1:8765' }); await flush();
  expect(manager.getServers()).toHaveLength(1); // not listed twice
  push({ phase: 'stopped' }); await flush();
  expect(manager.getServers()).toHaveLength(0);
});

it('picks up AirLLM that was already running when the page loaded, and clears a stale entry when it is not', async () => {
  const running = setup({ running: true, endpoint: 'http://127.0.0.1:9000' });
  running.watch(); await flush();
  expect(running.manager.getServers().map((s: any) => s.endpoint)).toEqual(['http://127.0.0.1:9000']);
  const stale = setup({ running: false, endpoint: null });
  await stale.manager.addServer({ name: 'AirLLM (big model, slow)', endpoint: 'http://127.0.0.1:1111', providerType: 'openai-compatible' });
  stale.watch(); await flush();
  expect(stale.manager.getServers()).toHaveLength(0);
});

it('does nothing in the browser or on a phone', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  expect(() => require('../../web/src/airllmBridge').watchAirllm()).not.toThrow();
});
