/** Therapy stays inside the project of that kind: the weekly session card shows only when such a project exists, and its chat is filed there. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { WeeklySessionCard } from '../../../src/therapy/WeeklySessionCard';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useChatStore } from '../../../src/stores/chatStore';

const renderCard = () => render(<NavigationContainer><WeeklySessionCard /></NavigationContainer>);

beforeEach(() => {
  useProjectStore.setState({ projects: [] });
  useChatStore.setState({ conversations: [], activeConversationId: null });
});

it('shows nothing when there is no therapy project', () => {
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Garden', kind: 'general' }] as never });
  expect(renderCard().queryByTestId('weekly-session')).toBeNull();
});

it('shows the weekly session with a therapy project and files the new chat inside it', () => {
  useProjectStore.setState({ projects: [{ id: 'p9', name: 'Therapy', kind: 'therapy' }] as never });
  const screen = renderCard();
  expect(screen.getByTestId('weekly-session')).toBeTruthy();

  fireEvent.press(screen.getByTestId('weekly-session-start'));

  const chat = useChatStore.getState().conversations[0];
  expect(chat?.agentId).toBe('counselor');
  expect(chat?.projectId).toBe('p9');
});
