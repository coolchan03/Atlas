import {
  importOpenApi, API_TEMPLATES, connectorFromTemplate, fillPath, previewApiAction,
  schemaDriftWarnings, LOCAL_API_CAPABILITIES, localApiAllowed, type ApiConnector,
} from '../../../src/integrations/apiConnectors';

const spec = JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'Harbor API', version: '1.2.0' },
  servers: [{ url: 'https://api.harbor.example/v1/' }],
  paths: {
    '/ledger/{owner}': {
      parameters: [{ name: 'owner', in: 'path' }],
      get: { summary: 'Read ledger', parameters: [{ name: 'month', in: 'query' }], responses: { '200': { description: 'ok' } } },
    },
    '/entries': {
      post: {
        summary: 'Add entry', requestBody: { content: { 'application/json': { schema: { properties: { amount: { type: 'number' }, note: { type: 'string' } } } } } },
        responses: { '201': { description: 'made' } },
      },
      delete: { responses: { '204': { description: 'gone' }, '400': { description: 'bad' } } },
    },
    '/ledger/{owner}/close': { patch: { summary: 'Close ledger' } },
  },
});

describe('API connector imports and previews', () => {
  it('imports OpenAPI actions disabled, with fields, expected replies and a clean base URL', () => {
    const result = importOpenApi(spec, { connectorId: 'harbor' });
    expect(result.title).toBe('Harbor API');
    expect(result.version).toBe('3.0.3');
    expect(result.baseUrl).toBe('https://api.harbor.example/v1');
    expect(result.actions.length).toBe(4);
    expect(result.actions.every((a) => a.enabled === false)).toBe(true);
    expect(result.actions.find((a) => a.method === 'GET')).toMatchObject({ name: 'Read ledger', path: '/ledger/{owner}', fields: ['owner', 'month'], expectedResponse: 'Response 200' });
    expect(result.actions.find((a) => a.method === 'POST')?.fields).toEqual(['amount', 'note']);
    expect(result.actions.find((a) => a.method === 'DELETE')?.expectedResponse).toBe('Response 204');
    expect(result.warnings).toEqual([]);
    expect(() => importOpenApi('{bad json')).toThrow(/not valid JSON/);
    expect(() => importOpenApi('{"openapi":"2.0"}')).toThrow(/OpenAPI 3 or Swagger 2/);
    expect(() => importOpenApi(JSON.stringify({ openapi: '3.0.0', info: { title: 'x' }, servers: [{ url: 'ftp://bad' }], paths: {} }))).toThrow(/https/);
    const empty = importOpenApi(JSON.stringify({ swagger: '2.0', host: 'https://api.example.com', paths: {} }));
    expect(empty.actions).toEqual([]);
    expect(empty.warnings[0]).toMatch(/No actions/);
    expect(() => importOpenApi(JSON.stringify({ openapi: '3.0.0', info: { title: 'x' }, servers: [{ url: 'https://x.test' }], paths: { '/a': { get: {} } } }))).not.toThrow();
  });

  it('does not invent duplicate action ids when two methods normalize to the same name', () => {
    const text = JSON.stringify({
      openapi: '3.0.0', info: { title: 'Dup' }, servers: [{ url: 'https://x.test' }],
      paths: { '/a-b': { get: {} }, '/a_b': { get: {} } },
    });
    const result = importOpenApi(text);
    expect(result.actions.map((a) => a.id)).toEqual(['get-a-b', 'get-a-b-2']);
  });

  it('turns provider templates into connectors with disabled actions and secret references, never values', () => {
    for (const template of API_TEMPLATES) {
      const connector = connectorFromTemplate(template.id, { accountId: 'acct-1', projectId: 'proj-1' });
      expect(connector.kind).toBe('template');
      expect(connector.actions.every((a) => a.enabled === false)).toBe(true);
      expect(connector.actions).toEqual(template.actions);
      expect(connector.projectId).toBe('proj-1');
      expect(connector.accountId).toBe('acct-1');
      if (template.auth === 'none') expect(connector.secretRef).toBeUndefined();
      else expect(connector.secretRef?.ref).toBe(template.secretName);
      expect(JSON.stringify(connector)).not.toMatch(/ghp_|secret_[a-z0-9]{10}/i);
    }
    expect(() => connectorFromTemplate('no-such-template')).toThrow(/not found/);
  });

  it('previews REST and GraphQL actions with redacted secret headers, query/body fields and missing-field warnings', () => {
    const rest: ApiConnector = {
      id: 'harbor', name: 'Harbor', baseUrl: 'https://api.harbor.example/v1', kind: 'rest', auth: 'bearer',
      secretRef: { ref: 'harbor-token', location: 'header', name: 'Authorization' }, actions: [
        { id: 'read', name: 'Read', method: 'GET', path: '/ledger/{owner}', fields: ['owner', 'month'], enabled: true },
        { id: 'add', name: 'Add', method: 'POST', path: '/entries', fields: ['amount', 'note'], enabled: false },
      ], timeoutMs: 20000, rateLimitPerMinute: 30,
    };
    const read = previewApiAction(rest, 'read', { owner: 'Mara Rao', month: 'May', token: 'do-not-show' });
    expect(read.method).toBe('GET');
    expect(read.destination).toBe('https://api.harbor.example/v1/ledger/Mara%20Rao?month=May');
    expect(read.headers.authorization).toBe('Bearer [secure secret]');
    expect(JSON.stringify(read)).not.toContain('do-not-show');
    expect(read.headers.authorization).not.toContain('harbor-token');
    expect(read.warnings).toEqual([]);
    const add = previewApiAction(rest, 'add', { amount: 12, note: 'salt' });
    expect(add.method).toBe('POST');
    expect(JSON.parse(add.body!)).toEqual({ amount: 12, note: 'salt' });
    expect(add.warnings).toContain('This action is off until you enable it.');
    const missing = previewApiAction(rest, 'read', { month: 'May' });
    expect(missing.destination).toBe('https://api.harbor.example/v1/ledger/{owner}');
    expect(missing.warnings[0]).toMatch(/owner is required/);
    expect(() => previewApiAction(rest, 'missing')).toThrow(/not part of this connector/);
    expect(fillPath('/ledger/{owner}', { owner: 'a/b' })).toBe('/ledger/a%2Fb');
    const graphql: ApiConnector = { ...rest, kind: 'graphql', auth: 'bearer', actions: [{ id: 'gql', name: 'Query', method: 'POST', path: 'query Ledger { total }', fields: ['id'], enabled: false }] };
    const gql = previewApiAction(graphql, 'gql', { id: '7' });
    expect(gql.method).toBe('POST');
    expect(gql.destination).toBe(rest.baseUrl);
    expect(gql.headers.authorization).toBe('Bearer [secure secret]');
    expect(JSON.parse(gql.body!)).toEqual({ query: 'query Ledger { total }', variables: { id: '7' } });
    expect(gql.warnings).toContain('This action is off until you enable it.');
  });

  it('warns about schema drift for removed, changed and new actions', () => {
    const previous = importOpenApi(spec).actions;
    const nextText = JSON.parse(spec);
    delete nextText.paths['/ledger/{owner}/close'];
    nextText.paths['/entries'].post.requestBody.content['application/json'].schema.properties = { amount: { type: 'number' } };
    nextText.paths['/entries'].put = { summary: 'Replace entry' };
    const next = importOpenApi(JSON.stringify(nextText)).actions;
    const warnings = schemaDriftWarnings(previous, next);
    expect(warnings.some((w) => /patch-ledger-owner-close is no longer/.test(w))).toBe(true);
    expect(warnings.some((w) => /post-entries no longer takes: note/.test(w))).toBe(true);
    expect(warnings.some((w) => /New action put-entries is off/.test(w))).toBe(true);
    expect(schemaDriftWarnings(previous, previous)).toEqual([]);
  });

  it('allows the local API only in the Windows app after explicit opt-in', () => {
    expect(localApiAllowed({ platform: 'windows', optIn: true })).toBe(true);
    expect(localApiAllowed({ platform: 'windows', optIn: false })).toBe(false);
    expect(localApiAllowed({ platform: 'android', optIn: true })).toBe(false);
    expect(localApiAllowed({ platform: 'web', optIn: true })).toBe(false);
    expect(LOCAL_API_CAPABILITIES.map((c) => c.kind)).toEqual(['task-status', 'approved-job-submit', 'cancel', 'artifact-get']);
    expect(LOCAL_API_CAPABILITIES.every((c) => c.windowsOnly && c.requiresOptIn)).toBe(true);
  });
});
