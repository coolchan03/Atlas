/** Failed setup/source links stay visible with a Copy public link fallback, and never touch a draft. */
import React from 'react';
import { Clipboard, Linking } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../src/components/ScreenHeader', () => ({ ScreenHeader: () => null }));
jest.mock('../../../src/howto/HowToSection', () => ({ HowToSection: () => null }));
jest.mock('../../../src/components/AgentReachCard', () => ({ AgentReachCard: () => null }));
jest.mock('../../../src/windowsHost/LocalSearxngPanel', () => ({ LocalSearxngPanel: () => null }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

import { GitHubScreen } from '../../../src/screens/GitHubScreen';
import { WebSearchSettings } from '../../../src/components/WebSearchSettings';
import { ToolsScreen } from '../../../src/screens/ToolsScreen';
import { McpServersScreen } from '../../../src/screens/McpServersScreen';
import { useSearchSettings } from '../../../src/services/tools/webSearchProviders';
import { useAppStore } from '../../../src/stores/appStore';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { useMcpStore } from '../../../src/stores/mcpStore';
import { GITHUB_TOKEN_URL } from '../../../src/services/tools/toolCredentials';

const GITHUB_CATALOG_URL = 'https://github.com/settings/tokens';
const EXA_URL = 'https://dashboard.exa.ai';
const XAI_URL = 'https://console.x.ai';

let openURL: jest.SpyInstance;
let copyText: jest.SpyInstance;

beforeEach(() => {
  openURL = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No browser handler'));
  copyText = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  useSearchSettings.setState({ provider: 'meta', keys: {}, searxngUrl: '', results: 5 });
  useXSearchSettings.setState({ apiKey: '', keyStatus: 'idle', keyError: null });
  useAppStore.getState().updateSettings({ safeMode: false, enabledTools: ['web_search'] });
  useMcpStore.setState({ servers: [] });
});

afterEach(() => {
  openURL.mockRestore();
  copyText.mockRestore();
});

describe('external links with no browser handler', () => {
  it('GitHub token link shows an error and copies the public link without changing the token draft', async () => {
    const screen = render(<GitHubScreen />);
    fireEvent.changeText(screen.getByTestId('github-token-input'), 'ghp_draft_token');
    fireEvent.press(screen.getByTestId('github-get-token'));
    await waitFor(() => expect(screen.getByTestId('github-get-token-error')).toBeTruthy());
    expect(screen.getByTestId('github-get-token-error').props.children).toMatch(/Could not open the link/);
    expect(screen.getByTestId('github-token-input').props.value).toBe('ghp_draft_token');
    expect(openURL).toHaveBeenCalledWith(GITHUB_TOKEN_URL);

    fireEvent.press(screen.getByTestId('github-get-token-copy'));
    expect(copyText).toHaveBeenCalledWith(GITHUB_TOKEN_URL);
    expect(screen.getByTestId('github-get-token-copied').props.children).toMatch(/copied/);
    expect(screen.getByTestId('github-token-input').props.value).toBe('ghp_draft_token');
  });

  it('web search key link shows an error and copies the link without changing the key draft', async () => {
    const screen = render(<WebSearchSettings />);
    fireEvent.press(screen.getByTestId('web-provider-exa'));
    fireEvent.changeText(screen.getByTestId('web-key-input-exa'), 'exa-draft-key');
    fireEvent.press(screen.getByTestId('web-key-link-exa'));
    await waitFor(() => expect(screen.getByTestId('web-key-link-exa-error')).toBeTruthy());
    expect(screen.getByTestId('web-key-input-exa').props.value).toBe('exa-draft-key');
    expect(openURL).toHaveBeenCalledWith(EXA_URL);

    fireEvent.press(screen.getByTestId('web-key-link-exa-copy'));
    expect(copyText).toHaveBeenCalledWith(EXA_URL);
    expect(screen.getByTestId('web-key-input-exa').props.value).toBe('exa-draft-key');
  });

  it('tools key link shows an error and a Copy public link fallback', async () => {
    const screen = render(<ToolsScreen />);
    fireEvent.press(screen.getByTestId('tool-group-key-facts-link-xai'));
    await waitFor(() => expect(screen.getByTestId('tool-group-key-facts-link-xai-error')).toBeTruthy());
    expect(openURL).toHaveBeenCalledWith(XAI_URL);
    fireEvent.press(screen.getByTestId('tool-group-key-facts-link-xai-copy'));
    expect(copyText).toHaveBeenCalledWith(XAI_URL);
  });

  it('MCP catalog setup link shows an error and copies the public link', async () => {
    const screen = render(<McpServersScreen />);
    fireEvent.press(screen.getByTestId('mcp-catalog-key-link-github'));
    await waitFor(() => expect(screen.getByTestId('mcp-catalog-key-link-github-error')).toBeTruthy());
    expect(openURL).toHaveBeenCalledWith(GITHUB_CATALOG_URL);
    fireEvent.press(screen.getByTestId('mcp-catalog-key-link-github-copy'));
    expect(copyText).toHaveBeenCalledWith(GITHUB_CATALOG_URL);
  });

  it('MCP server card link shows an error and copies the public link', async () => {
    useMcpStore.setState({
      servers: [{
        id: 'gh', name: 'GitHub', url: 'https://api.githubcopilot.com/mcp/', enabled: false,
        credentialRef: 'github-token', githubReuseAllowed: false, tools: [], resources: [], prompts: [], status: 'new',
      }],
    });
    const screen = render(<McpServersScreen />);
    fireEvent.press(screen.getByTestId('mcp-get-key-gh'));
    await waitFor(() => expect(screen.getByTestId('mcp-get-key-gh-error')).toBeTruthy());
    expect(openURL).toHaveBeenCalledWith(GITHUB_CATALOG_URL);
    fireEvent.press(screen.getByTestId('mcp-get-key-gh-copy'));
    expect(copyText).toHaveBeenCalledWith(GITHUB_CATALOG_URL);
  });

  it('opens the link and shows no fallback when the browser handles it', async () => {
    openURL.mockResolvedValue(true);
    const screen = render(<GitHubScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId('github-get-token')); await Promise.resolve(); });
    expect(openURL).toHaveBeenCalledWith(GITHUB_TOKEN_URL);
    expect(screen.queryByTestId('github-get-token-error')).toBeNull();
    expect(screen.queryByTestId('github-get-token-copy')).toBeNull();
  });
});
