/** A held long paste whose save fails shows an inline warning and retry in the composer, without losing the text. */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ChatInput } from '../../src/components/ChatInput';

it('shows a warning and retry when the held paste cannot be saved, then sends the full text', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const multiSet = AsyncStorage.multiSet as jest.Mock;
  multiSet.mockRejectedValueOnce(new Error('disk full'));
  const onSend = jest.fn();
  const big = 'p'.repeat(200_000);

  const view = render(<ChatInput onSend={onSend} />);
  fireEvent.changeText(view.getByTestId('chat-input'), big);

  await waitFor(() => expect(view.getByTestId('long-paste-warning')).toBeTruthy());
  expect(view.getByTestId('long-paste-warning')).toHaveTextContent(/could not be saved on this device/);
  expect(view.getByTestId('long-paste-chip')).toBeTruthy();
  expect(view.getByTestId('long-paste-retry')).toBeTruthy();

  fireEvent.press(view.getByTestId('long-paste-retry'));
  await waitFor(() => expect(view.queryByTestId('long-paste-warning')).toBeNull());
  expect(view.getByTestId('long-paste-chip')).toBeTruthy();

  fireEvent.changeText(view.getByTestId('chat-input'), 'summarise this');
  fireEvent.press(view.getByTestId('send-button'));
  expect(onSend.mock.calls[0][0]).toBe(`${big}\n\nsummarise this`);
  alert.mockRestore();
});
