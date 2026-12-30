/**
 * A GitHub watch task: the first run remembers what is open and says nothing; a later run posts a chat about the pull request that
 * appeared since, and stays quiet when nothing is new. Real stores and scheduler; only GitHub's network is faked.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { installNativeBoundary({ fs: true }); });

let pulls: Array<{ number: number; title: string; html_url: string; head: { ref: string } }> = [];
function fakeGitHub() {
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async (url: string) => {
    const path = url.replace('https://api.github.com', '').split('?')[0];
    const body = path === '/repos/octo/hello/pulls' ? pulls : path === '/repos/octo/hello/actions/runs' ? { workflow_runs: [] } : { message: 'Not Found' };
    const ok = !('message' in (body as object));
    return { status: ok ? 200 : 404, ok, text: async () => JSON.stringify(body) };
  });
}

it('tells the person about a new pull request once, and stays quiet after', async () => {
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  fakeGitHub();
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { createScheduledTask } = require('../../../src/schedule/createFromTool');
  const { useSchedule } = require('../../../src/schedule/store');
  const { runTask } = require('../../../src/schedule/runner');
  const { useChatStore } = require('../../../src/stores');

  useGitHubRepos.getState().add('octo/hello');
  expect(createScheduledTask({ kind: 'github', time: '09:00', repeat: 'daily' })).toContain('Saved the schedule');
  const id = useSchedule.getState().tasks[0].id;
  const chatsBefore = useChatStore.getState().conversations.length;

  expect(await runTask(id)).toBeNull();
  expect(useChatStore.getState().conversations.length).toBe(chatsBefore);

  pulls = [{ number: 9, title: 'Add dark mode', html_url: 'x', head: { ref: 'atlas/dark' } }];
  expect(await runTask(id)).toBeNull();
  const latest = useChatStore.getState().conversations.at(-1);
  expect(latest.messages.at(-1).content).toContain('octo/hello #9 Add dark mode');
  const countAfterNews = useChatStore.getState().conversations.length;

  expect(await runTask(id)).toBeNull();
  expect(useChatStore.getState().conversations.length).toBe(countAfterNews);
});

it('does not announce pull requests again when a repo could not be reached for a run', async () => {
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  pulls = [{ number: 11, title: 'Fix typo', html_url: 'x', head: { ref: 'atlas/typo' } }];
  fakeGitHub();
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { useSchedule } = require('../../../src/schedule/store');
  const { runTask } = require('../../../src/schedule/runner');
  const { useChatStore } = require('../../../src/stores');
  useGitHubRepos.getState().add('octo/hello');
  useSchedule.getState().add({ name: 'Watch 2', kind: 'github', prompt: '', repeat: 'daily', hour: 9, minute: 0, enabled: true, createdAt: Date.now() });
  const id = useSchedule.getState().tasks.at(-1).id;
  expect(await runTask(id)).toBeNull(); // baseline: #11 is already open
  const before = useChatStore.getState().conversations.length;

  (global as unknown as { fetch: unknown }).fetch = jest.fn(async () => ({ status: 500, ok: false, text: async () => '{}' }));
  expect(await runTask(id)).toBeNull(); // unreachable this time: nothing new, nothing announced
  expect(useChatStore.getState().conversations.length).toBe(before);

  fakeGitHub();
  expect(await runTask(id)).toBeNull(); // back again: #11 is still not new
  expect(useChatStore.getState().conversations.length).toBe(before);
});

it('only announces the pull requests that mention what the person asked about', async () => {
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  pulls = [];
  fakeGitHub();
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { useSchedule } = require('../../../src/schedule/store');
  const { runTask } = require('../../../src/schedule/runner');
  const { useChatStore } = require('../../../src/stores');
  useGitHubRepos.getState().add('octo/hello');
  useSchedule.getState().add({ name: 'Watch 3', kind: 'github', prompt: '', onlyIf: 'security', repeat: 'daily', hour: 9, minute: 0, enabled: true, createdAt: Date.now() });
  const id = useSchedule.getState().tasks.at(-1).id;
  expect(await runTask(id)).toBeNull();
  const before = useChatStore.getState().conversations.length;

  pulls = [{ number: 20, title: 'Tidy the docs', html_url: 'x', head: { ref: 'atlas/docs' } }];
  expect(await runTask(id)).toBeNull();
  expect(useChatStore.getState().conversations.length).toBe(before);

  pulls = [...pulls, { number: 21, title: 'Security fix for sign-in', html_url: 'x', head: { ref: 'atlas/sec' } }];
  expect(await runTask(id)).toBeNull();
  const content = useChatStore.getState().conversations.at(-1).messages.at(-1).content;
  expect(content).toContain('#21 Security fix for sign-in');
  expect(content).not.toContain('#20');
});
