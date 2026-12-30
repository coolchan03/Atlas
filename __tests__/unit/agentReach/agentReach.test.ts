/** Agent Reach tool: in-app channels (web, github, youtube, v2ex, bilibili), read, CLI channels and status. */
jest.mock('../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn() }));
jest.mock('../../../src/services/tools/braveSearch', () => ({ braveSearch: jest.fn() }));
jest.mock('../../../src/youtube/fetchTranscript', () => ({ runYoutubeTool: jest.fn() }));
jest.mock('../../../src/services/github/githubToken', () => ({ loadGitHubToken: jest.fn() }));
jest.mock('../../../src/windowsHost/host', () => ({
  desktopExtrasAvailable: jest.fn(() => false),
  callDesktop: jest.fn(),
}));
jest.mock('../../../src/services/tools/urlSafety', () => ({
  fetchPublicUrl: jest.fn(),
  forceHttps: (url: string) => url.replace(/^http:/i, 'https:'),
  isBlockedUrl: jest.fn(() => false),
}));
jest.mock('../../../src/utils/boundedHtml', () => ({ readResponseTextCapped: jest.fn() }));

import { searchWeb } from '../../../src/services/tools/webSearchProviders';
import { runYoutubeTool } from '../../../src/youtube/fetchTranscript';
import { loadGitHubToken } from '../../../src/services/github/githubToken';
import { callDesktop, desktopExtrasAvailable } from '../../../src/windowsHost/host';
import { fetchPublicUrl, isBlockedUrl } from '../../../src/services/tools/urlSafety';
import { readResponseTextCapped } from '../../../src/utils/boundedHtml';
import {
  agentReachStatus, channelStateLabel, formatAgentReachStatus, formatResults, normalizeChannelStates,
  redactSecrets, runAgentReachTool,
} from '../../../src/agentReach/agentReach';

const searchWebMock = searchWeb as jest.Mock;
const youtubeMock = runYoutubeTool as jest.Mock;
const tokenMock = loadGitHubToken as jest.Mock;
const callDesktopMock = callDesktop as unknown as jest.Mock;
const desktopMock = desktopExtrasAvailable as jest.Mock;
const fetchUrlMock = fetchPublicUrl as jest.Mock;
const blockedMock = isBlockedUrl as jest.Mock;
const readCappedMock = readResponseTextCapped as jest.Mock;
const originalFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  desktopMock.mockReturnValue(false);
  tokenMock.mockResolvedValue(null);
  blockedMock.mockReturnValue(false);
  searchWebMock.mockResolvedValue({ results: [{ title: 'A', url: 'https://a.test', snippet: 'alpha' }, { title: 'B', url: 'https://b.test', snippet: 'beta' }], provider: 'meta', notes: [] });
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe('Agent Reach in-app channels', () => {
  it('formats web results with links and obeys the result limit', async () => {
    const text = await runAgentReachTool({ channel: 'web', query: 'water safety', limit: '1' });
    expect(text).toContain('[1] A');
    expect(text).toContain('https://a.test');
    expect(text).not.toContain('[2]');
    expect(searchWebMock).toHaveBeenCalledWith('water safety', expect.any(Function));
  });

  it('says plainly when web search returns nothing', async () => {
    searchWebMock.mockResolvedValue({ results: [], provider: 'meta', notes: ['meta: no results'] });
    await expect(runAgentReachTool({ channel: 'web', query: 'zzzz' })).resolves.toMatch(/No web results for "zzzz"/);
  });

  it('rejects a missing query, unknown channel or bad action with a plain sentence', async () => {
    await expect(runAgentReachTool({ channel: 'web', query: '  ' })).rejects.toThrow(/Missing required parameter: query/);
    await expect(runAgentReachTool({ channel: 'myspace', query: 'x' })).rejects.toThrow(/Unknown Agent Reach channel/);
    await expect(runAgentReachTool({ channel: 'web', action: 'delete', query: 'x' })).rejects.toThrow(/must be "search" or "read"/);
  });

  it('searches V2EX and Bilibili through web search with a site filter', async () => {
    searchWebMock.mockResolvedValue({ results: [{ title: 'Thread', url: 'https://v2ex.com/t/1', snippet: 's' }], provider: 'meta', notes: [] });
    const v2ex = await runAgentReachTool({ channel: 'v2ex', query: 'keyboard' });
    expect(searchWebMock).toHaveBeenCalledWith('site:v2ex.com keyboard', expect.any(Function));
    expect(v2ex).toContain('V2EX results');
    searchWebMock.mockResolvedValue({ results: [{ title: 'Video', url: 'https://www.bilibili.com/video/1', snippet: 's' }], provider: 'meta', notes: [] });
    const bili = await runAgentReachTool({ channel: 'bilibili', query: 'cooking' });
    expect(searchWebMock).toHaveBeenCalledWith('site:bilibili.com cooking', expect.any(Function));
    expect(bili).toContain('Bilibili results');
  });

  it('searches YouTube videos and reads a video link as captions', async () => {
    searchWebMock.mockResolvedValue({ results: [{ title: 'Talk', url: 'https://www.youtube.com/watch?v=abc123', snippet: 's' }], provider: 'meta', notes: [] });
    const found = await runAgentReachTool({ channel: 'youtube', query: 'rust talk' });
    expect(searchWebMock).toHaveBeenCalledWith('site:youtube.com rust talk', expect.any(Function));
    expect(found).toContain('https://www.youtube.com/watch?v=abc123');
    youtubeMock.mockResolvedValue('Transcript from the video\'s captions.');
    const captions = await runAgentReachTool({ channel: 'youtube', action: 'read', url: 'https://youtu.be/abc123' });
    expect(youtubeMock).toHaveBeenCalledWith({ url: 'https://youtu.be/abc123' });
    expect(captions).toContain('Transcript from the video');
  });

  it('reads a web page safely and refuses private addresses', async () => {
    fetchUrlMock.mockResolvedValue({ ok: true, status: 200, url: 'https://page.test/' });
    readCappedMock.mockResolvedValue('<html><body><p>Hello page</p><script>bad()</script></body></html>');
    const text = await runAgentReachTool({ channel: 'web', action: 'read', url: 'https://page.test/' });
    expect(text).toContain('Hello page');
    expect(text).not.toContain('bad()');
    blockedMock.mockReturnValue(true);
    await expect(runAgentReachTool({ channel: 'web', action: 'read', url: 'http://192.168.0.1/' })).rejects.toThrow(/private or local/);
    await expect(runAgentReachTool({ channel: 'web', action: 'read', url: '' })).rejects.toThrow(/url/);
  });
});

describe('Agent Reach GitHub channel', () => {
  it('looks up one repository for owner/repo and uses the saved token when present', async () => {
    tokenMock.mockResolvedValue('ghp_test');
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ full_name: 'Panniantong/Agent-Reach', html_url: 'https://github.com/Panniantong/Agent-Reach', description: 'Search tool', stargazers_count: 42, language: 'Python', updated_at: '2026-01-02T03:04:05Z' }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const text = await runAgentReachTool({ channel: 'github', query: 'Panniantong/Agent-Reach' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/Panniantong/Agent-Reach');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer ghp_test');
    expect(text).toContain('Panniantong/Agent-Reach');
    expect(text).toContain('42 stars');
  });

  it('searches repositories and reports rate limits in plain words', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ items: [{ full_name: 'a/b', html_url: 'https://github.com/a/b', description: 'Repo', stargazers_count: 7 }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const text = await runAgentReachTool({ channel: 'github', query: 'agent reach', limit: '3' });
    expect(fetchMock.mock.calls[0][0]).toContain('/search/repositories?q=agent%20reach&per_page=3');
    expect(text).toContain('[1] a/b');
    const limited = jest.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    global.fetch = limited as unknown as typeof fetch;
    await expect(runAgentReachTool({ channel: 'github', query: 'agent reach' })).rejects.toThrow(/rate limit/);
  });
});

describe('Agent Reach CLI channels', () => {
  it('explains the Windows requirement off the Windows app', async () => {
    await expect(runAgentReachTool({ channel: 'xueqiu', query: 'news' })).rejects.toThrow(/Windows PC/);
    await expect(runAgentReachTool({ channel: 'xueqiu', query: 'news' })).rejects.toThrow(/agent-reach\.ai\/mcp\//);
  });

  it('runs a sign-in channel through the Windows helper and formats its items', async () => {
    desktopMock.mockReturnValue(true);
    callDesktopMock.mockResolvedValue({ ok: true, data: { items: [{ title: 'Reddit post', url: 'https://reddit.test/1', snippet: 'words' }] } });
    const text = await runAgentReachTool({ channel: 'reddit', query: 'news', limit: '4' });
    expect(callDesktopMock).toHaveBeenCalledWith('agentReach:run', { channel: 'reddit', action: 'search', query: 'news', url: '', limit: undefined });
    expect(text).toContain('Reddit results');
    expect(text).toContain('[1] Reddit post');
    expect(text).toContain('https://reddit.test/1');
  });

  it('uses upstream error codes and hints for setup, login, blocks and busy', async () => {
    desktopMock.mockReturnValue(true);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'CLI_NOT_INSTALLED', error: 'missing' });
    await expect(runAgentReachTool({ channel: 'xiaohongshu', query: 'food' })).rejects.toThrow(/Agent-Reach CLI is not installed/);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'NEED_SETUP', error: 'channel not added' });
    await expect(runAgentReachTool({ channel: 'xiaohongshu', query: 'food' })).rejects.toThrow(/agent-reach add xiaohongshu/);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'NEED_LOGIN', error: 'sign in', hint: 'Run agent-reach login linkedin.' });
    await expect(runAgentReachTool({ channel: 'linkedin', query: 'jobs' })).rejects.toThrow(/not signed in to LinkedIn\. Run agent-reach login linkedin\./);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'PLATFORM_BLOCKED', error: 'blocked' });
    await expect(runAgentReachTool({ channel: 'reddit', query: 'x' })).rejects.toThrow(/blocked by the platform/);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'BUSY', error: 'busy' });
    await expect(runAgentReachTool({ channel: 'reddit', query: 'x' })).rejects.toThrow(/is busy right now/);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'RATE_LIMITED', error: 'slow down' });
    await expect(runAgentReachTool({ channel: 'xueqiu', query: 'stocks' })).rejects.toThrow(/limiting requests/);
  });

  it('blocks private links before calling the CLI helper', async () => {
    desktopMock.mockReturnValue(true);
    blockedMock.mockReturnValue(true);
    await expect(runAgentReachTool({ channel: 'reddit', action: 'read', url: 'http://192.168.1.5/secret' })).rejects.toThrow(/private or local/);
    expect(callDesktopMock).not.toHaveBeenCalled();
  });

  it('reports setup status for both builds without throwing', async () => {
    const phone = await agentReachStatus();
    expect(phone.mode).toBe('in-app');
    expect(phone.message).toContain('In-app channels are ready');
    desktopMock.mockReturnValue(true);
    callDesktopMock.mockResolvedValue({ available: true, channels: ['reddit'], raw: 'reddit' });
    const pc = await agentReachStatus();
    expect(pc.available).toBe(true);
    expect(pc.channels).toEqual(['reddit']);
    callDesktopMock.mockRejectedValue(new Error('helper offline'));
    const failed = await agentReachStatus();
    expect(failed.available).toBe(false);
    expect(failed.message).toBe('helper offline');
  });
});

describe('Agent Reach honest channel availability', () => {
  it('keeps only sign-in channels from the helper, maps unknown states honestly and labels them', () => {
    const states = normalizeChannelStates([
      { id: 'reddit', state: 'signed-in' },
      { id: 'linkedin', state: 'needs-login' },
      { id: 'twitter', state: 'weird' },
      { id: 'web', state: 'signed-in' },
      { id: 'reddit', state: 'needs-login' },
      { id: 'myspace', state: 'signed-in' },
      null,
    ]);
    expect(states).toEqual([
      { id: 'reddit', label: 'Reddit', state: 'signed-in' },
      { id: 'linkedin', label: 'LinkedIn', state: 'needs-login' },
      { id: 'twitter', label: 'X (Twitter)', state: 'unknown', experimental: true },
    ]);
    expect(normalizeChannelStates('not-an-array')).toEqual([]);
    expect(channelStateLabel('signed-in')).toBe('signed in');
    expect(channelStateLabel('needs-login')).toBe('needs login');
    expect(channelStateLabel('unknown')).toBe('login state not reported');
  });

  it('words status messages without guessing when channels were not listed', () => {
    const notInstalled = formatAgentReachStatus({ available: false, installed: false, message: 'CLI is not installed on this PC.' });
    expect(notInstalled).toBe('CLI is not installed on this PC.');
    const unavailable = formatAgentReachStatus({ available: false, installed: true, message: 'old' });
    expect(unavailable).toContain('installed on this PC, but it did not report channel status');
    expect(unavailable).toContain('agent-reach doctor');
    const noStates = formatAgentReachStatus({ available: true, installed: true, message: '' });
    expect(noStates).toContain('CLI is installed');
    expect(noStates).toContain('did not list sign-in channel login states');
    expect(noStates).toContain('In-app channels are ready');
    const withStates = formatAgentReachStatus({
      available: true, installed: true, message: '',
      channelStates: [{ id: 'reddit', label: 'Reddit', state: 'signed-in' }, { id: 'linkedin', label: 'LinkedIn', state: 'needs-login' }],
    });
    expect(withStates).toContain('Reddit (signed in), LinkedIn (needs login)');
  });

  it('reads channel states, filters bad names and redacts secrets from status responses', async () => {
    desktopMock.mockReturnValue(true);
    callDesktopMock.mockResolvedValue({
      available: true, installed: true, channels: ['reddit', 'web'], raw: 'channels: token=verysecret123',
      channelStates: [
        { id: 'reddit', state: 'signed-in' },
        { id: 'linkedin', state: 'needs-login' },
        { id: 'web', state: 'signed-in' },
      ],
    });
    const status = await agentReachStatus();
    expect(status.mode).toBe('windows');
    expect(status.installed).toBe(true);
    expect(status.available).toBe(true);
    expect(status.channelStates).toEqual([
      { id: 'reddit', label: 'Reddit', state: 'signed-in' },
      { id: 'linkedin', label: 'LinkedIn', state: 'needs-login' },
    ]);
    expect(status.raw).not.toContain('verysecret123');
    expect(status.raw).toContain('[redacted]');
    expect(status.message).toContain('Reddit (signed in), LinkedIn (needs login)');
    expect(status.message).not.toContain('verysecret123');

    callDesktopMock.mockResolvedValue({ available: false, installed: true, message: 'code 2 token=leakme' });
    const broken = await agentReachStatus();
    expect(broken.installed).toBe(true);
    expect(broken.available).toBe(false);
    expect(broken.message).toContain('installed on this PC, but it did not report channel status');
    expect(broken.message).not.toContain('leakme');

    callDesktopMock.mockResolvedValue({ available: false, installed: false, message: 'Agent-Reach CLI is not installed on this PC. Run agent-reach setup.' });
    const absent = await agentReachStatus();
    expect(absent.installed).toBe(false);
    expect(absent.message).toContain('not installed');
  });

  it('redacts secrets in helper errors before they reach the person', async () => {
    desktopMock.mockReturnValue(true);
    callDesktopMock.mockResolvedValue({ ok: false, code: 'UPSTREAM', error: 'failed with token=supersecret and Bearer abc123xyz' });
    await expect(runAgentReachTool({ channel: 'reddit', query: 'news' })).rejects.toThrow(/\[redacted\]/);
    try {
      await runAgentReachTool({ channel: 'reddit', query: 'news' });
    } catch (error: any) {
      expect(String(error.message)).not.toMatch(/supersecret|abc123xyz/);
    }
    expect(redactSecrets('ghp_1234567890abcdef sk-abcdefghijkl xhttps://a.test/?token=leakme password=hunter2')).not.toMatch(/1234567890abcdef|sk-abcdef|leakme|hunter2/);
  });
});

describe('formatResults', () => {
  it('numbers results and cuts long snippets', () => {
    const text = formatResults([{ title: 'T', url: 'https://t.test', snippet: 'x'.repeat(400) }], 5);
    expect(text.startsWith('[1] T')).toBe(true);
    expect(text).toContain('https://t.test');
    expect(text.length).toBeLessThan(500);
  });
});
