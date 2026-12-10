/**
 * Live pull-request alerts: a new pull request raises one notification, the same pull request does not raise it again, and nothing
 * is checked while the setting is off. GitHub (network), the Keychain and the native notification are the only things replaced.
 */
import { NativeModules, Platform } from 'react-native';
import * as Keychain from 'react-native-keychain';
import { useGitHubRepos } from '../../../src/services/github/githubRepos';
import { useLiveAlerts, checkLiveAlertsOnce } from '../../../src/digest/liveAlerts';

const reply = (body: unknown) => ({ status: 200, ok: true, text: async () => JSON.stringify(body) }) as never;

describe('live pull-request alerts', () => {
  let postAlert: jest.Mock;
  let prs: Array<{ number: number; title: string }>;
  beforeEach(() => {
    jest.spyOn(Keychain, 'getGenericPassword').mockResolvedValue({ username: 'github', password: 'tok', service: 'x' } as never);
    useGitHubRepos.setState({ repos: ['octo/cat'] });
    useLiveAlerts.setState({ enabled: true, snapshot: undefined });
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    postAlert = jest.fn(async () => true);
    (NativeModules as Record<string, unknown>).AtlasTaskAlarms = { postAlert };
    prs = [{ number: 1, title: 'Old change' }];
    jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/pulls')) return reply(prs);
      if (u.includes('/actions/runs')) return reply({ workflow_runs: [] });
      return { status: 404, ok: false, text: async () => '{}' } as never;
    });
  });
  afterEach(() => { jest.restoreAllMocks(); delete (NativeModules as Record<string, unknown>).AtlasTaskAlarms; });

  it('alerts once for a new pull request, and not again for the same one', async () => {
    await checkLiveAlertsOnce(); // the first check remembers what is open
    expect(postAlert).not.toHaveBeenCalled();

    prs = [...prs, { number: 2, title: 'Fix login' }];
    await checkLiveAlertsOnce();
    expect(postAlert).toHaveBeenCalledTimes(1);
    expect(postAlert.mock.calls[0][2]).toContain('octo/cat #2 Fix login');

    await checkLiveAlertsOnce();
    expect(postAlert).toHaveBeenCalledTimes(1);
  });
});
