/**
 * A new repo is made only after the person says yes, always private, and then it is on the list Atlas may use.
 * Fakes only GitHub's network and the confirm dialog's answer.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

function fakeGitHub() {
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    const path = url.replace('https://api.github.com', '').split('?')[0];
    calls.push({ method, path, body: init?.body ? JSON.parse(init.body) : undefined });
    const body = path === '/user/repos' && method === 'POST'
      ? { full_name: 'octo/notes-app', html_url: 'https://github.com/octo/notes-app', default_branch: 'main' }
      : {};
    return { status: 201, ok: true, text: async () => JSON.stringify(body) };
  });
  return calls;
}

it('asks first, then makes a private repo and lists it; a no makes nothing', async () => {
  const { Alert } = require('react-native');
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { runGitHubTool } = require('../../../src/services/github/githubTools');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const calls = fakeGitHub();

  const denied = runGitHubTool('github_create_repo', { name: 'notes-app' });
  await new Promise((r) => setTimeout(r, 10));
  expect(alert.mock.calls[0][0]).toBe('Create a private repo?');
  (alert.mock.calls[0] as any[])[2][0].onPress?.();
  expect(await denied).toContain('The person did not allow it');
  expect(calls.some((c) => c.method === 'POST')).toBe(false);

  alert.mockClear();
  const allowed = runGitHubTool('github_create_repo', { name: 'notes-app', description: 'Notes' });
  await new Promise((r) => setTimeout(r, 10));
  (alert.mock.calls[0] as any[])[2][1].onPress?.();
  expect(await allowed).toContain('Created octo/notes-app (private)');
  const post = calls.find((c) => c.method === 'POST');
  expect(post?.body).toMatchObject({ name: 'notes-app', private: true });
  expect(useGitHubRepos.getState().repos).toContain('octo/notes-app');
});

it('refuses a name GitHub would not take, without asking', async () => {
  const { Alert } = require('react-native');
  const { runGitHubTool } = require('../../../src/services/github/githubTools');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await expect(runGitHubTool('github_create_repo', { name: 'bad name/x' })).rejects.toThrow('Give the new repo a name');
  expect(alert).not.toHaveBeenCalled();
});
