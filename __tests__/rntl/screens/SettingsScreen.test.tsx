/**
 * SettingsScreen tests: settings ownership, category/detail layout on wide windows, search and navigation.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../../../src/hooks/useFocusTrigger', () => ({
  useFocusTrigger: () => 0,
}));

let mockIsWide = false;
jest.mock('../../../src/hooks/useWideLayout', () => ({
  useWideLayout: () => ({
    isWide: mockIsWide,
    width: mockIsWide ? 1400 : 390,
    column: mockIsWide ? { width: '100%', maxWidth: 1180, alignSelf: 'center' } : {},
  }),
}));

jest.mock('../../../src/components', () => ({
  Card: ({ children, style }: any) => {
    const { View } = require('react-native');
    return <View style={style}>{children}</View>;
  },
}));

jest.mock('../../../src/components/AnimatedEntry', () => ({
  AnimatedEntry: ({ children }: any) => children,
}));

jest.mock('../../../src/components/AnimatedListItem', () => ({
  AnimatedListItem: ({ children, onPress, style }: any) => {
    const { TouchableOpacity } = require('react-native');
    return (
      <TouchableOpacity style={style} onPress={onPress}>
        {children}
      </TouchableOpacity>
    );
  },
}));

// Mock package.json
jest.mock('../../../package.json', () => ({ version: '1.0.0' }), {
  virtual: true,
});

const mockSetOnboardingComplete = jest.fn();
// The update card looks for a newer build on its own; the Settings tests do not need the network.
jest.mock('../../../src/services/appUpdate', () => ({ installedBuild: () => 143, platformUpdateAvailable: () => false, checkForUpdate: jest.fn(async () => ({ current: 143, update: null })), downloadAndInstall: jest.fn() }));
const mockSetThemeMode = jest.fn();
const mockCompleteChecklistStep = jest.fn();
const mockResetChecklist = jest.fn();
jest.mock('../../../src/stores', () => {
  const useAppStore = jest.fn((selector?: any) => {
    const state = {
      setOnboardingComplete: mockSetOnboardingComplete,
      themeMode: 'system',
      setThemeMode: mockSetThemeMode,
      completeChecklistStep: mockCompleteChecklistStep,
      resetChecklist: mockResetChecklist,
      settings: { userName: '' },
      updateSettings: jest.fn(),
    };
    return selector ? selector(state) : state;
  });
  (useAppStore as any).setState = jest.fn();
  return { useAppStore };
});

import { SettingsScreen } from '../../../src/screens/SettingsScreen';

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    getParent: () => ({
      dispatch: mockDispatch,
    }),
  }),
  CommonActions: {
    reset: jest.fn((params: any) => params),
  },
}));

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsWide = false;
  });

  it('renders "Settings" title', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('Settings')).toBeTruthy();
  });

  it('labels the dev onboarding buttons as buttons for screen readers', () => {
    const view = render(<SettingsScreen />);
    expect(view.getByRole('button', { name: 'Reset onboarding' })).toBeTruthy();
    expect(view.getByRole('button', { name: 'Reset onboarding checklist' })).toBeTruthy();
    expect(view.getByRole('button', { name: 'Open debug logs' })).toBeTruthy();
  });

  it('renders version number', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText(/Version 1\.0\.0/)).toBeTruthy();
  });

  it('renders navigation items and one Models hub entry', () => {
    const { getByText, queryByText } = render(<SettingsScreen />);
    expect(getByText('Models')).toBeTruthy();
    expect(queryByText('Model Settings')).toBeNull();
    expect(queryByText('Remote Servers')).toBeNull();
    expect(queryByText('Backup servers')).toBeNull();
    expect(queryByText('My models')).toBeNull();
    expect(getByText('Security')).toBeTruthy();
    expect(getByText('Device Information')).toBeTruthy();
    expect(getByText('Storage')).toBeTruthy();
  });

  it('does not render the removed Voice Transcription / Text to Speech rows', () => {
    const { queryByText } = render(<SettingsScreen />);
    expect(queryByText('Voice Transcription')).toBeNull();
    expect(queryByText('Text to Speech')).toBeNull();
    expect(queryByText('On-device speech to text')).toBeNull();
  });

  it('renders navigation item descriptions', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('Installed models, downloads, remote providers, backup and performance in one place')).toBeTruthy();
    expect(getByText('Passphrase and app lock')).toBeTruthy();
    expect(getByText('Hardware, compatibility, and features that are on other versions')).toBeTruthy();
    expect(getByText('Models and data usage')).toBeTruthy();
  });

  it('navigates to the Models hub when the Models row is pressed', () => {
    const { getByText } = render(<SettingsScreen />);
    fireEvent.press(getByText('Models'));
    expect(mockNavigate).toHaveBeenCalledWith('ModelHub');
  });

  it('navigates to each settings screen', () => {
    const { getByText } = render(<SettingsScreen />);

    fireEvent.press(getByText('Security'));
    expect(mockNavigate).toHaveBeenCalledWith('SecuritySettings');

    fireEvent.press(getByText('Device Information'));
    expect(mockNavigate).toHaveBeenCalledWith('DeviceInfo');

    fireEvent.press(getByText('Storage'));
    expect(mockNavigate).toHaveBeenCalledWith('StorageSettings');
  });

  it('renders theme selector with system/light/dark options', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('Appearance & AI style')).toBeTruthy();
  });

  it('calls setThemeMode when a labelled theme option is pressed', () => {
    const { getByLabelText } = render(<SettingsScreen />);
    const dark = getByLabelText('Theme: dark');
    expect(getByLabelText('Theme: match device').props.accessibilityState).toEqual({ selected: true });
    fireEvent.press(dark);
    expect(mockSetThemeMode).toHaveBeenCalledWith('dark');
  });

  it('renders about section text', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('About')).toBeTruthy();
    expect(getByText(/Version/)).toBeTruthy();
  });

  it('does not render the upstream Stay in the loop card', () => {
    const { queryByTestId } = render(<SettingsScreen />);
    expect(queryByTestId('follow-on-x')).toBeNull();
    expect(queryByTestId('join-slack')).toBeNull();
  });

  it('renders Reset Onboarding button in __DEV__ mode', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('Reset Onboarding')).toBeTruthy();
  });

  it('calls setOnboardingComplete and dispatches reset on Reset Onboarding press', () => {
    const { CommonActions } = require('@react-navigation/native');
    const { getByText } = render(<SettingsScreen />);
    fireEvent.press(getByText('Reset Onboarding'));

    expect(mockSetOnboardingComplete).toHaveBeenCalledWith(false);
    expect(CommonActions.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Onboarding' }],
    });
    expect(mockDispatch).toHaveBeenCalled();
  });

  it('groups settings into the new categories, keeps places out of primary rows and finds pages and settings by search', () => {
    const { getByTestId, queryByTestId, getAllByTestId, queryByText } = render(<SettingsScreen />);
    ['personalize', 'models', 'memory', 'tools', 'connections', 'privacy', 'data', 'notifications', 'accessibility', 'desktop', 'advanced']
      .forEach((id) => expect(getByTestId(`settings-cat-${id}`)).toBeTruthy());
    expect(queryByTestId('settings-cat-agents')).toBeNull();
    expect(queryByTestId('settings-cat-projects')).toBeNull();
    expect(queryByText('Agent directory')).toBeNull();
    expect(queryByText('Work center')).toBeNull();
    expect(queryByText('Projects')).toBeNull();
    fireEvent.changeText(getByTestId('settings-search'), 'temperature');
    expect(getByTestId('settings-results')).toBeTruthy();
    expect(queryByTestId('settings-cat-models')).toBeNull();
    fireEvent.press(getAllByTestId(/^settings-result-/)[0]);
    expect(mockNavigate).toHaveBeenCalled();
    fireEvent.changeText(getByTestId('settings-search'), 'agent directory');
    expect(getByTestId('settings-results')).toBeTruthy();
    fireEvent.press(getAllByTestId(/^settings-result-/)[0]);
    expect(mockNavigate).toHaveBeenCalledWith('AgentsTab');
    fireEvent.changeText(getByTestId('settings-search'), 'qqzzx');
    expect(getByTestId('settings-no-match')).toBeTruthy();
  });

  it('uses a two-pane category/detail layout on wide windows and lets the person select a category', () => {
    mockIsWide = true;
    const { getByTestId, queryByTestId, getByText, queryByText, getAllByTestId } = render(<SettingsScreen />);

    expect(getByTestId('settings-category-browser')).toBeTruthy();
    expect(getByTestId('settings-rail-personalize').props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId('settings-breadcrumb').props.children.join('')).toBe('Settings / Personalize');
    expect(queryByTestId('settings-cat-models')).toBeNull();
    expect(queryByText('Agent directory')).toBeNull();

    fireEvent.press(getByTestId('settings-rail-models'));
    expect(getByTestId('settings-rail-models').props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId('settings-breadcrumb').props.children.join('')).toBe('Settings / Models & Inference');
    expect(getByTestId('settings-cat-models')).toBeTruthy();
    expect(getByText('Models')).toBeTruthy();

    fireEvent.press(getByTestId('settings-rail-connections'));
    expect(getByTestId('settings-breadcrumb').props.children.join('')).toBe('Settings / Connections & Channels');
    expect(getByText('GitHub')).toBeTruthy();
    expect(getByText('Chat channels')).toBeTruthy();

    // Search takes precedence over the category panes in the wide layout.
    fireEvent.changeText(getByTestId('settings-search'), 'work center');
    expect(getByTestId('settings-results')).toBeTruthy();
    expect(queryByTestId('settings-breadcrumb')).toBeNull();
    fireEvent.press(getAllByTestId(/^settings-result-/)[0]);
    expect(mockNavigate).toHaveBeenCalledWith('WorkCenter');
  });

  it('opens the matching Appearance section when a single setting result is chosen', () => {
    const { getByTestId, getByLabelText } = render(<SettingsScreen />);
    fireEvent.changeText(getByTestId('settings-search'), 'light or dark');
    fireEvent.press(getByLabelText('Light or dark'));
    expect(mockNavigate).toHaveBeenCalledWith('Appearance', { section: 'colors' });
  });

  it('finds task-based model shortcuts and opens the right Models hub tab', () => {
    const { getByTestId, getByText } = render(<SettingsScreen />);
    fireEvent.changeText(getByTestId('settings-search'), 'use Ollama');
    fireEvent.press(getByText('Use Ollama or LM Studio'));
    expect(mockNavigate).toHaveBeenCalledWith('ModelHub', { tab: 'providers' });
    mockNavigate.mockClear();
    fireEvent.changeText(getByTestId('settings-search'), 'download model');
    fireEvent.press(getByText('Download or browse models'));
    expect(mockNavigate).toHaveBeenCalledWith('ModelHub', { tab: 'discover' });
    mockNavigate.mockClear();
    fireEvent.changeText(getByTestId('settings-search'), 'model settings');
    fireEvent.press(getByText('Advanced model and performance settings'));
    expect(mockNavigate).toHaveBeenCalledWith('ModelHub', { tab: 'performance' });
  });

  it('hides advanced categories on wide and narrow layouts and keeps the selected category valid', () => {
    mockIsWide = true;
    const { getByTestId, queryByTestId } = render(<SettingsScreen />);
    expect(getByTestId('settings-rail-advanced')).toBeTruthy();
    fireEvent.press(getByTestId('settings-rail-advanced'));
    expect(getByTestId('settings-rail-advanced').props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(getByTestId('settings-toggle-advanced'));
    expect(queryByTestId('settings-rail-advanced')).toBeNull();
    expect(queryByTestId('settings-rail-desktop')).toBeNull();
    expect(getByTestId('settings-rail-personalize').props.accessibilityState).toMatchObject({ selected: true });
  });
});
