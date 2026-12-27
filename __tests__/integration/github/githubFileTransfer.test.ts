/**
 * GitHub file transfers from the model's tools: download a repo file to the workspace, pull the latest copies,
 * upload a local file, and publish local files with a pull request in one approved step. Only GitHub's network
 * and the person's answer to the confirm dialog are faked.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

const REPO = '/repos/octo/hello';
const FILE_TEXT = 'hello from repo';

function b64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

function fakeGitHub() {
  const calls: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
  const fetchMock = jest.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    const path = url.replace('https://api.github.com', '').split('?')[0];
    calls.push({ method, path, body: init?.body ? JSON.parse(init.body) : undefined });
    let status = 200;
    let body: unknown = {};
    if (method === 'GET' && path === REPO) body = { full_name: 'octo/hello', default_branch: 'main', html_url: 'https://github.com/octo/hello' };
    else if (method === 'GET' && path === `${REPO}/contents/notes.md`) body = { type: 'file', content: b64(FILE_TEXT), sha: 'sha-notes', size: FILE_TEXT.length };
    else if (method === 'GET' && path === `${REPO}/git/ref/heads/main`) body = { object: { sha: 'base-sha' } };
    else if (method === 'POST' && path === `${REPO}/git/refs`) { status = 201; body = { ref: 'refs/heads/atlas/test' }; }
    else if (method === 'PUT' && path.startsWith(`${REPO}/contents/`)) body = { commit: { html_url: `https://github.com/octo/hello/commit/${String(path).split('/').pop()}` } };
    else if (method === 'POST' && path === `${REPO}/pulls`) body = { number: 9, title: 'Publish change', html_url: 'https://github.com/octo/hello/pull/9', state: 'open', head: { ref: 'atlas/publish' }, base: { ref: 'main' } };
    else { status = 404; body = { message: 'Not Found' }; }
    return { status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body) };
  });
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  return calls;
}

type AlertCall = [title: string, message: string, buttons: Array<{ text: string; onPress?: () => void }>];
const answer = (alert: { mock: { calls: unknown[][] } }, label: 'Deny' | 'Allow') => {
  const call = alert.mock.calls[alert.mock.calls.length - 1] as AlertCall;
  call[2].find((b) => b.text === label)?.onPress?.();
  return call;
};

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

async function setup() {
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  useGitHubRepos.getState().add('octo/hello');
  const { runGitHubTool } = require('../../../src/services/github/githubTools');
  const DT = require('../../../src/atlasTools/deviceTools');
  return { runGitHubTool, DT, alert, calls: fakeGitHub() };
}

it('downloads a repo file into the workspace only after a yes, and keeps it out on a no', async () => {
  const { runGitHubTool, DT, alert, calls } = await setup();

  const denied = runGitHubTool('github_download', { repo: 'octo/hello', path: 'notes.md' });
  await new Promise((r) => setTimeout(r, 10));
  const no = answer(alert, 'Deny');
  expect(no[0]).toBe('Download a file from GitHub?');
  expect(no[1]).toContain('GitHub/octo/hello/notes.md');
  expect(await denied).toContain('The person did not allow it');
  expect(await DT.readWholeText('GitHub/octo/hello/notes.md')).toBeNull();

  alert.mockClear();
  const allowed = runGitHubTool('github_download', { repo: 'octo/hello', path: 'notes.md' });
  await new Promise((r) => setTimeout(r, 10));
  answer(alert, 'Allow');
  expect(await allowed).toContain('Downloaded notes.md to GitHub/octo/hello/notes.md');
  expect(await DT.readWholeText('GitHub/octo/hello/notes.md')).toBe(FILE_TEXT);
  expect(calls.some((c) => c.method === 'PUT')).toBe(false);
});

it('pulls the latest copies of listed files from a branch into the GitHub folder', async () => {
  const { runGitHubTool, DT, alert } = await setup();
  const pulled = runGitHubTool('github_pull', { repo: 'octo/hello', paths: 'notes.md', ref: 'atlas/feature' });
  await new Promise((r) => setTimeout(r, 10));
  const call = answer(alert, 'Allow');
  expect(call[0]).toBe('Pull files from GitHub?');
  expect(call[1]).toContain('on atlas/feature');
  expect(await pulled).toContain('Pulled 1 file');
  expect(await DT.readWholeText('GitHub/octo/hello/notes.md')).toBe(FILE_TEXT);
});

it('uploads a local workspace file to an atlas/ branch, asking first', async () => {
  const { runGitHubTool, DT, alert, calls } = await setup();
  await DT.writeApprovedFile('src/local.md', 'local text');

  const uploaded = runGitHubTool('github_upload', { repo: 'octo/hello', localPath: 'src/local.md', message: 'Add local file' });
  await new Promise((r) => setTimeout(r, 10));
  const call = answer(alert, 'Allow');
  expect(call[0]).toBe('Upload a file to GitHub?');
  expect(call[1]).toContain('to src/local.md');
  expect(await uploaded).toContain('Committed src/local.md');
  const put = calls.find((c) => c.method === 'PUT' && c.path === `${REPO}/contents/src/local.md`);
  expect(put?.body).toMatchObject({ branch: expect.stringMatching(/^atlas\//), message: 'Add local file', content: b64('local text') });
  expect(calls.some((c) => c.path === `${REPO}/pulls`)).toBe(false);
});

it('publishes local files: commits them on an atlas/ branch and opens a pull request in one yes', async () => {
  const { runGitHubTool, DT, alert, calls } = await setup();
  await DT.writeApprovedFile('src/local.md', 'new text');

  const published = runGitHubTool('github_publish', { repo: 'octo/hello', title: 'Publish change', body: 'Why', paths: 'src/local.md' });
  await new Promise((r) => setTimeout(r, 10));
  const call = answer(alert, 'Allow');
  expect(call[0]).toBe('Publish files to GitHub?');
  expect(call[1]).toContain('open a pull request "Publish change"');
  expect(await published).toContain('opened pull request #9: https://github.com/octo/hello/pull/9');
  expect(calls.some((c) => c.method === 'PUT' && c.path === `${REPO}/contents/src/local.md`)).toBe(true);
  expect(calls.some((c) => c.method === 'POST' && c.path === `${REPO}/pulls`)).toBe(true);
});

it('refuses to publish to the default branch, without asking', async () => {
  const { runGitHubTool, alert, calls } = await setup();
  await expect(runGitHubTool('github_publish', { repo: 'octo/hello', title: 'Bad', branch: 'main', files: { 'a.md': 'text:hi' } }))
    .rejects.toThrow('Atlantis writes only to its own branches');
  expect(alert).not.toHaveBeenCalled();
  expect(calls.some((c) => c.method === 'PUT' || c.method === 'POST')).toBe(false);
});
