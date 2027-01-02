/** Studio hub: only the three working local tools (artifact editor, Memory hub, shared spaces) are shown, with no placeholder-only tabs. */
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

import { PowerHubScreen, powerHubTabs } from '../../../src/screens/PowerHubScreen';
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

it('shows only the working local tabs and opens on the artifact editor', async () => {
  const view = render(<PowerHubScreen />);
  expect(view.getByTestId('power-hub')).toBeTruthy();
  expect(view.getByText('Studio & team hub')).toBeTruthy();
  expect(powerHubTabs().map((tab) => tab.id)).toEqual(['deliverables', 'spaces', 'memory']);
  // Tabs that only showed "not configured" placeholder text are gone.
  for (const id of ['swarm', 'integrations', 'channels', 'coding', 'trust']) {
    expect(view.queryByTestId(`power-hub-tab-${id}`)).toBeNull();
  }
  expect(view.queryByText('No task scheduled')).toBeNull();

  // Default tab: the artifact editor, with real edit and save controls.
  expect(view.getByTestId('artifact-title')).toBeTruthy();
  expect(view.getByTestId('artifact-add-block')).toBeTruthy();
  expect(view.getByTestId('artifact-save')).toBeTruthy();

  fireEvent.press(view.getByTestId('power-hub-tab-memory'));
  await waitFor(() => expect(view.getByTestId('memory-empty')).toBeTruthy());
  expect(view.getByTestId('memory-add')).toBeTruthy();
  expect(view.getByTestId('memory-export')).toBeTruthy();

  fireEvent.press(view.getByTestId('power-hub-tab-spaces'));
  await waitFor(() => expect(view.getByTestId('shared-space-panel')).toBeTruthy());
  expect(view.getByTestId('shared-space-create')).toBeTruthy();
  expect(view.getByTestId('shared-space-empty')).toBeTruthy();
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

it('registers the hub in navigation, screen manifest, search, tools and screen links with its working description', () => {
  expect(screenRequirement('PowerHub')).toBeDefined();
  expect(screenRequirement('PowerHub')?.operations).toEqual([]);
  const utility = APP_UTILITIES.find((item) => item.route === 'PowerHub');
  expect(utility?.title).toBe('Studio & team hub');
  expect(utility?.description).not.toMatch(/swarm|trust/i);
  expect(areaFor('PowerHub')?.ask).toMatch(/document/i);
  expect(searchSettings('studio', [], settingsPageTitle).pages.some((page) => page.screen === 'PowerHub' && page.title === 'Studio & team hub')).toBe(true);
  expect(searchSettings('shared spaces', [], settingsPageTitle).pages.some((page) => page.screen === 'PowerHub')).toBe(true);
  expect(searchSettings('swarm', [], settingsPageTitle).pages.some((page) => page.screen === 'PowerHub')).toBe(false);
  expect(read('navigation/types.ts')).toContain('PowerHub:');
  expect(read('extraScreens.ts')).toMatch(/registerScreen\(\{ name: 'PowerHub', component: PowerHubScreen \}\)/);
  expect(read('navigation/AppNavigator.tsx')).not.toContain('name="PowerHub"');
});
