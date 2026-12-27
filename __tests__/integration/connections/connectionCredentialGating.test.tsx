/**
 * Connections, memory, channels, Telegram and MCP credential gating. A key-dependent option must stay off until a
 * key or token is saved, must show a real link to get that key, and must switch off if its key is removed.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockGo = jest.fn();
jest.mock('../../../src/shell/destinations', () => ({
  go: (...args: unknown[]) => mockGo(...args),
  goTab: (...args: unknown[]) => mockGo(...args),
  openEmergency: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => false, setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('../../../src/services/github/githubToken', () => ({
  ...jest.requireActual('../../../src/services/github/githubToken'),
  loadGitHubToken: jest.fn(async () => null),
}));

const g = globalThis as unknown as { atlasHost?: unknown };
const reply = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

beforeEach(() => {
  installNativeBoundary({ fs: true });
  delete g.atlasHost;
  mockGo.mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Connections hub key links', () => {
  it('shows get-key links for keyed entries and opens the official pages', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { Linking } = require('react-native');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { ConnectionsAutomationHubScreen } = require('../../../src/hubs/ConnectionsAutomationHubScreen');

    const view = rtl.render(React.createElement(ConnectionsAutomationHubScreen));
    expect(view.getByTestId('connection-key-links-github')).toBeTruthy();
    expect(view.getByTestId('connection-key-links-telegram-bot')).toBeTruthy();
    expect(view.getByTestId('connection-key-links-chat-channels')).toBeTruthy();

    rtl.fireEvent.press(view.getByTestId('connection-key-github-0'));
    rtl.fireEvent.press(view.getByTestId('connection-key-telegram-bot-0'));
    rtl.fireEvent.press(view.getByTestId('connection-key-chat-channels-0'));
    expect(open).toHaveBeenNthCalledWith(1, 'https://github.com/settings/tokens');
    expect(open).toHaveBeenNthCalledWith(2, 'https://t.me/BotFather');
    expect(open).toHaveBeenNthCalledWith(3, 'https://discord.com/developers/applications');
  });
});

describe('Memory provider screen', () => {
  it('keeps a hosted provider off until its key is saved, links to the key page, and switches to local when removed', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const RN = require('react-native');
    const Keychain = require('react-native-keychain');
    const secrets = new Map<string, string>();
    Keychain.setGenericPassword.mockImplementation(async (_user: string, password: string, opts: { service: string }) => {
      secrets.set(opts.service, password);
      return true;
    });
    Keychain.getGenericPassword.mockImplementation(async (opts: { service: string }) => {
      const password = secrets.get(opts.service);
      return password === undefined ? false : { username: 'u', password };
    });
    Keychain.resetGenericPassword.mockImplementation(async (opts: { service: string }) => {
      secrets.delete(opts.service);
      return true;
    });
    const open = jest.spyOn(RN.Linking, 'openURL').mockResolvedValue(true);
    const { MemoryProviderScreen } = require('../../../src/settings/MemoryProviderScreen');
    const { useMemoryProviderSettings } = require('../../../src/memory/memoryProviders');
    useMemoryProviderSettings.setState({ provider: 'local', userId: 'atlas-user', customUrl: '', keys: {} });

    const view = rtl.render(React.createElement(MemoryProviderScreen));
    await rtl.act(async () => { await Promise.resolve(); });
    rtl.fireEvent.press(view.getByTestId('memory-provider-mem0'));
    expect(useMemoryProviderSettings.getState().provider).toBe('local');
    expect(view.getByTestId('memory-key-required')).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId('memory-save'));
    await rtl.waitFor(() => expect(view.getByTestId('memory-note').props.children).toContain('Add a Mem0 API key'));
    expect(useMemoryProviderSettings.getState().provider).toBe('local');

    rtl.fireEvent.press(view.getByTestId('memory-key-link-mem0'));
    expect(open).toHaveBeenCalledWith('https://app.mem0.ai/dashboard/api-keys');

    rtl.fireEvent.changeText(view.getByTestId('memory-key'), 'mem0-secret');
    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-save')); await Promise.resolve(); });
    expect(useMemoryProviderSettings.getState().provider).toBe('mem0');
    expect(secrets.get('ai.offgridmobile.memory.mem0')).toBe('mem0-secret');

    await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('memory-remove-key')); await Promise.resolve(); });
    expect(useMemoryProviderSettings.getState().keys.mem0).toBe('');
    expect(useMemoryProviderSettings.getState().provider).toBe('local');
    expect(view.getByTestId('memory-note').props.children).toContain('switched to On this device');
  });
});

describe('Telegram and chat channel token links', () => {
  it('keeps Telegram off without a saved bot and shows the BotFather link', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { Linking } = require('react-native');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { TelegramScreen } = require('../../../src/messaging/TelegramScreen');
    const { useTelegram } = require('../../../src/messaging/telegramStore');
    useTelegram.setState({ enabled: false, botName: null, chatId: null, chatName: null, pairing: null, offset: 0, status: '', answer: true, approvals: true, alwaysOn: false });

    const view = rtl.render(React.createElement(TelegramScreen));
    expect(view.getByTestId('telegram-needs-token')).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId('telegram-botfather-link'));
    expect(open).toHaveBeenCalledWith('https://t.me/BotFather');
    rtl.fireEvent(view.getByTestId('telegram-enabled'), 'valueChange', true);
    expect(useTelegram.getState().enabled).toBe(false);
    expect(view.getByTestId('telegram-note').props.children).toContain('Save and check a bot token first');
    useTelegram.getState().set({ enabled: true });
    expect(useTelegram.getState().enabled).toBe(false);
  });

  it('shows a 48dp get-token link on every chat channel card and opens its official page', () => {
    const rtl = requireRTL();
    const React = require('react');
    const { Linking, StyleSheet } = require('react-native');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { ChannelsScreen } = require('../../../src/messaging/channels/ChannelsScreen');
    const { useChannels } = require('../../../src/messaging/channels/store');
    const empty = () => ({ enabled: false, target: '', account: '', allowed: [], cursor: '', status: '' });
    useChannels.setState({ answer: true, secretVersion: 0, entries: { discord: empty(), slack: empty(), whatsapp: empty(), signal: empty() } });

    const view = rtl.render(React.createElement(ChannelsScreen));
    const expected: Array<[string, string]> = [
      ['discord', 'https://discord.com/developers/applications'],
      ['slack', 'https://api.slack.com/apps?new_app=1'],
      ['whatsapp', 'https://developers.facebook.com/apps/'],
      ['signal', 'https://github.com/bbernhard/signal-cli-rest-api'],
    ];
    for (const [channel, url] of expected) {
      const link = view.getByTestId(`channel-${channel}-key-link`);
      expect(StyleSheet.flatten(link.props.style).minHeight).toBeGreaterThanOrEqual(48);
      rtl.fireEvent.press(link);
      expect(open).toHaveBeenLastCalledWith(url);
    }
  });
});

describe('MCP server credential gate', () => {
  it('blocks a sign-in server until it has a token or sign-in, with a get-token link for GitHub', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const { Linking } = require('react-native');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [{
      id: 'gh', name: 'GitHub', url: 'https://api.githubcopilot.com/mcp/', enabled: false,
      credentialRef: 'github-token', githubReuseAllowed: false, tools: [], resources: [], prompts: [], status: 'new',
    }] });

    const view = rtl.render(React.createElement(McpServersScreen));
    expect(view.getByTestId('mcp-credential-needed-gh')).toBeTruthy();
    rtl.fireEvent(view.getByTestId('mcp-toggle-gh'), 'valueChange', true);
    expect(useMcpStore.getState().servers[0].enabled).toBe(false);
    rtl.fireEvent.press(view.getByTestId('mcp-get-key-gh'));
    expect(open).toHaveBeenCalledWith('https://github.com/settings/tokens');
    expect(useMcpStore.getState().servers[0].enabled).toBe(false);

    const { loadGitHubToken } = require('../../../src/services/github/githubToken');
    loadGitHubToken.mockResolvedValueOnce(null);
    await rtl.act(async () => { rtl.fireEvent(view.getByTestId('mcp-github-reuse-gh'), 'valueChange', true); await Promise.resolve(); });
    await rtl.waitFor(() => expect(view.getByText(/No GitHub token is saved/)).toBeTruthy());
    expect(useMcpStore.getState().servers[0].githubReuseAllowed).toBe(false);
  });

  it('adds a known sign-in server switched off, and turns an enabled server off when its token is removed', async () => {
    const rtl = requireRTL();
    const React = require('react');
    const fetchMock = jest.fn(async () => reply('', 401));
    (global as any).fetch = fetchMock;
    const { McpServersScreen } = require('../../../src/screens/McpServersScreen');
    const { useMcpStore } = require('../../../src/stores/mcpStore');
    useMcpStore.setState({ servers: [] });

    const view = rtl.render(React.createElement(McpServersScreen));
    rtl.fireEvent.changeText(view.getByTestId('mcp-add-name'), 'Notion');
    rtl.fireEvent.changeText(view.getByTestId('mcp-add-url'), 'https://mcp.notion.com/mcp');
    rtl.fireEvent.press(view.getByTestId('mcp-add-button'));
    await rtl.waitFor(() => expect(useMcpStore.getState().servers).toHaveLength(1));
    const added = useMcpStore.getState().servers[0];
    expect(added.enabled).toBe(false);
    expect(view.getByTestId('mcp-note').props.children).toContain('Needs a browser sign-in');
    expect(view.getByTestId(`mcp-credential-needed-${added.id}`)).toBeTruthy();

    useMcpStore.setState({ servers: [{
      id: 't1', name: 'Notes', url: 'https://notes.example.com/mcp', token: 'old', enabled: true,
      status: 'ok', tools: [],
    }] });
    const second = rtl.render(React.createElement(McpServersScreen));
    rtl.fireEvent.press(second.getByTestId('mcp-token-toggle-t1'));
    rtl.fireEvent.changeText(second.getByTestId('mcp-token-input-t1'), '');
    await rtl.act(async () => { rtl.fireEvent.press(second.getByTestId('mcp-token-save-t1')); await Promise.resolve(); });
    await rtl.waitFor(() => expect(useMcpStore.getState().servers[0].enabled).toBe(false));
    expect(useMcpStore.getState().servers[0].token).toBeUndefined();
    await rtl.waitFor(() => expect(second.getByTestId('mcp-note').props.children).toContain('needs a token'));
  });
});
