/**
 * Keyed tools: one registry says which tools need a key and where to get it; the chat tool filter
 * refuses to send them until the key exists, even when an old saved choice still lists them.
 */
import { useAppStore } from '../../../src/stores/appStore';
import { toolsForConversation, GITHUB_PROJECT_TOOL_IDS } from '../../../src/services/tools/chatTools';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { saveGitHubToken } from '../../../src/services/github/githubToken';
import {
  blockedToolKeyRequirements, GITHUB_TOKEN_URL, isToolKeyReady, toolKeyRequirement, toolNeedsKey, XAI_KEY_URL,
} from '../../../src/services/tools/toolCredentials';

const state = { xaiKey: false, githubToken: false };

beforeEach(async () => {
  useXSearchSettings.setState({ apiKey: '', keyStatus: 'idle', keyError: null });
  await saveGitHubToken('');
  useAppStore.getState().updateSettings({ safeMode: false, enabledTools: [] });
});

afterAll(async () => {
  await saveGitHubToken('');
  useXSearchSettings.setState({ apiKey: '' });
});

describe('tool credential registry', () => {
  it('names the real get-key page for xAI and GitHub tools, and leaves free tools alone', () => {
    expect(toolNeedsKey('calculator')).toBe(false);
    expect(toolKeyRequirement('calculator')).toBeNull();
    const xai = toolKeyRequirement('x_search');
    expect(xai).toMatchObject({ kind: 'xai', getKeyUrl: XAI_KEY_URL, label: 'xAI API key' });
    expect(xai?.getKeyUrl).toBe('https://console.x.ai');
    expect(xai?.getKeyLabel).toBeTruthy();
    for (const id of GITHUB_PROJECT_TOOL_IDS) {
      expect(toolKeyRequirement(id)).toMatchObject({ kind: 'github', getKeyUrl: GITHUB_TOKEN_URL, label: 'GitHub token' });
    }
    expect(GITHUB_TOKEN_URL).toBe('https://github.com/settings/tokens');
    expect(isToolKeyReady('calculator', state)).toBe(true);
    expect(isToolKeyReady('x_search', state)).toBe(false);
    expect(isToolKeyReady('x_search', { ...state, xaiKey: true })).toBe(true);
    expect(isToolKeyReady('github_read', { ...state, githubToken: true })).toBe(true);
  });

  it('lists each missing credential once with a plain sentence and link', () => {
    const blocked = blockedToolKeyRequirements(['x_search', 'web_search', 'github_read', 'github_list'], state);
    expect(blocked.map((item) => item.kind)).toEqual(['xai', 'github']);
    expect(blocked.every((item) => item.getKeyUrl.startsWith('https://'))).toBe(true);
    expect(blockedToolKeyRequirements(['x_search', 'web_search'], { ...state, xaiKey: true })).toEqual([]);
  });
});

describe('chat tool filter for keyed tools', () => {
  it('removes a keyed tool with no key from an old saved choice, and includes it once the key is saved', async () => {
    const saved = ['web_search', 'calculator', 'x_search', 'github_read'];
    expect(toolsForConversation({ enabledTools: saved })).toEqual(['web_search', 'calculator']);
    expect(toolsForConversation({}, saved)).toEqual(['web_search', 'calculator']);

    useXSearchSettings.setState({ apiKey: 'xai-key' });
    await saveGitHubToken('github-token');
    expect(toolsForConversation({ enabledTools: saved })).toEqual(['web_search', 'calculator', 'x_search', 'github_read']);

    // A project linked to a repository gets the GitHub tools only while the token exists.
    await saveGitHubToken('');
    expect(toolsForConversation({ enabledTools: saved })).toEqual(['web_search', 'calculator', 'x_search']);
  });
});
