/** The Chat route must show the team screen for a team chat even when the route has no conversationId. */
import React from 'react';
import { render } from '@testing-library/react-native';

let mockParams: { conversationId?: string; starter?: string } | undefined;
let mockState: {
  chat: { conversations: Array<{ id: string; teamId?: string; pinVerifier?: string }>; activeConversationId: string | null };
  teams: { teams: Array<{ id: string; name: string }> };
} = { chat: { conversations: [], activeConversationId: null }, teams: { teams: [] } };

jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../src/stores/chatStore', () => ({
  useChatStore: (select: (state: typeof mockState.chat) => unknown) => select(mockState.chat),
}));
jest.mock('../../../src/teams/store', () => ({
  useTeamStore: (select: (state: typeof mockState.teams) => unknown) => select(mockState.teams),
}));
jest.mock('../../../src/screens/ChatScreen', () => {
  const R = require('react');
  const { Text } = require('react-native');
  return { ChatScreen: () => R.createElement(Text, { testID: 'solo-chat' }, 'Solo chat') };
});
jest.mock('../../../src/screens/TeamChatScreen', () => {
  const R = require('react');
  const { Text } = require('react-native');
  return {
    TeamChatScreen: (props: { conversationId: string; starter?: string }) =>
      R.createElement(Text, { testID: `team-chat-${props.conversationId}` }, props.starter ?? 'Team chat'),
  };
});

function renderRoute() {
  const { ChatScreen } = require('../../../src/screens/ChatRoute');
  return render(React.createElement(ChatScreen));
}

describe('Chat route team chat selection', () => {
  beforeEach(() => {
    mockParams = undefined;
    mockState = {
      chat: { conversations: [{ id: 'team-chat-1', teamId: 'team-1' }], activeConversationId: 'team-chat-1' },
      teams: { teams: [{ id: 'team-1', name: 'Round table' }] },
    };
  });

  it('uses the active team chat when the route has no conversationId', () => {
    const view = renderRoute();
    expect(view.getByTestId('team-chat-team-chat-1')).toHaveTextContent('Team chat');
    expect(view.queryByTestId('solo-chat')).toBeNull();
  });

  it('uses the route conversation when one is given', () => {
    mockParams = { conversationId: 'team-chat-1', starter: 'Draft a plan' };
    mockState.chat.conversations.push({ id: 'ordinary-chat' });
    mockState.chat.activeConversationId = 'ordinary-chat';
    const view = renderRoute();
    expect(view.getByTestId('team-chat-team-chat-1')).toHaveTextContent('Draft a plan');
  });

  it('falls back to the solo chat for a locked team chat or an ordinary chat', () => {
    mockState.chat.conversations = [{ id: 'locked-team-chat', teamId: 'team-1', pinVerifier: 'v1' }];
    mockState.chat.activeConversationId = 'locked-team-chat';
    expect(renderRoute().getByTestId('solo-chat')).toBeTruthy();

    mockState.chat.conversations = [{ id: 'ordinary-chat' }];
    mockState.chat.activeConversationId = 'ordinary-chat';
    expect(renderRoute().getByTestId('solo-chat')).toBeTruthy();
  });
});
