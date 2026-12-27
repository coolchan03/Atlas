/** Starting an agent chat attaches the chosen agent to the new conversation itself. */
import { startAgentChat } from '../../../src/chats/startAgentChat';
import { useChatStore } from '../../../src/stores/chatStore';
import { useAppStore } from '../../../src/stores/appStore';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';

beforeEach(() => {
  useChatStore.setState({ conversations: [], activeConversationId: null } as never);
  useAppStore.setState({ activeModelId: 'm1' });
  useRemoteServerStore.setState({ activeServerId: null, activeRemoteTextModelId: null, discoveredModels: {} } as never);
});

it('sets the chosen agent on the new agent chat', () => {
  const id = startAgentChat(undefined, undefined, 'coder');
  const made = useChatStore.getState().conversations.find((conversation) => conversation.id === id);
  expect(made?.kind).toBe('agent');
  expect(made?.agentMode).toBe(true);
  expect(made?.agentId).toBe('coder');
  expect(useChatStore.getState().activeConversationId).toBe(id);
});

it('returns null with no model, even when an agent is given', () => {
  useAppStore.setState({ activeModelId: null });
  expect(startAgentChat(undefined, undefined, 'coder')).toBeNull();
});
