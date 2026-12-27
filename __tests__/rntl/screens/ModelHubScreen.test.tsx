/** The single Models hub (L24/F12): Installed manages models in place; other tabs open the existing sub-screens. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockParams: { tab?: string } | undefined;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));

jest.mock('../../../src/components/ScreenHeader', () => {
  const ReactLib = require('react');
  const { Text, View } = require('react-native');
  return { ScreenHeader: ({ title, onBack }: { title: string; onBack?: () => void }) => ReactLib.createElement(View, null, ReactLib.createElement(Text, null, title), onBack ? ReactLib.createElement(Text, { onPress: onBack }, 'Back') : null) };
});

jest.mock('../../../src/theme', () => {
  const colors = { background: '#fff', surface: '#f7f7f7', surfaceLight: '#eee', border: '#ddd', text: '#111', textSecondary: '#555', textMuted: '#777', primary: '#0a7', error: '#b00' };
  return { useTheme: () => ({ colors, shape: { radius: 12 } }), useThemedStyles: (make: (c: typeof colors) => unknown) => make(colors) };
});

jest.mock('../../../src/components/models/InstalledModelsPanel', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return { InstalledModelsPanel: () => ReactLib.createElement(View, { testID: 'installed-models-panel' }) };
});

import { ModelHubScreen } from '../../../src/settings/ModelHubScreen';
import { MODEL_HUB_TAB_IDS, isModelHubTab, modelHubTab } from '../../../src/settings/modelHub';

describe('ModelHubScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = undefined;
  });

  it('shows the five hub tabs, manages installed models in place and opens the files sub-view', () => {
    const { getByTestId, getByText } = render(<ModelHubScreen />);
    for (const id of MODEL_HUB_TAB_IDS) expect(getByTestId(`model-hub-tab-${id}`)).toBeTruthy();
    expect(getByTestId('model-hub-panel-installed')).toBeTruthy();
    expect(getByTestId('installed-models-panel')).toBeTruthy();
    fireEvent.press(getByText('Files, storage and import'));
    expect(mockNavigate).toHaveBeenCalledWith('MyModels');
    expect(getByText('Failover & API keys')).toBeTruthy();
  });

  it('opens discover tabs, providers, backup and advanced performance screens', () => {
    const { getByTestId, getByText } = render(<ModelHubScreen />);
    fireEvent.press(getByTestId('model-hub-tab-discover'));
    fireEvent.press(getByText('Text models'));
    expect(mockNavigate).toHaveBeenCalledWith('Main', { screen: 'ModelsTab', params: { initialTab: 'text' } });
    fireEvent.press(getByTestId('model-hub-tab-providers'));
    fireEvent.press(getByText('Remote servers'));
    expect(mockNavigate).toHaveBeenCalledWith('RemoteServers');
    fireEvent.press(getByTestId('model-hub-tab-backup'));
    fireEvent.press(getByText('Backup servers'));
    expect(mockNavigate).toHaveBeenCalledWith('BackupServers');
    fireEvent.press(getByTestId('model-hub-tab-performance'));
    fireEvent.press(getByText('Advanced model settings'));
    expect(mockNavigate).toHaveBeenCalledWith('ModelSettings');
  });

  it('supports deep links to a hub tab and falls back safely', () => {
    mockParams = { tab: 'providers' };
    const { getByTestId, getByText } = render(<ModelHubScreen />);
    expect(getByTestId('model-hub-panel-providers')).toBeTruthy();
    expect(getByText('Remote servers')).toBeTruthy();
    expect(modelHubTab('missing').id).toBe('installed');
    expect(isModelHubTab('backup')).toBe(true);
    expect(isModelHubTab('missing')).toBe(false);
  });
});
