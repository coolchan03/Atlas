/**
 * No screen is on its own: every route is either connected (a chat with a model, a team, a round table, related screens) or listed
 * as standing alone with a reason. From a screen, the person can start a chat with the right tools on.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { AREAS, STAND_ALONE, areaFor } from '../../src/connect/screenLinks';
import { AVAILABLE_TOOLS } from '../../src/services/tools/registry';
import { ToolsScreen } from '../../src/screens/ToolsScreen';
import { useAppStore } from '../../src/stores/appStore';

const source = (file: string) => readFileSync(join(__dirname, '../../src', file), 'utf8');
const routes = [
  ...[...source('navigation/AppNavigator.tsx').matchAll(/<(?:RootStack|Tab|[A-Za-z]+Stack)\.Screen\s+name="([A-Za-z]+)"/g)].map((m) => m[1]),
  ...[...(source('extraScreens.ts') + source('toolsLibrary/register.ts')).matchAll(/registerScreen\(\{\s*name:\s*'([A-Za-z]+)'/g)].map((m) => m[1]),
];

it('connects every screen, with tools and destinations that exist', () => {
  expect(routes.length).toBeGreaterThan(80);
  const tabs = ['HomeTab', 'ProjectsTab', 'ChatsTab', 'AgentsTab', 'ModelsTab', 'SettingsTab'];
  expect(routes.filter((r) => !areaFor(r) && !STAND_ALONE[r] && !tabs.includes(r))).toEqual([]);
  const tools = new Set(AVAILABLE_TOOLS.map((t) => t.id));
  for (const [, area] of AREAS) {
    expect(area.tools.filter((t) => !tools.has(t))).toEqual([]);
    expect(area.related.map(([name]) => name).filter((name) => !routes.includes(name))).toEqual([]);
  }
});

it('starts a chat from a screen with its tools on and the question ready', () => {
  const navigate = jest.fn();
  const view = render(
    <NavigationContext.Provider value={{ navigate, goBack: jest.fn() } as any}>
      <NavigationRouteContext.Provider value={{ key: 'k', name: 'MusicStudio' } as any}>
        <ScreenHeader title="Music studio" />
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>,
  );
  fireEvent.press(view.getByTestId('screen-connect'));
  fireEvent.press(view.getByTestId('connect-chat'));
  expect(navigate).toHaveBeenCalledWith('Chat', expect.objectContaining({ starter: 'Help me make something (Music studio): ', scopedTools: ['make_music', 'find_image', 'manage_document'] }));
});

it('starts a chat from a tool in the Tools list with that tool on', () => {
  useAppStore.getState().updateSettings({ safeMode: false, enabledTools: [] });
  const navigate = jest.fn();
  const view = render(
    <NavigationContext.Provider value={{ navigate, goBack: jest.fn(), isFocused: () => true, addListener: () => () => {} } as any}>
      <NavigationRouteContext.Provider value={{ key: 'k', name: 'Tools' } as any}>
        <ToolsScreen />
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>,
  );
  fireEvent.press(view.getByTestId('tools-individual-toggle'));
  fireEvent.press(view.getByTestId('tool-chat-calculator'));
  expect(navigate).toHaveBeenCalledWith('Chat', expect.objectContaining({ scopedTools: ['calculator'] }));
});

it('offers only screens this version has', () => {
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  try {
    const view = render(
      <NavigationContext.Provider value={{ navigate: jest.fn(), goBack: jest.fn() } as any}>
        <NavigationRouteContext.Provider value={{ key: 'k', name: 'Compass' } as any}>
          <ScreenHeader title="Compass" />
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
    fireEvent.press(view.getByTestId('screen-connect'));
    expect(view.getByTestId('connect-Trip')).toBeTruthy();
    expect(view.queryByTestId('connect-StormWatch')).toBeNull();
    expect(view.queryByTestId('connect-Emergency')).toBeNull();
  } finally {
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
  }
});
