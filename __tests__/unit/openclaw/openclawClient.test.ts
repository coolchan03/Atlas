import {
  askOpenClaw, chatBody, chatHeaders, chatUrl, explainStatus, readCompletion, OPENCLAW_DEFAULT_MODEL,
} from '../../../src/services/openclaw/openclawClient';

const connection = { baseUrl: 'http://192.168.1.20:18789/', token: 'tok-123' };
const reply = (status: number, body: string) => async () => ({ status, text: async () => body });
const okBody = JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Done.' } }] });

describe('openclaw url and request', () => {
  it('builds the chat URL from the address and drops a trailing slash', () => {
    expect(chatUrl(connection)).toBe('http://192.168.1.20:18789/v1/chat/completions');
  });

  it('refuses an address that is not plain http or https', () => {
    expect(chatUrl({ baseUrl: 'ftp://host', token: 'x' })).toBeNull();
    expect(chatUrl({ baseUrl: 'http://host/path', token: 'x' })).toBeNull();
  });

  it('sends the default model and turns streaming off', () => {
    const body = JSON.parse(chatBody([{ role: 'user', content: 'hi' }]));
    expect(body).toEqual({ model: OPENCLAW_DEFAULT_MODEL, messages: [{ role: 'user', content: 'hi' }], stream: false });
  });

  it('sends the token only as a bearer credential', () => {
    expect(chatHeaders(connection).Authorization).toBe('Bearer tok-123');
  });
});

describe('openclaw reply', () => {
  it('reads the answer text from a completion', () => {
    expect(readCompletion(okBody)).toBe('Done.');
  });

  it('returns null for a reply with no text', () => {
    expect(readCompletion('{"choices":[]}')).toBeNull();
    expect(readCompletion('not json')).toBeNull();
  });

  it('explains a refused token and a disabled endpoint', () => {
    expect(explainStatus(401).reason).toBe('unauthorized');
    expect(explainStatus(404).reason).toBe('not-enabled');
    expect(explainStatus(404).message).toContain('gateway.http.endpoints.chatCompletions.enabled');
  });
});

describe('askOpenClaw', () => {
  it('returns the answer on success', async () => {
    expect(await askOpenClaw(connection, [{ role: 'user', content: 'hi' }], reply(200, okBody))).toEqual({ ok: true, text: 'Done.' });
  });

  it('reports an unreachable gateway', async () => {
    const down = async () => { throw new Error('connection refused'); };
    const result = await askOpenClaw(connection, [], down);
    expect(result).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  it('reports a bad address without calling the transport', async () => {
    let called = false;
    const result = await askOpenClaw({ baseUrl: 'nope', token: 'x' }, [], async () => { called = true; return { status: 200, text: async () => '' }; });
    expect(result).toMatchObject({ ok: false, reason: 'bad-address' });
    expect(called).toBe(false);
  });

  it('passes a refused token back as a plain reason', async () => {
    expect(await askOpenClaw(connection, [], reply(403, ''))).toMatchObject({ ok: false, reason: 'unauthorized' });
  });
});
