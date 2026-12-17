/**
 * Typing "/" in a chat offers the skills that chat can use: a Coding project's chat is offered its library skills
 * without the person installing them, and a chat outside the project is not.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useSkills } from '../../../src/skills/skillsStore';

beforeEach(() => {
  useSkills.setState({ skills: [] });
  const project = useProjectStore.getState().createProject({ name: 'App', description: '', systemPrompt: '', kind: 'coding' });
  useChatStore.setState({ conversations: [
    { id: 'in-project', agentId: null, projectId: project.id, messages: [] },
    { id: 'plain', agentId: null, messages: [] },
  ], activeConversationId: 'in-project' } as any);
});

it('offers a Coding project\'s own skills when the person types a slash', () => {
  const box = render(<ChatInput onSend={jest.fn()} conversationId="in-project" />);
  fireEvent.changeText(box.getByTestId('chat-input'), '/deb');
  expect(box.getByTestId('skill-suggestion-debug-code')).toBeTruthy();
});

it('does not offer them in a chat outside the project', () => {
  const box = render(<ChatInput onSend={jest.fn()} conversationId="plain" />);
  fireEvent.changeText(box.getByTestId('chat-input'), '/deb');
  expect(box.queryByTestId('skill-suggestion-debug-code')).toBeNull();
});
