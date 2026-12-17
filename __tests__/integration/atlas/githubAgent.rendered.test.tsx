/**
 * GitHub from the phone. The person lists the repos Atlas may use in Settings; the agent can only write on its own
 * atlas/ branches, after a yes, and only merges pull requests it opened. Fakes only the network (GitHub's REST API).
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

type AlertButton = { text: string; onPress?: () => void };
/** Presses the named button on the alert the app last showed (args: title, message, buttons). */
const pressButton = (args: unknown[], label: string) => {
  (args[2] as AlertButton[]).find((b) => b.text === label)?.onPress?.();
};

const REPO = '/repos/octo/hello';
/** GitHub's answers for the routes these tests use; anything else is a 404. */
const ROUTES: Record<string, { status?: number; body: unknown }> = {
  [`GET ${REPO}`]: { body: { full_name: 'octo/hello', default_branch: 'main', html_url: 'https://github.com/octo/hello' } },
  [`GET ${REPO}/git/ref/heads/main`]: { body: { object: { sha: 'base-sha' } } },
  [`POST ${REPO}/git/refs`]: { body: { ref: 'refs/heads/atlas/notes' } },
  [`PUT ${REPO}/contents/notes.md`]: { body: { commit: { html_url: 'https://github.com/octo/hello/commit/1' } } },
  [`GET ${REPO}/pulls/7`]: { body: { number: 7, title: 'Someone else', html_url: 'x', state: 'open', head: { ref: 'feature/x' }, base: { ref: 'main' } } },
  [`PUT ${REPO}/pulls/7/merge`]: { body: { merged: true, message: 'merged' } },
};

/** A fake network: answers from ROUTES by "METHOD path" (query string ignored) and records every call. */
function fakeGitHub() {
  const calls: string[] = [];
  const fetchMock = jest.fn(async (url: string, init?: { method?: string }) => {
    const method = init?.method ?? 'GET';
    const path = url.replace('https://api.github.com', '').split('?')[0];
    calls.push(`${method} ${path}`);
    const route = ROUTES[`${method} ${path}`];
    const status = route?.status ?? (route ? 200 : 404);
    const body = route ? route.body : { message: 'Not Found' };
    return { status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body) };
  });
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  return calls;
}

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

/** The token the person saved on this phone, as the Keychain hands it back. */
function storeToken() {
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
}

it('lists repos in Settings, refuses a bad one, and removes a listed repo', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { GitHubScreen } = require('../../../src/screens/GitHubScreen');
  const { act, fireEvent } = rtl;

  const view = rtl.render(React.createElement(GitHubScreen));
  fireEvent.changeText(view.getByTestId('github-repo-input'), 'octo/hello');
  fireEvent.press(view.getByTestId('github-repo-add'));
  expect(view.getByTestId('github-repo-octo/hello')).toBeTruthy();

  fireEvent.changeText(view.getByTestId('github-repo-input'), 'not a repo');
  fireEvent.press(view.getByTestId('github-repo-add'));
  expect(view.getByTestId('github-note').props.children).toMatch(/owner\/name/);

  await act(async () => { fireEvent.press(view.getByTestId('github-repo-remove-octo/hello')); });
  expect(view.queryByTestId('github-repo-octo/hello')).toBeNull();
});

it('asks the person before Atlantis writes a file, and writes only after a yes', async () => {
  const rtl = requireRTL();
  const { Alert } = require('react-native');
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { runGitHubTool } = require('../../../src/services/github/githubTools');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const calls = fakeGitHub();
  storeToken();
  useGitHubRepos.getState().add('octo/hello');

  const args = { repo: 'octo/hello', path: 'notes.md', text: 'hello', message: 'Add notes' };

  const denied = runGitHubTool('github_write', args);
  await rtl.waitFor(() => expect(alert).toHaveBeenCalled());
  expect(alert.mock.calls[0][0]).toBe('Change a file on GitHub?');
  expect(alert.mock.calls[0][1]).toContain('default branch main is not touched');
  pressButton(alert.mock.calls[0], 'Deny');
  expect(await denied).toContain('The person did not allow it');
  expect(calls.some((c) => c.startsWith('PUT'))).toBe(false);

  alert.mockClear();
  const allowed = runGitHubTool('github_write', args);
  await rtl.waitFor(() => expect(alert).toHaveBeenCalled());
  pressButton(alert.mock.calls[0], 'Allow');
  const result = await allowed;
  expect(result).toContain('https://github.com/octo/hello/commit/1');
  expect(calls).toContain(`PUT ${REPO}/contents/notes.md`);
  expect(calls).toContain(`POST ${REPO}/git/refs`);
});

it('refuses to merge a pull request Atlantis did not open, without asking', async () => {
  const { Alert } = require('react-native');
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { runGitHubTool } = require('../../../src/services/github/githubTools');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const calls = fakeGitHub();
  storeToken();
  useGitHubRepos.getState().add('octo/hello');

  await expect(runGitHubTool('github_merge_pr', { repo: 'octo/hello', number: 7 }))
    .rejects.toThrow('Atlantis merges only pull requests it opened');
  expect(alert).not.toHaveBeenCalled();
  expect(calls.some((c) => c.startsWith('PUT'))).toBe(false);
});

it('keeps the how-to steps inside the GitHub screen, folded until opened', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { GitHubScreen } = require('../../../src/screens/GitHubScreen');
  const r = rtl.render(React.createElement(GitHubScreen));
  expect(r.queryByTestId('howto-push-pull')).toBeNull();
  rtl.fireEvent.press(r.getByTestId('github-howto-toggle'));
  expect(r.getByTestId('howto-push-pull')).toBeTruthy();
  expect(r.getByTestId('howto-build-apk')).toBeTruthy();
});
