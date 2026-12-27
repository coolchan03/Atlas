/** Agents gallery: portraits, filters, view toggle, favorites and actions (blueprint addendum C01, U03). */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockGo = jest.fn();
const mockGoTab = jest.fn();
const mockStartAgentChat = jest.fn((..._args: unknown[]) => 'new-chat');
jest.mock('../../../src/shell/destinations', () => ({
  ...jest.requireActual('../../../src/shell/destinations'),
  go: (...args: unknown[]) => mockGo(...args),
  goTab: (...args: unknown[]) => mockGoTab(...args),
  openEmergency: jest.fn(),
}));
jest.mock('../../../src/chats/startAgentChat', () => ({
  startAgentChat: (...args: unknown[]) => mockStartAgentChat(...args),
}));

beforeEach(() => {
  installNativeBoundary({ fs: true });
  mockGo.mockClear();
  mockGoTab.mockClear();
  mockStartAgentChat.mockClear();
});

it('shows agent portraits and lets the person filter, favor, switch view and act on an agent', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { useAgentStore } = require('../../../src/stores/agentStore');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useRemoteServerStore } = require('../../../src/stores/remoteServerStore');
  const { AgentsScreen } = require('../../../src/shell/AgentsScreen');
  useAgentStore.setState((state: any) => ({
    activeAgentId: null,
    agents: state.agents.map((agent: any) => ({ ...agent, favorite: false })),
  }));
  useRemoteServerStore.setState({ activeServerId: null, activeRemoteTextModelId: null });
  useAppStore.setState({ activeModelId: 'test-model' });
  useChatStore.setState({ conversations: [], activeConversationId: null });
  const view = rtl.render(React.createElement(AgentsScreen));
  expect(view.getByTestId('agents-screen')).toBeTruthy();
  expect(view.getByTestId('atlas-portrait')).toBeTruthy();
  expect(view.getByTestId('agent-portrait-coder')).toBeTruthy();
  expect(view.getByTestId('agent-portrait-phone-assistant')).toBeTruthy();
  const agentsSection = view.getByTestId('agents-section-agents');
  expect(rtl.within(agentsSection).getByTestId('agent-card-phone-assistant')).toBeTruthy(); // Shelly
  expect(rtl.within(agentsSection).getByTestId('agent-card-security-reviewer')).toBeTruthy(); // Cody
  const coder = useAgentStore.getState().agents.find((agent: any) => agent.id === 'coder');
  expect(view.queryByText(coder.systemPrompt)).toBeNull();

  rtl.fireEvent.press(view.getByTestId('agent-filter-pals'));
  expect(view.queryByTestId('agent-card-coder')).toBeNull();
  expect(view.getByTestId('agent-card-friend')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('agent-filter-all'));

  rtl.fireEvent.press(view.getByTestId('agent-favorite-coder'));
  expect(useAgentStore.getState().agents.find((agent: any) => agent.id === 'coder')?.favorite).toBe(true);
  rtl.fireEvent.press(view.getByTestId('agent-filter-favorites'));
  expect(view.getByTestId('agent-card-coder')).toBeTruthy();
  expect(view.queryByTestId('agent-card-friend')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('agent-filter-all'));

  rtl.fireEvent.press(view.getByTestId('agent-view-compact'));
  expect(view.getByTestId('agent-view-compact').props.accessibilityState).toEqual({ selected: true });
  expect(view.getByTestId('agent-card-coder')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('agent-active-coder'));
  expect(useAgentStore.getState().activeAgentId).toBe('coder');
  rtl.fireEvent.press(view.getByTestId('agent-chat-coder'));
  const chatCall = mockGo.mock.calls.find(([screen]: [string]) => screen === 'Chat');
  expect(chatCall?.[1]?.conversationId).toEqual(expect.any(String));
  expect(useChatStore.getState().conversations.find((c: any) => c.id === chatCall?.[1]?.conversationId)?.agentId).toBe('coder');
  const taskChatId = useChatStore.getState().createConversation('test-model', 'Task chat');
  mockStartAgentChat.mockImplementationOnce((...args: unknown[]) => {
    useChatStore.getState().setConversationAgent(taskChatId, args[2] as string);
    return taskChatId;
  });
  rtl.fireEvent.press(view.getByTestId('agent-give-task-coder'));
  expect(mockStartAgentChat).toHaveBeenCalledWith(undefined, undefined, 'coder');
  expect(useChatStore.getState().conversations.find((c: any) => c.id === taskChatId)?.agentId).toBe('coder');
  expect(mockGo).toHaveBeenCalledWith('Chat', { conversationId: taskChatId });
  rtl.fireEvent.press(view.getByTestId('agent-team-coder'));
  expect(mockGo).toHaveBeenCalledWith('Teams', { agentId: 'coder' });
  rtl.fireEvent.press(view.getByTestId('agent-open-coder'));
  expect(mockGo).toHaveBeenCalledWith('AgentEdit', { agentId: 'coder' });

  rtl.fireEvent.changeText(view.getByTestId('agent-search'), 'qqzzx');
  expect(view.getByTestId('agents-no-match')).toBeTruthy();
  view.unmount();
});

it('shows an empty-filter message when a filter has no agents', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { useAgentStore } = require('../../../src/stores/agentStore');
  const { AgentsScreen } = require('../../../src/shell/AgentsScreen');
  useAgentStore.setState((state: any) => ({ agents: state.agents.map((agent: any) => ({ ...agent, favorite: false })) }));
  const view = rtl.render(React.createElement(AgentsScreen));
  rtl.fireEvent.press(view.getByTestId('agent-filter-favorites'));
  expect(view.getByTestId('agents-filter-empty')).toBeTruthy();
  view.unmount();
});
