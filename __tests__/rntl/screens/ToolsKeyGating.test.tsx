/**
 * Keyed tool switches stay off and show a get-key link until the xAI key or GitHub token is saved.
 * Group switches turn on only the ready tools; "Everything above" does the same.
 */
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

import { ToolsScreen } from '../../../src/screens/ToolsScreen';
import { useAppStore } from '../../../src/stores/appStore';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { saveGitHubToken } from '../../../src/services/github/githubToken';
import { toolsForConversation } from '../../../src/services/tools/chatTools';

let openURL: jest.SpyInstance;

beforeEach(async () => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  useAppStore.getState().updateSettings({ safeMode: false, enabledTools: ['web_search'] });
  useXSearchSettings.setState({ apiKey: '', keyStatus: 'idle', keyError: null });
  await saveGitHubToken('');
});

afterEach(() => {
  openURL.mockRestore();
});

afterAll(async () => {
  await saveGitHubToken('');
  useXSearchSettings.setState({ apiKey: '' });
});

it('shows a get-key link and refuses to turn on x_search until the xAI key is saved', () => {
  const screen = render(<ToolsScreen />);
  expect(screen.getByTestId('tool-group-key-facts-link-xai')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tool-group-key-facts-link-xai'));
  expect(openURL).toHaveBeenCalledWith('https://console.x.ai');

  fireEvent.press(screen.getByTestId('tools-individual-toggle'));
  expect(screen.getByTestId('tool-key-needed-x_search')).toBeTruthy();
  fireEvent(screen.getByTestId('tool-picker-switch-x_search'), 'valueChange', true);
  expect(useAppStore.getState().settings.enabledTools).not.toContain('x_search');

  fireEvent.press(screen.getByTestId('tool-key-link-x_search'));
  expect(openURL).toHaveBeenLastCalledWith('https://console.x.ai');
});

it('turns on the ready tools in a mixed group and skips a blocked keyed tool', () => {
  const screen = render(<ToolsScreen />);
  fireEvent(screen.getByTestId('tool-group-switch-facts'), 'valueChange', true);
  const enabled = useAppStore.getState().settings.enabledTools;
  expect(enabled).toContain('web_search');
  expect(enabled).toContain('calculator');
  expect(enabled).not.toContain('x_search');
});

it('allows x_search and GitHub tools after their credentials are saved', async () => {
  useXSearchSettings.setState({ apiKey: 'xai-key' });
  await act(async () => { await saveGitHubToken('github-token'); });
  const screen = render(<ToolsScreen />);
  fireEvent.press(screen.getByTestId('tools-individual-toggle'));

  expect(screen.queryByTestId('tool-key-needed-x_search')).toBeNull();
  fireEvent(screen.getByTestId('tool-picker-switch-x_search'), 'valueChange', true);
  expect(useAppStore.getState().settings.enabledTools).toContain('x_search');

  const githubRow = screen.getByTestId('tool-picker-row-github_read');
  expect(githubRow).toBeTruthy();
  fireEvent(screen.getByTestId('tool-picker-switch-github_read'), 'valueChange', true);
  expect(useAppStore.getState().settings.enabledTools).toContain('github_read');
  expect(toolsForConversation({ enabledTools: ['x_search', 'github_read'] })).toEqual(['x_search', 'github_read']);
});

it('shows the GitHub token link on the GitHub tools and blocks the switch until a token is saved', async () => {
  const screen = render(<ToolsScreen />);
  fireEvent.press(screen.getByTestId('tools-individual-toggle'));
  expect(screen.getByTestId('tool-key-needed-github_read')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tool-key-link-github_read'));
  expect(openURL).toHaveBeenLastCalledWith('https://github.com/settings/tokens');
  fireEvent(screen.getByTestId('tool-picker-switch-github_read'), 'valueChange', true);
  expect(useAppStore.getState().settings.enabledTools).not.toContain('github_read');

  await act(async () => { await saveGitHubToken('github-token'); });
  expect(screen.queryByTestId('tool-key-needed-github_read')).toBeNull();
});
