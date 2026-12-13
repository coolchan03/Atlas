/** On a wide tablet there is one navigation (the tab rail). The Windows app also gets a chat list on the left of a wide window. */
import React from 'react';
import { Dimensions, Platform, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { WideNavLayout } from '../../../src/navigation/WideNavLayout';
import { useChatStore } from '../../../src/stores/chatStore';

const wide = (width: number) => jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });
const originalOS = Platform.OS;

afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});

const body = <WideNavLayout enabled><Text>screen body</Text></WideNavLayout>;

it('shows the screen on a wide tablet without a second side rail', () => {
  wide(1024);
  const screen = render(body);
  expect(screen.getByText('screen body')).toBeTruthy();
  expect(screen.queryByTestId('side-rail')).toBeNull();
});

it('shows the chat list beside the screen in the Windows app on a wide window', () => {
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  useChatStore.setState({ conversations: [{ id: 'c1', title: 'Trip plan', messages: [], modelId: 'm', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] as never });
  wide(1400);
  const screen = render(body);
  expect(screen.getByTestId('side-rail')).toBeTruthy();
  expect(screen.getByText('Trip plan')).toBeTruthy();
  expect(screen.getByText('screen body')).toBeTruthy();
});

it('keeps the chat list away from a narrow Windows window and from the plain web build', () => {
  Platform.OS = 'web';
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  wide(900);
  expect(render(body).queryByTestId('side-rail')).toBeNull();

  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  wide(1400);
  expect(render(body).queryByTestId('side-rail')).toBeNull();
});
