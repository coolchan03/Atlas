/**
 * Typing "/" offers tools and skills in one list. Each chip shows an icon for its kind, and a tap fills in the command.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { useChatStore } from '../../../src/stores/chatStore';
import { useSkills } from '../../../src/skills/skillsStore';

beforeEach(() => {
  useSkills.setState({ skills: [
    { name: 'debug-code', description: 'Find a bug in code.', body: 'Read the error first.', userInvocable: true, needs: [], enabled: true, addedAt: 1 } as any,
  ] });
  useChatStore.setState({
    conversations: [{ id: 'slash-chat', agentId: null, messages: [] }],
    activeConversationId: 'slash-chat',
  } as any);
});

it('offers a matching tool and fills in its slash command when tapped', () => {
  const box = render(<ChatInput onSend={jest.fn()} conversationId="slash-chat" />);
  fireEvent.changeText(box.getByTestId('chat-input'), '/cal');
  const chip = box.getByTestId('tool-suggestion-calculator');
  expect(chip).toBeTruthy();
  expect(box.getByLabelText('Use tool calculator')).toBeTruthy();
  fireEvent.press(chip);
  expect(box.getByTestId('chat-input').props.value).toBe('/calculator ');
});

it('offers a matching skill with its own kind label', () => {
  const box = render(<ChatInput onSend={jest.fn()} conversationId="slash-chat" />);
  fireEvent.changeText(box.getByTestId('chat-input'), '/deb');
  const chip = box.getByTestId('skill-suggestion-debug-code');
  expect(chip).toBeTruthy();
  expect(box.getByLabelText('Use skill debug-code')).toBeTruthy();
  expect(box.queryByTestId('tool-suggestion-debug_code')).toBeNull();
  fireEvent.press(chip);
  expect(box.getByTestId('chat-input').props.value).toBe('/debug-code ');
});
