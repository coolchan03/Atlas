/** Pasting more than the box holds keeps the first part and tells the person the end was cut. */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ChatInput } from '../../src/components/ChatInput';

it('cuts a huge paste and says so', () => {
  const view = render(<ChatInput onSend={jest.fn()} />);
  fireEvent.changeText(view.getByTestId('chat-input'), 'a'.repeat(200_000));
  expect(view.getByTestId('chat-input').props.value.length).toBe(150_000);
  expect(view.getByText('Message cut short')).toBeTruthy();
});
