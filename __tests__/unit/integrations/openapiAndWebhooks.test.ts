import { importOpenApiJson } from '../../../src/integrations/hub/openapi';
import {
  deliverOutboundWebhook, hmacSha256Hex, verifyInboundWebhook,
} from '../../../src/integrations/hub/webhooks';

const spec = {
  openapi: '3.0.3',
  info: { title: 'Notes API', version: '1.2.0' },
  servers: [{ url: 'https://api.example.test/' }],
  components: {
    parameters: { Limit: { name: 'limit', in: 'query', schema: { type: 'integer' }, description: 'Page size' } },
    requestBodies: { Note: { content: { 'application/json': { schema: { type: 'object', properties: { title: { type: 'string' }, body: { type: 'string' } } } } } } },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/notes/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: { summary: 'Get note', parameters: [{ $ref: '#/components/parameters/Limit' }], responses: { '200': { description: 'ok' } } },
      put: { operationId: 'updateNote', description: 'Update one note', parameters: [{ $ref: '#/components/parameters/Limit' }], requestBody: { $ref: '#/components/requestBodies/Note' }, security: [{ oauth: ['notes:write'] }], responses: { '200': { description: 'ok' } } },
    },
    '/public': { post: { summary: 'Public action', security: [], responses: {} } },
  },
};

describe('OpenAPI import', () => {
  it('extracts methods, paths, parameters, request fields and security requirements', () => {
    const result = importOpenApiJson(JSON.stringify(spec));
    expect(result).toMatchObject({ title: 'Notes API', version: '3.0.3', baseUrl: 'https://api.example.test' });
    expect(result.actions.map((a) => `${a.method} ${a.path}`)).toEqual(['GET /notes/{id}', 'PUT /notes/{id}', 'POST /public']);
    const get = result.actions[0];
    expect(get).toMatchObject({ id: 'get-notes-id', name: 'Get note', requiresAuth: true, enabled: false });
    expect(get.parameters).toEqual([
      { name: 'id', in: 'path', required: true, type: 'string' },
      { name: 'limit', in: 'query', required: false, type: 'integer', description: 'Page size' },
    ]);
    expect(get.security).toEqual([{ bearerAuth: [] }]);
    const put = result.actions[1];
    expect(put).toMatchObject({ id: 'put-notes-id', name: 'updateNote', summary: 'Update one note' });
    expect(put.requestBodyFields).toEqual(['id', 'limit', 'title', 'body']);
    expect(put.security).toEqual([{ oauth: ['notes:write'] }]);
    expect(result.actions[2]).toMatchObject({ id: 'post-public', requiresAuth: false, security: [], requestBodyFields: [] });
    expect(importOpenApiJson(spec, { baseUrl: 'https://override.example.test/' }).baseUrl).toBe('https://override.example.test');
  });

  it('supports Swagger 2 host/basePath, body parameters and local refs; deduplicates repeated ids', () => {
    const swagger = {
      swagger: '2.0',
      info: { title: 'Swagger API' },
      schemes: ['https'],
      host: 'swagger.example.test',
      basePath: '/v2',
      securityDefinitions: { key: { type: 'apiKey', name: 'X-Key', in: 'header' } },
      security: [{ key: [] }],
      paths: {
        '/items': {
          post: { summary: 'Create item', parameters: [{ in: 'body', name: 'body', schema: { type: 'object', properties: { name: { type: 'string' }, tags: { type: 'array' } } } }], responses: {} },
        },
        '/items//': { post: { summary: 'Same slug', responses: {} } },
      },
    };
    const result = importOpenApiJson(swagger);
    expect(result).toMatchObject({ title: 'Swagger API', version: '2.0', baseUrl: 'https://swagger.example.test/v2' });
    expect(result.actions[0].requestBodyFields).toEqual(['name', 'tags']);
    expect(result.actions[0].requiresAuth).toBe(true);
    expect(result.actions[1].id).toBe('post-items-2');
    const relative = importOpenApiJson({ ...swagger, schemes: undefined, host: 'plain.example.test', basePath: '/x' });
    expect(relative.baseUrl).toBe('https://plain.example.test/x');
  });

  it('lets operation parameters override path-level parameters with the same name and location', () => {
    const result = importOpenApiJson({
      openapi: '3.0.0', info: { title: 'Override' }, servers: [{ url: 'https://override.example.test' }],
      paths: { '/x/{id}': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'number' } }],
        get: { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] },
      } },
    });
    expect(result.actions[0].parameters).toEqual([{ name: 'id', in: 'path', required: true, type: 'string' }]);
  });

  it('warns on empty paths and rejects malformed or unsupported documents', () => {
    const empty = importOpenApiJson({ openapi: '3.1.0', info: { title: 'Empty' }, servers: [{ url: 'https://empty.example.test' }], paths: {} });
    expect(empty.actions).toEqual([]);
    expect(empty.warnings.join(' ')).toContain('No actions were found');
    expect(() => importOpenApiJson('{bad')).toThrow('not valid JSON');
    expect(() => importOpenApiJson('[]')).toThrow('JSON object');
    expect(() => importOpenApiJson({ openapi: '2.0' })).toThrow('not an OpenAPI 3 or Swagger 2');
    expect(() => importOpenApiJson({ openapi: '3.0.0', info: {}, paths: {} })).toThrow('no server URL');
    expect(() => importOpenApiJson({ openapi: '3.0.0', info: {}, servers: [{ url: '/relative' }], paths: {} })).toThrow('relative');
    expect(() => importOpenApiJson({ openapi: '3.0.0', info: {}, servers: [{ url: 'https://x.test' }], paths: { '/x': { get: { parameters: [{ $ref: 'https://remote.test/param' }] } } } })).toThrow('Only local OpenAPI references');
    expect(() => importOpenApiJson({ openapi: '3.0.0', info: {}, servers: [{ url: 'https://x.test' }], paths: { '/x': { get: { parameters: [{ $ref: '#/components/parameters/Missing' }] } } } })).toThrow('reference not found');
    expect(() => importOpenApiJson({ openapi: '3.0.0', info: {}, servers: [{ url: 'https://x.test' }], paths: { '/x': { get: { parameters: [{ name: 'x', in: 'weird' }] }, post: { responses: {} } } } })).not.toThrow();
  });
});

describe('webhook inbound verification', () => {
  const secret = 'webhook-test-secret';
  const body = '{"event":"note.created"}';
  const now = 1_800_000_000_000;

  function signed(timestamp: number, payload = body, key = secret) {
    const rawTimestamp = String(timestamp);
    const signedText = `${rawTimestamp}.${payload}`;
    const signature = hmacSha256Hex(key, signedText);
    return {
      headers: { 'X-Atlas-Signature': `sha256=${signature}`, 'X-Atlas-Timestamp': rawTimestamp },
      body: payload, secret, now,
    };
  }

  it('accepts valid millisecond and second timestamps with case-insensitive headers', () => {
    expect(verifyInboundWebhook(signed(now))).toMatchObject({ ok: true, timestamp: now });
    expect(verifyInboundWebhook(signed(Math.floor(now / 1000)))).toMatchObject({ ok: true });
    const plainHex = signed(now);
    const hexOnly = { ...plainHex, headers: { ...plainHex.headers, 'x-atlas-signature': plainHex.headers['X-Atlas-Signature'].slice(7).toUpperCase() } };
    expect(verifyInboundWebhook(hexOnly).ok).toBe(true);
    const custom = { ...signed(now), headers: { 'x-custom-sig': signed(now).headers['X-Atlas-Signature'], 'x-custom-ts': String(now) } };
    expect(verifyInboundWebhook({ ...custom, signatureHeader: 'x-custom-sig', timestampHeader: 'x-custom-ts' }).ok).toBe(true);
  });

  it('fails closed for bad signatures, stale timestamps and missing inputs', () => {
    expect(verifyInboundWebhook({ ...signed(now), body: '{"event":"changed"}' })).toMatchObject({ ok: false, reason: 'The webhook signature is not valid.' });
    expect(verifyInboundWebhook(signed(now - 600_000)).reason).toContain('outside the allowed time window');
    expect(verifyInboundWebhook(signed(now + 600_000)).reason).toContain('outside');
    expect(verifyInboundWebhook({ ...signed(now), headers: {} }).reason).toContain('signature header is missing');
    expect(verifyInboundWebhook({ ...signed(now), headers: { 'x-atlas-signature': 'sha256=abc' } }).reason).toContain('timestamp header is missing');
    expect(verifyInboundWebhook({ ...signed(now), headers: { ...signed(now).headers, 'X-Atlas-Timestamp': 'not-a-number' } }).reason).toContain('timestamp is invalid');
    expect(verifyInboundWebhook({ ...signed(now), secret: '' }).reason).toContain('secret and body are required');
    expect(verifyInboundWebhook({ ...signed(now), toleranceMs: 0 }).reason).toContain('time window is invalid');
    expect(verifyInboundWebhook({ ...signed(now), headers: { ...signed(now).headers, 'X-Atlas-Signature': 'sha256=' } }).reason).toContain('signature header is missing');
    expect(hmacSha256Hex('key', 'message')).toBe('6e9ef29b75fffc5b7abae527d58fdadb2fe42e7219011976917343065f58ed4a');
  });
});

describe('webhook outbound delivery', () => {
  it('signs requests, includes event metadata and succeeds on the first attempt', async () => {
    const fetcher = jest.fn(async (_url: string, _init: { method: string; headers: Record<string, string>; body: string }) => ({ ok: true, status: 202 }));
    const wait = jest.fn(async () => undefined);
    const at = 1_800_000_000_000;
    const result = await deliverOutboundWebhook({ url: 'https://hooks.example.test/atlas', payload: { hello: 'world' }, secret: 's3cret', eventId: 'evt-1', now: at, fetcher, wait });
    expect(result).toEqual({ ok: true, attempts: 1, status: 202, eventId: 'evt-1' });
    expect(wait).not.toHaveBeenCalled();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://hooks.example.test/atlas');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'content-type': 'application/json', 'x-atlas-event-id': 'evt-1', 'x-atlas-timestamp': String(at) });
    expect(init.body).toBe('{"hello":"world"}');
    const expectedText = `${at}.{"hello":"world"}`;
    const expectedSignature = `sha256=${hmacSha256Hex('s3cret', expectedText)}`;
    expect(init.headers['x-atlas-signature']).toBe(expectedSignature);
    expect(verifyInboundWebhook({ headers: init.headers, body: init.body, secret: 's3cret', now: at }).ok).toBe(true);
  });

  it('retries 5xx/429/network errors with backoff, but not other 4xx responses', async () => {
    const responses = [
      { ok: false, status: 500 }, { ok: false, status: 429 }, { ok: true, status: 200 },
    ];
    const fetcher = jest.fn(async () => responses.shift() ?? { ok: false, status: 500 });
    const wait = jest.fn(async (_ms: number) => undefined);
    const result = await deliverOutboundWebhook({ url: 'https://hooks.example.test', payload: {}, fetcher, wait, maxAttempts: 5, retryBaseMs: 100 });
    expect(result).toMatchObject({ ok: true, attempts: 3, status: 200 });
    expect(wait.mock.calls.map((call) => call[0])).toEqual([100, 200]);

    const badRequest = jest.fn(async () => ({ ok: false, status: 400 }));
    const stopped = await deliverOutboundWebhook({ url: 'https://hooks.example.test', payload: {}, fetcher: badRequest, wait, maxAttempts: 4 });
    expect(stopped).toMatchObject({ ok: false, attempts: 1, status: 400 });
    expect(badRequest).toHaveBeenCalledTimes(1);

    let calls = 0;
    const flaky = jest.fn(async () => { calls += 1; if (calls === 1) throw new Error('offline'); return { ok: true, status: 204 }; });
    expect(await deliverOutboundWebhook({ url: 'https://hooks.example.test', payload: null, fetcher: flaky, wait, maxAttempts: 2 })).toMatchObject({ ok: true, attempts: 2 });

    const alwaysFail = jest.fn(async () => { throw new Error('offline'); });
    const failed = await deliverOutboundWebhook({ url: 'https://hooks.example.test', payload: {}, fetcher: alwaysFail, wait, maxAttempts: 2, eventId: '' });
    expect(failed).toMatchObject({ ok: false, attempts: 2 });
    expect(failed.eventId).toMatch(/^evt_/);
    expect(failed.error).toContain('Could not reach the webhook receiver: offline');
  });

  it('rejects bad URLs, circular payloads, huge payloads and cancellation without sending', async () => {
    const fetcher = jest.fn(async () => ({ ok: true, status: 200 }));
    expect(await deliverOutboundWebhook({ url: 'ftp://bad', payload: {}, fetcher })).toMatchObject({ ok: false, attempts: 0, error: 'The webhook URL must start with https:// or http://.' });
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(await deliverOutboundWebhook({ url: 'https://x.test', payload: circular, fetcher })).toMatchObject({ ok: false, error: 'The webhook payload is not valid JSON.' });
    expect(await deliverOutboundWebhook({ url: 'https://x.test', payload: 'x'.repeat(600_000), fetcher })).toMatchObject({ ok: false, error: 'The webhook payload is too large.' });
    expect(fetcher).not.toHaveBeenCalled();

    const controller = new AbortController();
    controller.abort();
    expect(await deliverOutboundWebhook({ url: 'https://x.test', payload: {}, fetcher, signal: controller.signal })).toMatchObject({ ok: false, attempts: 0, error: 'The webhook delivery was stopped.' });
    expect(fetcher).not.toHaveBeenCalled();

    const abortDuring = new AbortController();
    const failing = jest.fn(async () => { abortDuring.abort(); throw new Error('aborted'); });
    const result = await deliverOutboundWebhook({ url: 'https://x.test', payload: {}, fetcher: failing, wait: async () => undefined, signal: abortDuring.signal, maxAttempts: 3 });
    expect(result).toMatchObject({ ok: false, attempts: 1, error: 'The webhook delivery was stopped.' });
  });
});
