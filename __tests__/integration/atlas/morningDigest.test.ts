/**
 * "What's blocking": one answer that lists failed checks, open pull requests, drafts and today's reminders. Uses the real
 * stores; fakes only GitHub's network. A repo that cannot be reached is named, not dropped.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
});

function fakeGitHub(failRepo = false) {
  (global as unknown as { fetch: unknown }).fetch = jest.fn(async (url: string) => {
    const path = url.replace('https://api.github.com', '').split('?')[0];
    const body = (() => {
      if (path === '/repos/octo/hello/pulls') return [{ number: 7, title: 'Add notes', html_url: 'x', head: { ref: 'atlas/notes' } }];
      if (path === '/repos/octo/hello/actions/runs') return { workflow_runs: [{ name: 'APK', status: 'completed', conclusion: 'failure', html_url: 'x', head_branch: 'main', created_at: '' }] };
      return { message: 'Not Found' };
    })();
    if (failRepo) return { status: 500, ok: false, text: async () => JSON.stringify({ message: 'Server error' }) };
    const ok = !('message' in body && body.message === 'Not Found');
    return { status: ok ? 200 : 404, ok, text: async () => JSON.stringify(body) };
  });
}

it('lists failed checks, open pull requests, waiting drafts and today reminders', async () => {
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  fakeGitHub();
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { useApprovalQueue } = require('../../../src/services/approvals/approvalQueue');
  const { useSchedule } = require('../../../src/schedule/store');
  const { morningDigestText } = require('../../../src/digest/gather');

  useGitHubRepos.getState().add('octo/hello');
  useApprovalQueue.getState().add('Reply to Sam', 'Thursday works.');
  const now = new Date();
  now.setHours(8, 0, 0, 0);
  useSchedule.getState().add({ name: 'Call Mom', kind: 'prompt', prompt: 'Remind me.', repeat: 'once', hour: 18, minute: 0, onceAt: now.getTime() + 10 * 3_600_000 });

  const text = await morningDigestText(now.getTime());

  expect(text).toContain('Failed checks on GitHub (1)');
  expect(text).toContain('octo/hello APK on main');
  expect(text).toContain('Pull requests open (1)');
  expect(text).toContain('octo/hello #7 Add notes');
  expect(text).toContain('Drafts waiting for your approval: 1');
  expect(text).toContain('Reminders due today (1)');
  expect(text).toContain('Call Mom');
});

it('names a repo it could not reach instead of dropping it', async () => {
  const Keychain = require('react-native-keychain');
  Keychain.getGenericPassword.mockResolvedValue({ username: 'github', password: 'ghp_test' });
  fakeGitHub(true);
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const { morningDigestText } = require('../../../src/digest/gather');

  useGitHubRepos.getState().add('octo/hello');
  const text = await morningDigestText();
  expect(text).toContain('Not checked: octo/hello');
});
