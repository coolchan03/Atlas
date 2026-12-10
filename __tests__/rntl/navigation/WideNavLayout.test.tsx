/** On a wide layout there is one navigation (the tab rail). The wrapper shows the screen at full width and adds no second rail. */
import React from 'react';
import { Dimensions, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { WideNavLayout } from '../../../src/navigation/WideNavLayout';

it('shows the screen on a wide layout without a second side rail', () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1024, height: 768, scale: 1, fontScale: 1 });
  const screen = render(
    <WideNavLayout enabled>
      <Text>screen body</Text>
    </WideNavLayout>,
  );

  expect(screen.getByText('screen body')).toBeTruthy();
  expect(screen.queryByTestId('side-rail-coding')).toBeNull();
});
