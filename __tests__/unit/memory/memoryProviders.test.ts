import * as Keychain from 'react-native-keychain';
import {
  customProvider, errorText, externalMemoryPrompt, localMemoryProvider, mem0Provider, MEMORY_PROVIDERS, providerFor,
  recallExternal, rememberExternal, supermemoryProvider, useMemoryProviderSettings,
  type MemoryProviderConfig,
} from '../../../src/memory/memoryProviders';

const reply = (body: unknown, ok = true, status = 200): Response => ({ ok, status, json: async () => body }) as unknown as Response;
const mockFetch = (body: unknown, ok = true, status = 200): jest.Mock => jest.fn().mockResolvedValue(reply(body, ok, status));
const config = (over: Partial<MemoryProviderConfig> = {}): MemoryProviderConfig => ({
  provider: 'mem0', userId: 'u1', key: 'k1', customUrl: '', ...over,
});
const callOf = (mock: jest.Mock) => {
  const [url, init] = mock.mock.calls[0] as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
};

beforeEach(() => {
  useMemoryProviderSettings.setState({ provider: 'local', userId: 'atlas-user', customUrl: '', keys: {} });
  jest.clearAllMocks();
});

describe('provider list and errors', () => {
  it('offers the device memory, Mem0, Supermemory and a custom HTTP server', () => {
    expect(MEMORY_PROVIDERS.map((p) => p.id)).toEqual(['local', 'mem0', 'supermemory', 'custom']);
    expect(MEMORY_PROVIDERS.find((p) => p.id === 'mem0')?.needs).toBe('key');
    expect(errorText(new Error('  bad   news  '))).toBe('bad news');
    expect(errorText('plain')).toBe('plain');
    expect(errorText('')).toBe('unknown error');
  });
});

describe('Mem0 provider', () => {
  it('searches and adds memories with the person id filter and token header', async () => {
    const search = mockFetch({ results: [{ memory: 'Likes tea', score: 0.8 }, { text: 'No score field' }, { memory: '' }] });
    const provider = mem0Provider(config(), search);
    const hits = await provider.recall('tea', 2);
    expect(hits).toEqual([
      { text: 'Likes tea', source: 'Mem0', score: 0.8 },
      { text: 'No score field', source: 'Mem0' },
    ]);
    const sent = callOf(search);
    expect(sent.url).toBe('https://api.mem0.ai/v3/memories/search/');
    expect(sent.headers.Authorization).toBe('Token k1');
    expect(sent.body).toEqual({ query: 'tea', filters: { user_id: 'u1' }, limit: 2 });

    const add = mockFetch({ event_id: 'e1' });
    await mem0Provider(config(), add).remember('Likes tea');
    const added = callOf(add);
    expect(added.url).toBe('https://api.mem0.ai/v3/memories/add/');
    expect(added.body).toEqual({ messages: [{ role: 'user', content: 'Likes tea' }], user_id: 'u1', infer: false });
  });

  it('refuses a missing key and reports an HTTP failure', async () => {
    await expect(mem0Provider(config({ key: ' ' }), mockFetch({})).recall('x', 3)).rejects.toThrow(/No Mem0 API key/);
    await expect(mem0Provider(config(), mockFetch({}, false, 500)).recall('x', 3)).rejects.toThrow(/Mem0 returned HTTP 500/);
  });
});

describe('Supermemory provider', () => {
  it('uses one namespace per person for search and add', async () => {
    const search = mockFetch({ results: [{ content: 'Fact A', similarity: 0.7 }, { chunk: 'Fact B' }] });
    const provider = supermemoryProvider(config({ provider: 'supermemory', userId: 'team 1', key: 'sm_k' }), search);
    expect(await provider.recall('fact', 5)).toEqual([
      { text: 'Fact A', source: 'Supermemory', score: 0.7 },
      { text: 'Fact B', source: 'Supermemory' },
    ]);
    const sent = callOf(search);
    expect(sent.url).toBe('https://api.supermemory.ai/ns/team_1/search');
    expect(sent.headers.Authorization).toBe('Bearer sm_k');
    expect(sent.body).toEqual({ query: 'fact', searchMode: 'memories', limit: 5 });

    const add = mockFetch({ id: 'doc1' });
    await supermemoryProvider(config({ provider: 'supermemory', key: 'sm_k', userId: '' }), add).remember('Fact A');
    const added = callOf(add);
    expect(added.url).toBe('https://api.supermemory.ai/ns/atlas-user/document');
    expect(added.body).toMatchObject({ content: 'Fact A', metadata: { source: 'atlas' } });
    await expect(supermemoryProvider(config({ key: '' }), search).remember('x')).rejects.toThrow(/No Supermemory API key/);
  });
});

describe('custom HTTP memory provider', () => {
  it('sends search and add actions to the person server with an optional token', async () => {
    const search = mockFetch({ data: [{ text: 'Invoice due Friday', score: 1 }] });
    const provider = customProvider(config({ provider: 'custom', customUrl: 'https://mem.example.test/api/', key: 'tok' }), search);
    expect(await provider.recall('invoice', 3)).toEqual([{ text: 'Invoice due Friday', source: 'Custom HTTP memory', score: 1 }]);
    const sent = callOf(search);
    expect(sent.url).toBe('https://mem.example.test/api');
    expect(sent.headers.Authorization).toBe('Bearer tok');
    expect(sent.body).toEqual({ action: 'search', query: 'invoice', limit: 3, user_id: 'u1' });

    const add = mockFetch({});
    await customProvider(config({ provider: 'custom', customUrl: 'https://mem.example.test/api', key: '' }), add).remember('Fact');
    const added = callOf(add);
    expect(added.headers).not.toHaveProperty('Authorization');
    expect(added.body).toEqual({ action: 'add', fact: 'Fact', user_id: 'u1' });
  });

  it('refuses a missing or invalid URL', async () => {
    await expect(customProvider(config({ provider: 'custom', customUrl: '' }), mockFetch({})).recall('x', 3)).rejects.toThrow(/custom memory URL/);
    await expect(customProvider(config({ provider: 'custom', customUrl: 'ftp://x' }), mockFetch({})).remember('x')).rejects.toThrow(/http/);
  });
});

describe('on-device provider', () => {
  it('finds saved facts by shared words and returns the latest for an empty question', async () => {
    const facts = ['I like tea', 'My dog is Max', 'Tea in the morning'];
    const remember = jest.fn().mockResolvedValue('Remembered: New fact');
    const provider = localMemoryProvider({ memories: () => facts, remember });
    expect((await provider.recall('tea', 5)).map((h) => h.text)).toEqual(['Tea in the morning', 'I like tea']);
    expect((await provider.recall('', 2)).map((h) => h.text)).toEqual(['Tea in the morning', 'My dog is Max']);
    await expect(provider.remember('New fact')).resolves.toBe('Remembered: New fact');
    expect(remember).toHaveBeenCalledWith('New fact');
    expect(providerFor(config({ provider: 'bad' as MemoryProviderConfig['provider'] })).id).toBe('local');
  });
});

describe('recallExternal and rememberExternal', () => {
  it('never throw: failures come back as notes with no hits', async () => {
    const offline: jest.Mock = jest.fn().mockRejectedValue(new Error('network down'));
    const recalled = await recallExternal('tea', 3, { settings: config(), fetchImpl: offline });
    expect(recalled.hits).toEqual([]);
    expect(recalled.notes[0]).toContain('Mem0 memory recall failed: network down');

    const httpFail = await recallExternal('tea', 3, { settings: config(), fetchImpl: mockFetch({}, false, 500) });
    expect(httpFail.notes[0]).toContain('HTTP 500');

    const noKey = await recallExternal('tea', 3, { settings: config({ key: '' }), fetchImpl: mockFetch({}) });
    expect(noKey.notes[0]).toContain('No Mem0 API key');

    expect(await recallExternal('   ', 3, { settings: config() })).toEqual({ hits: [], notes: [], provider: 'Mem0' });
    expect(await rememberExternal('  ', { settings: config() })).toEqual({ ok: false, note: 'Nothing was saved: the fact is empty.' });

    const badSave = await rememberExternal('Fact', { settings: config(), fetchImpl: offline });
    expect(badSave).toEqual({ ok: false, note: 'Mem0 did not save the fact: network down' });
  });

  it('saves to the chosen service or the device and formats hits for the prompt', async () => {
    const saved = await rememberExternal('Fact', { settings: config(), fetchImpl: mockFetch({}) });
    expect(saved).toEqual({ ok: true, note: 'Saved to Mem0.' });

    const local = await rememberExternal('Dog is Max', {
      settings: config({ provider: 'local' }),
      local: { remember: async (fact) => `Remembered: ${fact}`, memories: () => ['Dog is Max'] },
    });
    expect(local).toEqual({ ok: true, note: 'Remembered: Dog is Max' });
    const plain = await rememberExternal('Dog is Max', { settings: config({ provider: 'local' }), local: { remember: async () => undefined } });
    expect(plain).toEqual({ ok: true, note: 'Remembered on this device: Dog is Max' });

    const prompt = await externalMemoryPrompt('tea', 2, { settings: config(), fetchImpl: mockFetch({ results: [{ memory: 'Likes tea' }] }) });
    expect(prompt).toBe('MEMORY FROM MEM0 (found for this message; use only when it fits):\n- Likes tea');
    const empty = await externalMemoryPrompt('tea', 2, { settings: config(), fetchImpl: mockFetch({ results: [] }) });
    expect(empty).toBe('');
  });
});

describe('memory provider settings', () => {
  it('keeps the provider, person id and URL in plain storage and the key in the keychain', () => {
    const st = useMemoryProviderSettings.getState();
    st.setUserId('  bob  ');
    st.setCustomUrl(' https://mem.example.test/ ');
    // A hosted provider cannot become active before its API key is saved.
    st.setProvider('mem0');
    expect(useMemoryProviderSettings.getState().provider).toBe('local');
    expect(useMemoryProviderSettings.getState()).toMatchObject({ userId: 'bob', customUrl: 'https://mem.example.test' });

    st.setKey('mem0', ' secret ');
    st.setProvider('mem0');
    expect(useMemoryProviderSettings.getState().provider).toBe('mem0');
    expect(useMemoryProviderSettings.getState().keys.mem0).toBe('secret');
    st.setProvider('not-real' as MemoryProviderConfig['provider']);
    expect(useMemoryProviderSettings.getState().provider).toBe('local');
    st.setUserId('   ');
    expect(useMemoryProviderSettings.getState().userId).toBe('atlas-user');
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith('mem0', 'secret', {
      service: 'ai.offgridmobile.memory.mem0', accessible: 'WhenUnlocked',
    });
    st.setKey('mem0', '');
    expect(Keychain.resetGenericPassword).toHaveBeenCalledWith({ service: 'ai.offgridmobile.memory.mem0' });
  });
});
