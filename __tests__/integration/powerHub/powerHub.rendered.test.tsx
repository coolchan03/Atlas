/** Power hub: every new feature panel is reachable, honest about missing live services, and local data saves. */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => false, getParent: () => ({ navigate: jest.fn() }) }),
  useRoute: () => ({ params: {} }),
}));

import { PowerHubScreen } from '../../../src/screens/PowerHubScreen';
import { screenRequirement } from '../../../src/platform/screenManifest';
import { APP_UTILITIES } from '../../../src/toolsLibrary/appUtilities';
import { searchSettings, settingsPageTitle } from '../../../src/settings/settingsCategories';
import { areaFor } from '../../../src/connect/screenLinks';
import { SHARED_SPACE_STORAGE_KEY } from '../../../src/collaboration/sharedSpaceService';

const root = path.join(__dirname, '../../../src');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

beforeEach(async () => {
  await AsyncStorage.clear();
});

it('renders all eight feature panels in one reachable hub with honest empty states', async () => {
  const view = render(<PowerHubScreen />);
  expect(view.getByTestId('power-hub')).toBeTruthy();

  expect(view.getByTestId('swarm-panel')).toBeTruthy();
  expect(view.getByTestId('swarm-status')).toHaveTextContent(/Idle/);
  expect(view.getByTestId('swarm-progress')).toHaveTextContent(/0\/1 tasks/);
  expect(view.getByText('No task scheduled')).toBeTruthy();

  fireEvent.press(view.getByTestId('power-hub-tab-integrations'));
  expect(view.getByTestId('integration-hub-panel')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('plugin-empty')).toBeTruthy());
  expect(view.getByTestId('marketplace-empty')).toBeTruthy();
  expect(view.getByTestId('integration-summary-line')).toHaveTextContent(/0 added/);

  fireEvent.press(view.getByTestId('power-hub-tab-channels'));
  expect(view.getByTestId('connector-catalog-panel')).toBeTruthy();
  expect(view.getByTestId('channel-status-slack')).toHaveTextContent('Not connected');
  expect(view.getByTestId('connector-status-google')).toHaveTextContent('Not connected');

  fireEvent.press(view.getByTestId('power-hub-tab-coding'));
  expect(view.getByTestId('coding-parity-panel')).toBeTruthy();
  expect(view.getByTestId('coding-parity-worktrees-empty')).toBeTruthy();
  expect(view.getByTestId('coding-parity-runs-empty')).toBeTruthy();
  expect(view.getByTestId('coding-parity-security-empty')).toBeTruthy();

  fireEvent.press(view.getByTestId('power-hub-tab-deliverables'));
  expect(view.getByTestId('artifact-title')).toBeTruthy();
  expect(view.getByTestId('artifact-save')).toBeTruthy();

  fireEvent.press(view.getByTestId('power-hub-tab-memory'));
  await waitFor(() => expect(view.getByTestId('memory-empty')).toBeTruthy());

  fireEvent.press(view.getByTestId('power-hub-tab-spaces'));
  await waitFor(() => expect(view.getByTestId('shared-space-panel')).toBeTruthy());
  expect(view.getByTestId('shared-space-empty')).toBeTruthy();

  fireEvent.press(view.getByTestId('power-hub-tab-trust'));
  expect(view.getByTestId('trust-center')).toBeTruthy();
  expect(view.getByTestId('trust-performance-empty')).toBeTruthy();
  expect(view.getByTestId('trust-evidence-android')).toHaveTextContent(/not-run/);
});

it('saves a new shared space on this device', async () => {
  const view = render(<PowerHubScreen />);
  fireEvent.press(view.getByTestId('power-hub-tab-spaces'));
  await waitFor(() => expect(view.getByTestId('shared-space-panel')).toBeTruthy());
  fireEvent.changeText(view.getByTestId('shared-space-name-input'), 'Field team');
  fireEvent.press(view.getByTestId('shared-space-create'));
  await waitFor(() => expect(view.getByTestId('shared-space-active')).toBeTruthy());
  await waitFor(async () => {
    const raw = await AsyncStorage.getItem(SHARED_SPACE_STORAGE_KEY);
    expect(raw).toContain('Field team');
  });
});

it('registers the hub in navigation, screen manifest, search, tools and screen links', () => {
  expect(screenRequirement('PowerHub')).toBeDefined();
  expect(screenRequirement('PowerHub')?.operations).toEqual([]);
  expect(APP_UTILITIES.some((item) => item.route === 'PowerHub')).toBe(true);
  expect(areaFor('PowerHub')).toBeDefined();
  expect(searchSettings('swarm', [], settingsPageTitle).pages.some((page) => page.screen === 'PowerHub')).toBe(true);
  expect(read('navigation/types.ts')).toContain('PowerHub:');
  expect(read('extraScreens.ts')).toMatch(/registerScreen\(\{ name: 'PowerHub', component: PowerHubScreen \}\)/);
  expect(read('navigation/AppNavigator.tsx')).not.toContain('name="PowerHub"');
});
