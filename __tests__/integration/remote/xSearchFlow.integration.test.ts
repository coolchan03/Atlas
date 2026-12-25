/**
 * End to end for X search: the saved key, the settings store and the tool runner work together with a mocked fetch.
 */
import * as Keychain from 'react-native-keychain';
import { runXSearchTool, useXSearchSettings, xSearch } from '../../../src/services/tools/xSearch';

const reply = {
  output_text: 'Posts say the update shipped today.',
  citations: [{ url: 'https://x.com/alice/status/12345', title: 'Alice' }],
};

const originalFetch = global.fetch;

describe('X search flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useXSearchSettings.setState({ apiKey: '', model: 'grok-4.5' });
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify(reply) })) as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('saves a key, loads it from the keychain, and runs a search with global fetch', async () => {
    useXSearchSettings.getState().setKey('xai-key');
    useXSearchSettings.setState({ apiKey: '' });
    (Keychain.getGenericPassword as jest.Mock).mockResolvedValueOnce({ password: 'xai-key' });
    await useXSearchSettings.getState().loadSecureKey();
    const out = await runXSearchTool({ query: 'update', from_date: '2026-12-01' });
    expect(out).toContain('Posts say the update shipped today.');
    expect(out).toContain('@alice (https://x.com/alice/status/12345)');
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.x.ai/v1/responses');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer xai-key');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('grok-4.5');
    expect(body.tools[0].from_date).toBe('2026-12-01');
  });

  it('stops with a clear message when no key is saved', async () => {
    (Keychain.getGenericPassword as jest.Mock).mockResolvedValueOnce(false);
    await expect(runXSearchTool({ query: 'update' })).rejects.toThrow('needs an xAI API key');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('passes filters through to xAI and returns the degraded note when nothing is cited', async () => {
    useXSearchSettings.setState({ apiKey: 'xai-key' });
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ output_text: 'Uncited answer' }) })) as unknown as typeof fetch;
    const result = await xSearch('update', { excludedHandles: ['spam'], toDate: '2026-12-20' });
    expect(result.degraded).toBe(true);
    const body = JSON.parse(String(((global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.tools[0].excluded_x_handles).toEqual(['spam']);
    expect(body.tools[0].to_date).toBe('2026-12-20');
  });

  it('rejects incompatible filters before any request is sent', async () => {
    useXSearchSettings.setState({ apiKey: 'xai-key' });
    await expect(runXSearchTool({ query: 'q', allowed_x_handles: 'a', excluded_x_handles: 'b' })).rejects.toThrow('not both');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
