/** The Windows app's chat-first layout: the chat list carries folded Tools, what is running and the other pages. */
import React from 'react';
import { Dimensions, Platform, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { WideNavLayout, openOnChat, resetOpenOnChat } from '../../../src/navigation/WideNavLayout';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { useSchedule } from '../../../src/schedule/store';
import { navigationRef } from '../../../src/utils/navigationRef';

const wide = (width: number) => jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });
const originalOS = Platform.OS;
const body = <WideNavLayout enabled={false}><Text>screen body</Text></WideNavLayout>;
const asWindows = () => { Platform.OS = 'web'; (globalThis as { atlasHost?: unknown }).atlasHost = {}; };

beforeEach(() => {
  useDesktopLayout.setState({ chatFirst: true, toolsOpen: false });
  useSchedule.setState({ tasks: [] } as never);
  resetOpenOnChat();
});
afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  jest.restoreAllMocks();
});

it('puts folded Tools and the other pages in the chat list, and unfolds the Tools on a click', () => {
  asWindows();
  wide(1400);
  const screen = render(<WideNavLayout enabled><Text>screen body</Text></WideNavLayout>);
  expect(screen.getByTestId('sidebar-tools')).toBeTruthy();
  expect(screen.getByTestId('sidebar-places')).toBeTruthy();
  expect(screen.queryByTestId('sidebar-place-chats')).toBeNull();
  expect(screen.getByTestId('sidebar-place-settings')).toBeTruthy();
  expect(screen.queryByTestId('sidebar-tool-watchers')).toBeNull();
  fireEvent.press(screen.getByTestId('sidebar-tools-toggle'));
  expect(screen.getByTestId('sidebar-tool-watchers')).toBeTruthy();
  expect(screen.getByTestId('sidebar-tool-schedule')).toBeTruthy();
});

it('says what is running only when something is', () => {
  asWindows();
  wide(1400);
  const screen = render(<WideNavLayout enabled><Text>screen body</Text></WideNavLayout>);
  expect(screen.queryByTestId('sidebar-activity')).toBeNull();
});

it('keeps the tab rail layout when chat first is off', () => {
  asWindows();
  wide(1400);
  useDesktopLayout.setState({ chatFirst: false });
  const screen = render(<WideNavLayout enabled><Text>screen body</Text></WideNavLayout>);
  expect(screen.getByTestId('side-rail')).toBeTruthy();
  expect(screen.queryByTestId('sidebar-tools')).toBeNull();
  expect(screen.queryByTestId('sidebar-places')).toBeNull();
  expect(render(body).getByText('screen body')).toBeTruthy();
});

it('opens on a chat once, and only from a starting tab page', () => {
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  const route = jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'HomeTab', key: 'h' } as never);
  const go = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
  openOnChat();
  openOnChat();
  expect(go).toHaveBeenCalledTimes(1);
  expect(go).toHaveBeenCalledWith('Chat');
  resetOpenOnChat();
  go.mockClear();
  route.mockReturnValue({ name: 'Share', key: 's' } as never);
  openOnChat();
  expect(go).not.toHaveBeenCalled();
});
