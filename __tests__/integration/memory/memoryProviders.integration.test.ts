/**
 * Memory providers end to end: the real settings store and keychain pattern feed the real providers, with only the
 * network replaced. Checks that a key survives a reload from the keychain and that a failed service fails soft.
 */
import * as Keychain from 'react-native-keychain';
import {
  externalMemoryPrompt, recallExternal, rememberExternal, useMemoryProviderSettings,
} from '../../../src/memory/memoryProviders';

const reply = (body: unknown, ok = true, status = 200): Response => ({ ok, status, json: async () => body }) as unknown as Response;
const originalFetch = global.fetch;

const fetchMock = (body: unknown, ok = true, status = 200): jest.Mock => jest.fn().mockResolvedValue(reply(body, ok, status));
const setFetch = (mock: jest.Mock) => { global.fetch = mock as unknown as typeof fetch; };
const callOf = (mock: jest.Mock) => {
  const [url, init] = mock.mock.calls[0] as [string, RequestInit];
  return { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
};

beforeEach(() => {
  useMemoryProviderSettings.setState({ provider: 'local', userId: 'atlas-user', customUrl: '', keys: {} });
  (Keychain.getGenericPassword as jest.Mock).mockResolvedValue(false);
  (Keychain.setGenericPassword as jest.Mock).mockResolvedValue(true);
});

afterEach(() => { global.fetch = originalFetch; });

describe('memory providers with the real settings store', () => {
  it('saves a Mem0 key in the keychain, restores it, recalls and remembers through the real store', async () => {
    useMemoryProviderSettings.getState().setKey('mem0', 'live-key');
    useMemoryProviderSettings.getState().setProvider('mem0');
    expect(useMemoryProviderSettings.getState().provider).toBe('mem0');
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith('mem0', 'live-key', expect.objectContaining({ service: 'ai.offgridmobile.memory.mem0' }));

    // A fresh app start: plain state has no key, and the keychain gives it back.
    useMemoryProviderSettings.setState({ keys: {} });
    (Keychain.getGenericPassword as jest.Mock).mockResolvedValue({ username: 'mem0', password: 'live-key' });
    await useMemoryProviderSettings.getState().loadSecureKeys();
    expect(useMemoryProviderSettings.getState().keys.mem0).toBe('live-key');

    const search = fetchMock({ results: [{ memory: 'Invoice from Acme is due Friday', score: 0.9 }] });
    setFetch(search);
    const found = await recallExternal('when is the invoice due', 3);
    expect(found.hits).toEqual([{ text: 'Invoice from Acme is due Friday', source: 'Mem0', score: 0.9 }]);
    expect(callOf(search).headers.Authorization).toBe('Token live-key');
    expect(callOf(search).body.filters).toEqual({ user_id: 'atlas-user' });

    const add = fetchMock({ event_id: 'e1' });
    setFetch(add);
    expect(await rememberExternal('Acme invoice is due Friday')).toEqual({ ok: true, note: 'Saved to Mem0.' });
    expect(callOf(add).url).toBe('https://api.mem0.ai/v3/memories/add/');
    expect(callOf(add).body.messages[0].content).toBe('Acme invoice is due Friday');

    setFetch(fetchMock({}, false, 503));
    expect(await rememberExternal('Will not save')).toEqual({ ok: false, note: 'Mem0 did not save the fact: Mem0 returned HTTP 503.' });
  });

  it('sends to a custom server and falls back to device memory without errors', async () => {
    const st = useMemoryProviderSettings.getState();
    st.setUserId('biz');
    st.setCustomUrl('https://memory.example.test/remember');
    st.setKey('custom', 'custom-token');
    st.setProvider('custom');
    const mock = fetchMock({ results: [{ text: 'VAT number is GB123' }] });
    setFetch(mock);
    const found = await recallExternal('VAT', 2);
    expect(found.hits).toEqual([{ text: 'VAT number is GB123', source: 'Custom HTTP memory' }]);
    expect(callOf(mock).url).toBe('https://memory.example.test/remember');
    expect(callOf(mock).headers.Authorization).toBe('Bearer custom-token');
    expect(callOf(mock).body).toEqual({ action: 'search', query: 'VAT', limit: 2, user_id: 'biz' });

    useMemoryProviderSettings.getState().setProvider('local');
    const local = { memories: () => ['VAT number is GB123', 'Dog is Max'], remember: async (fact: string) => `Remembered: ${fact}` };
    expect(await rememberExternal('New fact', { local })).toEqual({ ok: true, note: 'Remembered: New fact' });
    const localRecall = await recallExternal('VAT', 2, { local });
    expect(localRecall.hits.map((hit) => hit.text)).toEqual(['VAT number is GB123']);
    // Local memory is already added to the prompt by agentPrompt.ts, so the external helper adds nothing for it.
    expect(await externalMemoryPrompt('VAT', 2, { local })).toBe('');
  });
});
