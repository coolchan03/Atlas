import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';

const actions = (overrides: Partial<OvernightActions> = {}): OvernightActions => ({
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 0),
  miniapp: jest.fn(async () => 'ok'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
  ...overrides,
});

beforeEach(() => {
  resetOvernightForTests();
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Bakery' } as never] });
  useChatStore.setState({
    conversations: [{
      id: 'chat-1', title: 'Bakery launch', modelId: 'local', messages: [], createdAt: '', updatedAt: '',
      isPrivate: false,
    } as never],
    activeConversationId: null,
  });
});

test('the builder adds an AI prompt task, a continue-chat step, and a social media schedule saved to a project', () => {
  const screen = render(<OvernightCard actions={actions()} />);

  expect(screen.getByTestId('overnight-prompt-add').props.accessibilityState?.disabled).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('overnight-prompt-name'), 'Weekly newsletter');
  fireEvent.changeText(screen.getByTestId('overnight-prompt-instructions'), 'Draft a short update for customers.');
  fireEvent.press(screen.getByTestId('overnight-prompt-add'));
  expect(screen.getByText('1. AI task: Weekly newsletter')).toBeTruthy();

  fireEvent.press(screen.getByTestId('overnight-chat-pick-chat-1'));
  fireEvent.changeText(screen.getByTestId('overnight-chat-instruction'), 'Continue with the launch checklist.');
  fireEvent.press(screen.getByTestId('overnight-chat-add'));
  expect(screen.getByText('2. Continue chat: Bakery launch')).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('overnight-social-name'), 'April plan');
  fireEvent.changeText(screen.getByTestId('overnight-social-brief'), 'Promote the spring menu');
  fireEvent.changeText(screen.getByTestId('overnight-social-platforms'), 'Instagram, Facebook');
  fireEvent.changeText(screen.getByTestId('overnight-social-weeks'), '2');
  fireEvent.press(screen.getByTestId('overnight-social-project-p1'));
  fireEvent.press(screen.getByTestId('overnight-social-add'));
  expect(screen.getByText('3. Social media schedule: April plan (project: Bakery)')).toBeTruthy();
});

test('a plan-level model load failure is shown once on the card and no step is marked failed', async () => {
  const prepare = jest.fn(async () => { throw new Error('Out of memory'); });
  const screen = render(<OvernightCard actions={actions({ prepare })} />);

  fireEvent.press(screen.getByTestId('overnight-add-briefing'));
  fireEvent.press(screen.getByTestId('overnight-start'));

  await waitFor(() => expect(screen.getByTestId('overnight-run-error')).toBeTruthy());
  expect(screen.getByTestId('overnight-run-error').props.children).toMatch(/text model could not be loaded/i);
  expect(screen.getByText("Today's briefing: Waiting")).toBeTruthy();
  expect(screen.queryByText("Today's briefing: Failed")).toBeNull();
  expect(prepare).toHaveBeenCalledTimes(1);
});
