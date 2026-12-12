/** A huge paste is held in a chip outside the text box and goes out whole, in front of anything typed after it. */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ChatInput } from '../../src/components/ChatInput';

it('holds a huge paste as a chip and sends it with what was typed', () => {
  const onSend = jest.fn();
  const view = render(<ChatInput onSend={onSend} />);
  fireEvent.changeText(view.getByTestId('chat-input'), 'a'.repeat(200_000));
  expect(view.getByTestId('chat-input').props.value).toBe('');
  expect(view.getByText(/Pasted text, 200,000 characters/)).toBeTruthy();
  fireEvent.changeText(view.getByTestId('chat-input'), 'summarise this');
  fireEvent.press(view.getByTestId('send-button'));
  expect(onSend.mock.calls[0][0]).toBe(`${'a'.repeat(200_000)}\n\nsummarise this`);
});

it('lets the chip be removed', () => {
  const view = render(<ChatInput onSend={jest.fn()} />);
  fireEvent.changeText(view.getByTestId('chat-input'), 'b'.repeat(30_000));
  fireEvent.press(view.getByTestId('long-paste-remove'));
  expect(view.queryByTestId('long-paste-chip')).toBeNull();
});
