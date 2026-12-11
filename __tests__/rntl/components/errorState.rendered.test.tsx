/** An error state says what went wrong and offers a try-again button that runs the retry. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ErrorState } from '../../../src/components/ErrorState';

it('shows the message and runs the retry when the person presses Try again', () => {
  const retry = jest.fn();
  const { getByText, getByRole } = render(<ErrorState message="Could not reach the computer." retry={{ onPress: retry }} />);
  expect(getByText('Could not reach the computer.')).toBeTruthy();
  fireEvent.press(getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledTimes(1);
});

it('shows no button when there is nothing to retry', () => {
  const { queryByRole, getByText } = render(<ErrorState message="The file is too large." />);
  expect(getByText('The file is too large.')).toBeTruthy();
  expect(queryByRole('button')).toBeNull();
});
