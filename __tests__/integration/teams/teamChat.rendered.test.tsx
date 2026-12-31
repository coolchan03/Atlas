/** From a project: pick a team, get a chat with it, ask, and the members' answers land in that chat. */
import { requireRTL } from '../../harness/nativeBoundary';
import { setupChatScreen } from '../../harness/chatHarness';

// The real route hook, so the pane's own route reaches the chat (the shared setup ignores route params).
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

it('opens a team chat in a project and files the team answer there', async () => {
  const h = await setupChatScreen({ engine: 'llama' });
  const React = require('react');
  const { render, fireEvent, act, waitFor } = requireRTL();
  const { openTeamChat, teamForPreset } = require('../../../src/teams/teamChat');
  const { TeamChatScreen } = require('../../../src/screens/TeamChatScreen');
  const { useTeamStore } = require('../../../src/teams/store');

  const teamId = teamForPreset('business-round-table', 'p1');
  const opened = openTeamChat(teamId, 'p1');
  const team = useTeamStore.getState().teams.find((t: any) => t.id === teamId);
  h.boundary.llama!.scriptCompletion({ text: 'Start with one monthly package.' });
  const view = render(React.createElement(TeamChatScreen, { conversationId: opened.id, team }));

  fireEvent.changeText(view.getByTestId('team-chat-input'), 'Should we offer monthly packages?');
  await act(async () => { fireEvent.press(view.getByTestId('team-chat-send')); });
  await waitFor(() => expect(view.queryByTestId('team-chat-working')).toBeNull(), { timeout: 30000 });

  expect(view.getByText('Should we offer monthly packages?')).toBeTruthy();
  expect(view.queryByTestId('team-chat-error')).toBeNull();
  expect(view.getAllByText(/Start with one monthly package\./).length).toBeGreaterThan(0);
  const chat = h.useChatStore.getState().conversations.find((c: any) => c.id === opened.id);
  expect(chat).toMatchObject({ teamId, projectId: 'p1' });
  view.unmount();

  // Reopened beside the chat list on a wide screen, it is still the team's chat.
  const { ChatsSplitPane } = require('../../../src/screens/ChatsSplitPane');
  const beside = render(React.createElement(ChatsSplitPane, { pane: { conversationId: opened.id }, onClose: () => {} }));
  expect(beside.getByTestId('team-chat-input')).toBeTruthy();
}, 60000);
