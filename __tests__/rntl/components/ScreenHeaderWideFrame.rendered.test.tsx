/**
 * On the desktop frame the tab bar already shows the screen's title, so the screen's own header does not repeat it.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { ScreenHeader } from '../../../src/components/ScreenHeader';
import { WideFrameContext } from '../../../src/components/WideFrameContext';

it('shows the title and back arrow on a phone', () => {
  render(<ScreenHeader title="Journal" />);
  expect(screen.getByText('Journal')).toBeTruthy();
  expect(screen.getByLabelText('Back')).toBeTruthy();
});

it('drops the repeated title and back arrow inside the desktop frame, and keeps its controls', () => {
  render(
    <WideFrameContext.Provider value>
      <ScreenHeader title="Journal" right={<Text>Refresh</Text>} />
    </WideFrameContext.Provider>,
  );
  expect(screen.queryByText('Journal')).toBeNull();
  expect(screen.queryByLabelText('Back')).toBeNull();
  expect(screen.getByText('Refresh')).toBeTruthy();
});
