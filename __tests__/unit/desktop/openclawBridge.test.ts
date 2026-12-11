import http from 'node:http';
import type { AddressInfo } from 'node:net';
// The Windows app's main-process request module is plain Node, so it is tested against a real local server.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { openclawChat } = require('../../../desktop/lib/openclaw.cjs') as { openclawChat: (r: { url: string; method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; body: string }> };

describe('desktop OpenClaw bridge', () => {
  let server: http.Server;
  let base = '';
  let seen: { auth?: string; body: string } = { body: '' };

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        seen = { auth: req.headers.authorization, body };
        res.writeHead(req.headers.authorization === 'Bearer good' ? 200 : 401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('sends the request with its headers and body, and returns the status and reply', async () => {
    const out = await openclawChat({ url: base + '/v1/chat/completions', headers: { Authorization: 'Bearer good' }, body: '{"model":"openclaw/main"}' });
    expect(out.status).toBe(200);
    expect(JSON.parse(out.body).choices[0].message.content).toBe('ok');
    expect(seen.auth).toBe('Bearer good');
    expect(seen.body).toBe('{"model":"openclaw/main"}');
  });

  it('returns the refusal status rather than throwing', async () => {
    const out = await openclawChat({ url: base + '/v1/chat/completions', headers: { Authorization: 'Bearer bad' }, body: '{}' });
    expect(out.status).toBe(401);
  });

  it('refuses addresses that are not http or https', async () => {
    await expect(openclawChat({ url: 'file:///etc/passwd' })).rejects.toThrow(/http:\/\/ or https:\/\//);
    await expect(openclawChat({ url: 'not a url' })).rejects.toThrow(/valid URL/);
  });
});
