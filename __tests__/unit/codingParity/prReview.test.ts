/** PR/MR review: link parsing, GitHub/GitLab fetch, secret redaction, bounded summaries and approval-gated posting. */
import { buildReviewSummary, createFetchHttpClient, fetchReview, parseReviewTarget, submitReview, type ReviewBundle } from '../../../src/coding/parity/prReview';
import type { HttpClient, HttpResult } from '../../../src/coding/parity/types';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';

function json(status: number, body: unknown): HttpResult {
  return { ok: status >= 200 && status < 300, status, text: typeof body === 'string' ? body : JSON.stringify(body) };
}
function mockHttp(handler: (method: string, url: string, options?: { headers?: Record<string, string>; body?: string }) => HttpResult | Promise<HttpResult>) {
  const request = jest.fn(handler);
  return { client: { request } as unknown as HttpClient, request: request as jest.Mock };
}

const SECRET = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
const AWK = 'AKIAIOSFODNN7EXAMPLE';

it('parses GitHub and GitLab review links and rejects unsafe links', () => {
  expect(parseReviewTarget('https://github.com/acme/app/pull/42/files')).toMatchObject({ provider: 'github', host: 'github.com', projectPath: 'acme/app', number: 42 });
  expect(parseReviewTarget('https://gitlab.com/group/sub/app/-/merge_requests/7')).toMatchObject({ provider: 'gitlab', host: 'gitlab.com', projectPath: 'group/sub/app', number: 7 });
  expect(parseReviewTarget('https://user:pass@github.com/acme/app/pull/1')).toBeNull();
  expect(parseReviewTarget('ftp://github.com/acme/app/pull/1')).toBeNull();
  expect(parseReviewTarget('https://github.com/acme/app/issues/1')).toBeNull();
  expect(parseReviewTarget('not a url')).toBeNull();
});

it('builds a bounded, secret-redacted summary with review checklist and risk', () => {
  const dirty = buildReviewSummary({
    title: 'Add login',
    body: 'Contact sam@example.com',
    files: [{ filename: 'src/auth.ts', additions: 12, deletions: 3, patch: `const key = "${AWK}";\neval(input);` }],
  });
  expect(dirty.risk).toBe('high');
  expect(dirty.checklist.join(' ')).toContain('No test file changed');
  expect(dirty.checklist.join(' ')).toMatch(/secret or dangerous/);
  expect(dirty.summary).not.toContain(AWK);
  expect(dirty.summary).not.toContain('sam@example.com');
  expect(dirty.summary).toContain('[redacted]');
  expect(dirty.summary).toContain('Review: Add login');

  const clean = buildReviewSummary({
    files: [
      { filename: 'src/a.ts', additions: 5, deletions: 1, patch: '-a\n+b' },
      { filename: 'tests/a.test.ts', additions: 10, deletions: 0, patch: '+test' },
      { filename: 'migrations/001.sql', additions: 2, deletions: 0 },
      { filename: 'package.json', additions: 1, deletions: 1 },
      { filename: '.github/workflows/ci.yml', additions: 2, deletions: 0 },
    ],
  });
  expect(clean.risk).toBe('low');
  expect(clean.checklist.join(' ')).toContain('Tests changed');
  expect(clean.checklist.join(' ')).toContain('Database or migration files');
  expect(clean.checklist.join(' ')).toContain('Dependency files changed');
  expect(clean.checklist.join(' ')).toContain('Build or CI files changed');

  const many = Array.from({ length: 130 }, (_, i) => ({ filename: `src/f${i}.ts`, additions: 20 }));
  const huge = buildReviewSummary({ files: many, maxChars: 1_500 });
  expect(huge.truncated).toBe(true);
  expect(huge.risk).toBe('high');
  expect(huge.summary.length).toBeLessThanOrEqual(1_560);
});

it('fetches GitHub pull requests with headers, files and redaction', async () => {
  const http = mockHttp((method, url) => {
    if (url.endsWith('/pulls/42')) return json(200, { title: 'Fix auth', body: 'Body', user: { login: 'sam' }, head: { ref: 'feat/login' }, base: { ref: 'main' } });
    if (url.includes('/pulls/42/files')) return json(200, [{ filename: 'src/a.ts', status: 'modified', additions: 2, deletions: 1, patch: `+const k = "${AWK}";` }]);
    return json(404, {});
  });
  const bundle = await fetchReview({ url: 'https://github.com/acme/app/pull/42', token: 'ghp_token', http: http.client });
  expect(bundle.title).toBe('Fix auth');
  expect(bundle.author).toBe('sam');
  expect(bundle.sourceBranch).toBe('feat/login');
  expect(bundle.files).toHaveLength(1);
  expect(bundle.risk).toBe('high');
  expect(bundle.summary).not.toContain(AWK);
  expect(http.request).toHaveBeenNthCalledWith(1, 'GET', 'https://api.github.com/repos/acme/app/pulls/42', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_token' }) }));
  expect(http.request).toHaveBeenNthCalledWith(2, 'GET', 'https://api.github.com/repos/acme/app/pulls/42/files?per_page=100&page=1', expect.anything());
});

it('paginates GitHub files and marks truncated reviews when more files exist', async () => {
  const pageOne = Array.from({ length: 100 }, (_, index) => ({ filename: `src/f${index}.ts`, status: 'modified', additions: 1, deletions: 0, patch: '+x' }));
  const http = mockHttp((_method, url) => {
    if (url.endsWith('/pulls/42')) return json(200, { title: 'Many files', changed_files: 105 });
    if (/[?&]page=1(?:&|$)/.test(url)) return json(200, pageOne);
    if (/[?&]page=2(?:&|$)/.test(url)) return json(200, [{ filename: 'src/f100.ts', additions: 1, patch: '+x' }]);
    return json(200, []);
  });
  const bundle = await fetchReview({ url: 'https://github.com/acme/app/pull/42', http: http.client });
  expect(bundle.files).toHaveLength(101);
  expect(bundle.truncated).toBe(true);
  expect(bundle.risk).toBe('high');
  expect(http.request.mock.calls.some((call) => String(call[1]).includes('page=2'))).toBe(true);

  const capped = mockHttp((_method, url) => {
    if (url.endsWith('/pulls/42')) return json(200, { title: 'More files', changed_files: 900 });
    if (url.includes('/files')) return json(200, Array.from({ length: 100 }, (_, index) => ({ filename: `src/g${index}.ts` })));
    return json(200, {});
  });
  const bounded = await fetchReview({ url: 'https://github.com/acme/app/pull/42', http: capped.client });
  expect(bounded.files).toHaveLength(300);
  expect(bounded.truncated).toBe(true);
  expect(capped.request.mock.calls.filter((call) => String(call[1]).includes('/files'))).toHaveLength(3);
});

it('marks GitLab reviews truncated when changes exceed the shown limit', async () => {
  const changes = Array.from({ length: 130 }, (_, index) => ({ new_path: `src/f${index}.ts`, diff: '+x' }));
  const http = mockHttp((_method, url) => {
    if (url.endsWith('/merge_requests/7')) return json(200, { title: 'Large MR' });
    if (url.endsWith('/merge_requests/7/changes')) return json(200, { changes });
    return json(200, {});
  });
  const bundle = await fetchReview({ url: 'https://gitlab.com/group/app/-/merge_requests/7', http: http.client });
  expect(bundle.files).toHaveLength(130);
  expect(bundle.truncated).toBe(true);
  expect(bundle.risk).toBe('high');
});

it('fetches GitLab merge requests and maps changes', async () => {
  const http = mockHttp((method, url) => {
    if (url.endsWith('/merge_requests/7')) return json(200, { title: 'MR title', description: 'Desc', author: { name: 'Sam' }, source_branch: 'feat', target_branch: 'main' });
    if (url.endsWith('/merge_requests/7/changes')) return json(200, { changes: [
      { old_path: 'a.ts', new_path: 'a.ts', diff: '-old\n+new' },
      { old_path: 'b.ts', new_path: 'b.ts', new_file: true, diff: '+newfile' },
      { old_path: 'c.ts', new_path: 'd.ts', renamed_file: true, diff: '' },
    ] });
    return json(404, {});
  });
  const bundle = await fetchReview({ url: 'https://gitlab.com/group/sub/app/-/merge_requests/7', token: 'glpat-token', http: http.client });
  expect(bundle.title).toBe('MR title');
  expect(bundle.author).toBe('Sam');
  expect(bundle.files.map((file) => [file.filename, file.status])).toEqual([['a.ts', 'modified'], ['b.ts', 'added'], ['d.ts', 'renamed']]);
  expect(http.request.mock.calls[0]![1]).toBe('https://gitlab.com/api/v4/projects/group%2Fsub%2Fapp/merge_requests/7');
  expect(http.request.mock.calls[0]![2].headers['PRIVATE-TOKEN']).toBe('glpat-token');
});

it('rejects bad links and turns HTTP and network failures into bounded redacted errors', async () => {
  const http = mockHttp(() => json(401, { message: `bad token ${SECRET}` }));
  await expect(fetchReview({ url: 'ftp://example.com', http: http.client })).rejects.toThrow(/Paste a GitHub/);
  let error = '';
  try { await fetchReview({ url: 'https://github.com/acme/app/pull/1', token: 'ghp_token', http: http.client }); } catch (caught) { error = (caught as Error).message; }
  expect(error).toContain('HTTP 401');
  expect(error).not.toContain(SECRET);
  expect(error.length).toBeLessThan(500);
  const network = mockHttp(() => { throw new Error(`network failed token ${SECRET}`); });
  await expect(fetchReview({ url: 'https://github.com/acme/app/pull/1', token: 'ghp_token', http: network.client })).rejects.toThrow(/could not reach the server/);
  const invalid = mockHttp(() => ({ ok: true, status: 200, text: 'not json' }));
  await expect(fetchReview({ url: 'https://github.com/acme/app/pull/1', token: 'ghp_token', http: invalid.client })).rejects.toThrow(/not valid JSON/);
});

it('keeps posting behind explicit approval and redacts review payloads', async () => {
  const target = parseReviewTarget('https://github.com/acme/app/pull/42')!;
  const bundle: ReviewBundle = { target, title: 'T', files: [], summary: 'Summary', checklist: [], risk: 'low', truncated: false };
  const http = mockHttp(() => json(201, { html_url: 'https://github.com/acme/app/pull/42#review-1' }));
  const waiting = await submitReview({ bundle, token: 'ghp_token', http: http.client, comments: [{ path: 'src/a.ts', line: 3, body: `see ${SECRET}` }] });
  expect(waiting).toMatchObject({ posted: false, requiresApproval: true });
  expect(http.request).not.toHaveBeenCalled();
  expect(waiting.payloadPreview?.bodyPreview).not.toContain(SECRET);

  const posted = await submitReview({ bundle, token: 'ghp_token', http: http.client, approved: true, event: 'REQUEST_CHANGES', comments: [{ path: 'src/a.ts', line: 3, body: `see ${SECRET}` }] });
  expect(posted).toMatchObject({ posted: true, url: 'https://github.com/acme/app/pull/42#review-1' });
  const body = JSON.parse(http.request.mock.calls[0]![2].body as string);
  expect(body.event).toBe('REQUEST_CHANGES');
  expect(body.comments[0]).toEqual({ path: 'src/a.ts', line: 3, body: 'see [redacted]' });
  expect(http.request.mock.calls[0]![1]).toBe('https://api.github.com/repos/acme/app/pulls/42/reviews');
});

it('enforces admin policy for review fetches and posts', async () => {
  const http = mockHttp(() => json(200, { title: 'T' }));
  await expect(fetchReview({ url: 'https://github.com/acme/app/pull/1', http: http.client, policy: { ...EMPTY_ADMIN_POLICY, offlineOnly: true } })).rejects.toThrow(/Offline-only/);
  expect(http.request).not.toHaveBeenCalled();
  const target = parseReviewTarget('https://github.com/acme/app/pull/42')!;
  const bundle: ReviewBundle = { target, title: 'T', files: [], summary: 'Summary', checklist: [], risk: 'low', truncated: false };
  await expect(submitReview({ bundle, http: http.client, approved: true, policy: { ...EMPTY_ADMIN_POLICY, blockedTools: ['pr-review:github'] } })).rejects.toThrow(/blocked by policy/);
  expect(http.request).not.toHaveBeenCalled();
  const approvalPolicy = { ...EMPTY_ADMIN_POLICY, requireApprovalForExternalSend: true };
  const waiting = await submitReview({ bundle, http: http.client, policy: approvalPolicy });
  expect(waiting).toMatchObject({ posted: false, requiresApproval: true });
  expect(http.request).not.toHaveBeenCalled();
});

it('posts one GitLab note with inline notes and validates comments and tokens', async () => {
  const target = parseReviewTarget('https://gitlab.com/group/app/-/merge_requests/7')!;
  const bundle: ReviewBundle = { target, title: 'T', files: [], summary: 'Summary', checklist: [], risk: 'low', truncated: false };
  const http = mockHttp(() => json(201, { web_url: 'https://gitlab.com/group/app/-/merge_requests/7#note' }));
  const result = await submitReview({ bundle, token: 'glpat-token', http: http.client, approved: true, comments: [{ path: 'a.ts', line: 2, body: 'check this' }] });
  expect(result.posted).toBe(true);
  const body = JSON.parse(http.request.mock.calls[0]![2].body as string);
  expect(body.body).toContain('Inline notes:');
  expect(body.body).toContain('a.ts:2 check this');
  expect(http.request.mock.calls[0]![1]).toBe('https://gitlab.com/api/v4/projects/group%2Fapp/merge_requests/7/notes');
  await expect(submitReview({ bundle, token: 'glpat-token', http: http.client, approved: true, comments: [{ path: 'a.ts', line: 0, body: 'x' }] })).rejects.toThrow(/line number/);
  await expect(submitReview({ bundle, token: 'glpat-token\nx', http: http.client, approved: true })).rejects.toThrow(/invalid characters/);
});

it('adapts a fetch function to the HTTP boundary', async () => {
  const fetchMock = jest.fn(async () => ({ ok: true, status: 200, text: async () => '{"ok":true}' }));
  const client = createFetchHttpClient(fetchMock as any);
  await expect(client.request('POST', 'https://example.test', { headers: { A: '1' }, body: 'x' })).resolves.toEqual({ ok: true, status: 200, text: '{"ok":true}' });
  expect(fetchMock).toHaveBeenCalledWith('https://example.test', { method: 'POST', headers: { A: '1' }, body: 'x' });
});
