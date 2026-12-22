/** Home's mode card: one place that starts a Chat, an Agent mode chat or a Coding chat, each with a plain hint. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ChatModeCard } from '../../../src/screens/HomeScreen/ChatModeCard';
import { agentModeSummary } from '../../../src/assistant/agentModeCopy';
import { codingModeSummary } from '../../../src/coding/codingModeCopy';

describe('ChatModeCard', () => {
  it('lists Chat, Agent mode and Coding with plain hints and calls each starter', () => {
    const onChat = jest.fn();
    const onAgent = jest.fn();
    const onCoding = jest.fn();
    const { getByText, getByTestId, getByLabelText } = render(<ChatModeCard onChat={onChat} onAgent={onAgent} onCoding={onCoding} />);
    expect(getByText('Start a chat')).toBeTruthy();
    expect(getByText('Chat')).toBeTruthy();
    expect(getByText('Agent mode')).toBeTruthy();
    expect(getByText('Coding')).toBeTruthy();
    expect(getByText(agentModeSummary())).toBeTruthy();
    expect(getByText(codingModeSummary())).toBeTruthy();
    expect(getByLabelText(`Agent mode. ${agentModeSummary()}`)).toBeTruthy();
    fireEvent.press(getByTestId('new-chat-button'));
    expect(onChat).toHaveBeenCalledTimes(1);
    fireEvent.press(getByTestId('home-agent-mode'));
    expect(onAgent).toHaveBeenCalledTimes(1);
    fireEvent.press(getByTestId('home-coding-mode'));
    expect(onCoding).toHaveBeenCalledTimes(1);
  });
});
