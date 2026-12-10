/**
 * On a wide layout the side rail's Coding mode entry opens the chat, where the composer's Coding button starts a task.
 */
import React from 'react';
import { Dimensions, Text } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { WideNavLayout } from '../../../src/navigation/WideNavLayout';
import { navigationRef } from '../../../src/utils/navigationRef';

jest.mock('../../../src/utils/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() },
}));

it('opens the chat from the side rail Coding mode entry on a wide layout', () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1024, height: 768, scale: 1, fontScale: 1 });
  const screen = render(
    <WideNavLayout enabled>
      <Text>screen body</Text>
    </WideNavLayout>,
  );

  expect(screen.getByText('screen body')).toBeTruthy();
  fireEvent.press(screen.getByTestId('side-rail-coding'));
  expect(navigationRef.navigate).toHaveBeenCalledWith('Chat');
});
