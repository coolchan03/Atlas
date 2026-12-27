import * as Keychain from 'react-native-keychain';
import {
  buildXSearchRequest, cleanXSearchOptions, extractAnswerText, formatXSearchResult, parsePostUrl,
  parseXSearchResponse, runXSearchTool, useXSearchSettings, xSearch, X_SEARCH_TOOL_IDS, X_SEARCH_TOOL_SPECS,
} from '../../../../src/services/tools/xSearch';

const payload = {
  output_text: 'People on X are talking about the new release.',
  citations: [
    { url: 'https://x.com/alice/status/12345', title: 'Alice on the release' },
    'https://x.com/bob/status/99999',
    { url: 'https://x.com/alice/status/12345', title: 'repeat' },
    { url: 'https://example.com/blog', title: 'Blog' },
  ],
  output: [{
    type: 'message',
    content: [{
      type: 'output_text', text: 'People on X are talking about the new release.',
      annotations: [{ type: 'url_citation', url: 'https://twitter.com/carol/status/555', title: 'Carol' }],
    }],
  }],
};

function okFetch(body: unknown = payload): jest.Mock {
  return jest.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) }));
}

function statusFetch(status: number, body: string): jest.Mock {
  return jest.fn(async () => ({ ok: false, status, text: async () => body }));
}

describe('X search filter checks', () => {
  const now = new Date('2026-12-23T10:00:00Z');

  it('strips @ signs and accepts up to 10 handles', () => {
    const clean = cleanXSearchOptions({ allowedHandles: ['@alice', ' bob '] }, now);
    expect(clean.allowedHandles).toEqual(['alice', 'bob']);
  });

  it('refuses both include and exclude lists, bad handles and too many handles', () => {
    expect(() => cleanXSearchOptions({ allowedHandles: ['a'], excludedHandles: ['b'] }, now)).toThrow('not both');
    expect(() => cleanXSearchOptions({ allowedHandles: ['bad handle!'] }, now)).toThrow('not an X handle');
    expect(() => cleanXSearchOptions({ allowedHandles: Array.from({ length: 11 }, (_, i) => `u${i}`) }, now)).toThrow('at most 10');
  });

  it('checks dates: format, real day, order, and not in the future', () => {
    expect(cleanXSearchOptions({ fromDate: '2026-12-01', toDate: '2026-12-20' }, now).fromDate).toBe('2026-12-01');
    expect(() => cleanXSearchOptions({ fromDate: '12/01/2026' }, now)).toThrow('YYYY-MM-DD');
    expect(() => cleanXSearchOptions({ fromDate: '2026-02-31' }, now)).toThrow('not a real date');
    expect(() => cleanXSearchOptions({ fromDate: '2026-12-21', toDate: '2026-12-20' }, now)).toThrow('on or before');
    expect(() => cleanXSearchOptions({ fromDate: '2026-12-24' }, now)).toThrow('future');
  });

  it('builds the xAI Responses request with only the active filters', () => {
    const body = buildXSearchRequest('new release', { allowedHandles: ['alice'], fromDate: '2026-12-01', imageUnderstanding: true }, { model: 'grok-4.5', now });
    expect(body).toEqual({
      model: 'grok-4.5', input: [{ role: 'user', content: 'new release' }], store: false,
      tools: [{ type: 'x_search', allowed_x_handles: ['alice'], from_date: '2026-12-01', enable_image_understanding: true }],
    });
  });

  it('requires a query and caps its length', () => {
    expect(() => buildXSearchRequest('   ', {})).toThrow('Give a question');
    expect(() => buildXSearchRequest('q'.repeat(2001), {})).toThrow('too long');
  });
});

describe('X search response parsing', () => {
  it('reads the answer and citations from both channels without repeats', () => {
    const result = parseXSearchResponse(payload, ['allowed_x_handles']);
    expect(result.answer).toBe('People on X are talking about the new release.');
    expect(result.citations.map((c) => c.url)).toEqual([
      'https://x.com/alice/status/12345', 'https://x.com/bob/status/99999', 'https://example.com/blog', 'https://twitter.com/carol/status/555',
    ]);
    expect(result.citations[0]).toEqual({ url: 'https://x.com/alice/status/12345', title: 'Alice on the release', handle: 'alice', postId: '12345' });
    expect(result.degraded).toBe(false);
  });

  it('marks a filtered search with no citations as degraded', () => {
    const result = parseXSearchResponse({ output_text: 'An answer from memory' }, ['from_date']);
    expect(result.degraded).toBe(true);
    expect(result.citations).toEqual([]);
  });

  it('reads text parts when output_text is missing', () => {
    expect(extractAnswerText({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Part one' }, { type: 'text', text: 'Part two' }] }] })).toBe('Part one\n\nPart two');
  });

  it('parses X and Twitter post links', () => {
    expect(parsePostUrl('https://www.x.com/Alice_1/status/42?s=20')).toEqual({ handle: 'Alice_1', postId: '42' });
    expect(parsePostUrl('https://mobile.twitter.com/bob/status/7')).toEqual({ handle: 'bob', postId: '7' });
    expect(parsePostUrl('https://example.com/a/status/7')).toEqual({ handle: '', postId: '' });
  });

  it('formats the answer with its cited posts and a degraded note', () => {
    const text = formatXSearchResult(parseXSearchResponse(payload, []));
    expect(text).toContain('People on X are talking about the new release.');
    expect(text).toContain('1. @alice (https://x.com/alice/status/12345) — Alice on the release');
    expect(text).toContain('2. @bob (https://x.com/bob/status/99999)');
    expect(text).not.toContain('repeat');
    const degraded = formatXSearchResult(parseXSearchResponse({}, ['from_date']));
    expect(degraded).toContain('no answer and no cited posts');
    expect(degraded).toContain('unconfirmed');
  });
});

describe('xSearch network calls', () => {
  beforeEach(() => {
    useXSearchSettings.setState({ apiKey: 'test-key', model: 'grok-4.5' });
    jest.clearAllMocks();
  });

  it('posts to the xAI Responses API with the key and a model name', async () => {
    const fetchImpl = okFetch();
    const result = await xSearch('new release', { allowedHandles: ['alice'] }, { fetchImpl: fetchImpl as unknown as typeof fetch, model: 'grok-4.5' });
    expect(result.answer).toContain('new release');
    expect(result.query).toBe('new release');
    expect(result.model).toBe('grok-4.5');
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.x.ai/v1/responses');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect(JSON.parse(String(init.body)).tools[0].allowed_x_handles).toEqual(['alice']);
  });

  it('refuses to call without an API key', async () => {
    useXSearchSettings.setState({ apiKey: '' });
    const fetchImpl = okFetch();
    await expect(xSearch('hi', {}, { fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toThrow('needs an xAI API key');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('retries once on a server error, then succeeds', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => 'busy' })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(payload) });
    const result = await xSearch('q', {}, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.citations.length).toBeGreaterThan(0);
  });

  it('reports an HTTP error with the xAI message and does not retry a 4xx', async () => {
    const fetchImpl = statusFetch(401, JSON.stringify({ code: 'invalid_api_key', error: 'Incorrect API key' }));
    await expect(xSearch('q', {}, { fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toThrow('X search failed (HTTP 401): invalid_api_key: Incorrect API key');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports a non-JSON body and a connection failure', async () => {
    const notJson = jest.fn(async () => ({ ok: true, status: 200, text: async () => '<html>' }));
    await expect(xSearch('q', {}, { fetchImpl: notJson as unknown as typeof fetch })).rejects.toThrow('not JSON');
    const down = jest.fn(async () => { throw new Error('offline'); });
    await expect(xSearch('q', {}, { fetchImpl: down as unknown as typeof fetch })).rejects.toThrow('could not connect: offline');
  });
});

describe('X search settings and tool', () => {
  beforeEach(() => {
    useXSearchSettings.setState({ apiKey: 'test-key', model: 'grok-4.5' });
    jest.clearAllMocks();
  });

  it('stores the key in the OS keychain and loads it back', async () => {
    useXSearchSettings.getState().setKey(' secret ');
    expect(useXSearchSettings.getState().apiKey).toBe('secret');
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith('xai', 'secret', expect.objectContaining({ service: 'ai.offgridmobile.xai' }));
    (Keychain.getGenericPassword as jest.Mock).mockResolvedValueOnce({ password: 'from-keychain' });
    await useXSearchSettings.getState().loadSecureKey();
    expect(useXSearchSettings.getState().apiKey).toBe('from-keychain');
    useXSearchSettings.getState().setKey('');
    expect(Keychain.resetGenericPassword).toHaveBeenCalledWith({ service: 'ai.offgridmobile.xai' });
  });

  it('runs the tool from string arguments and lists handles and dates', async () => {
    const fetchImpl = okFetch();
    const out = await runXSearchTool({
      query: 'new release', allowed_x_handles: '@alice, bob', from_date: '2026-12-01', exclude_me: true,
      enable_image_understanding: 'true',
    }, { fetchImpl: fetchImpl as unknown as typeof fetch, now: () => new Date('2026-12-23T00:00:00Z') });
    expect(out).toContain('Cited posts:');
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.tools[0].allowed_x_handles).toEqual(['alice', 'bob']);
    expect(body.tools[0].from_date).toBe('2026-12-01');
    expect(body.tools[0].enable_image_understanding).toBe(true);
  });

  it('rejects a missing query', async () => {
    await expect(runXSearchTool({})).rejects.toThrow('Missing required parameter: query');
  });

  it('declares one tool with a matching id, read-only and network flagged', () => {
    expect(X_SEARCH_TOOL_SPECS).toHaveLength(1);
    expect(X_SEARCH_TOOL_IDS.has('x_search')).toBe(true);
    expect(X_SEARCH_TOOL_SPECS[0].requiresNetwork).toBe(true);
    expect(X_SEARCH_TOOL_SPECS[0].description).toContain('never posts');
  });
});
