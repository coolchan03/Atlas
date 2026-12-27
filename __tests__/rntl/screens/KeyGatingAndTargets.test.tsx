/**
 * Tools library key badges and links, plus 48dp targets on shared hub tabs and Settings theme buttons.
 */
import React from 'react';
import { Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

import { ToolRow } from '../../../src/toolsLibrary/ToolRow';
import { HubScreen } from '../../../src/hub/HubScreen';
import { SettingsCategorySection } from '../../../src/components/settings/SettingsCategoryBrowser';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { saveGitHubToken } from '../../../src/services/github/githubToken';

const baseItem = { kind: 'background' as const, title: 'Search X', description: 'Search posts on X', icon: 'search' };
let openURL: jest.SpyInstance;

beforeEach(async () => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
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

const noop = () => undefined;

it('marks an AI tool that needs a key and opens its get-key page', () => {
  const view = render(<ToolRow item={{ ...baseItem, id: 'tool:x_search' }} favorite={false} onOpen={noop} onFavorite={noop} onHide={noop} />);
  expect(view.getByTestId('tools-key-badge-tool:x_search')).toBeTruthy();
  fireEvent.press(view.getByTestId('tools-key-link-tool:x_search'));
  expect(openURL).toHaveBeenCalledWith('https://console.x.ai');
});

it('hides the key badge after the xAI key is saved', () => {
  const item = { ...baseItem, id: 'tool:x_search' };
  const view = render(<ToolRow item={item} favorite={false} onOpen={noop} onFavorite={noop} onHide={noop} />);
  expect(view.getByTestId('tools-key-badge-tool:x_search')).toBeTruthy();
  act(() => { useXSearchSettings.setState({ apiKey: 'xai-key' }); });
  expect(view.queryByTestId('tools-key-badge-tool:x_search')).toBeNull();
});

it('marks GitHub tools as needing a token with the token page link', () => {
  const view = render(<ToolRow item={{ ...baseItem, id: 'tool:github_read', title: 'Read GitHub file' }} favorite={false} onOpen={noop} onFavorite={noop} onHide={noop} />);
  expect(view.getByText('Needs GitHub token. Add it in Settings > GitHub.')).toBeTruthy();
  fireEvent.press(view.getByTestId('tools-key-link-tool:github_read'));
  expect(openURL).toHaveBeenCalledWith('https://github.com/settings/tokens');
});

it('uses 48dp targets for shared hub tabs', () => {
  const view = render(<HubScreen title="Audit hub" testID="audit-hub" tabs={[{ id: 'one', label: 'One', icon: 'star', render: () => null }]} />);
  const tabStyle = StyleSheet.flatten(view.getByTestId('audit-hub-tab-one').props.style);
  expect(tabStyle.minHeight).toBeGreaterThanOrEqual(48);
});

it('uses 48dp targets for Settings theme buttons and name input', () => {
  const category = { id: 'personalize', label: 'Personalize', icon: 'sliders', description: 'Look and name', themeToggle: true, nameField: true, items: [] };
  const view = render(
    <SettingsCategorySection category={category as any} navigation={{ navigate: jest.fn() }} focusTrigger={0} themeMode="system"
      onThemeMode={jest.fn()} userName="" onUserNameChange={jest.fn()} testID="settings-section" />,
  );
  const optionStyle = StyleSheet.flatten(view.getByTestId('theme-option-system').props.style);
  const inputStyle = StyleSheet.flatten(view.getByLabelText('Your name, used by agents').props.style);
  expect(optionStyle.width).toBeGreaterThanOrEqual(48);
  expect(optionStyle.height).toBeGreaterThanOrEqual(48);
  expect(inputStyle.minHeight).toBeGreaterThanOrEqual(48);
});
