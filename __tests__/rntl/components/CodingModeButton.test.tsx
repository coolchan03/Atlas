import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { CodingModeButton } from '../../../src/components/ChatInput/CodingModeButton';

it('shows a Coding button that starts a task only when the composer has text', () => {
  const onPress = jest.fn();
  const idle = render(<CodingModeButton canSend={false} onPress={onPress} />);
  expect(idle.getByText('Coding')).toBeTruthy();
  fireEvent.press(idle.getByTestId('coding-mode-button'));
  expect(onPress).not.toHaveBeenCalled();

  const ready = render(<CodingModeButton canSend onPress={onPress} />);
  fireEvent.press(ready.getByTestId('coding-mode-button'));
  expect(onPress).toHaveBeenCalledTimes(1);
});
