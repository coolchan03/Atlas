/** The real step planner and store scope must not execute tools the selected agent/chat has disabled. */
const mockAsk = jest.fn();
const mockExecuteTool = jest.fn();
jest.mock('../../../src/study/engine', () => ({ askModel: (...args: unknown[]) => mockAsk(...args) }));
jest.mock('../../../src/services/tools/handlers', () => ({ executeToolCall: (...args: unknown[]) => mockExecuteTool(...args) }));

import { useAgentStore } from '../../../src/stores/agentStore';
import { useAppStore } from '../../../src/stores/appStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { runStepsInChat } from '../../../src/services/stepChat';

const fakeModelPlan = (tool: string) => async (system: string) => system.startsWith('You break')
  ? JSON.stringify([{ title: 'Use the disabled tool', tool, args: {} }])
  : system.startsWith('Write the final') ? 'I could not run that tool.' : 'Reasoning only.';

describe('multi-step tool permissions across chat and project scopes', () => {
  beforeEach(() => {
    mockAsk.mockReset();
    mockExecuteTool.mockReset();
    useChatStore.setState({ conversations: [], activeConversationId: null });
    useAgentStore.setState({ agents: [{ id: 'no-tools', name: 'No tools', enabledTools: [] }] } as never);
    useProjectStore.setState({ projects: [{ id: 'work-project', name: 'Work', kind: 'work' }] } as never);
    useAppStore.getState().updateSettings({ enabledTools: ['calculator', 'search_knowledge_base', 'read_file'] } as never);
  });

  it('does not fall back to app defaults when the assigned agent has disabled all tools', async () => {
    const id = useChatStore.getState().createConversation('model', 'Restricted agent');
    useChatStore.setState((state) => ({ conversations: state.conversations.map((chat) => chat.id === id ? { ...chat, agentId: 'no-tools' } : chat) }));
    mockAsk.mockImplementation(fakeModelPlan('calculator'));

    await runStepsInChat(id, 'Calculate this');

    expect(mockAsk.mock.calls[0][0]).not.toContain('calculator');
    expect(mockExecuteTool).not.toHaveBeenCalled();
  });

  it('honors an empty chat-specific tool list inside a project instead of re-adding project defaults', async () => {
    const id = useChatStore.getState().createConversation('model', 'No tools in project', 'work-project');
    useChatStore.setState((state) => ({ conversations: state.conversations.map((chat) => chat.id === id ? { ...chat, enabledTools: [] } : chat) }));
    mockAsk.mockImplementation(fakeModelPlan('search_knowledge_base'));

    await runStepsInChat(id, 'Search the project');

    expect(mockAsk.mock.calls[0][0]).not.toContain('search_knowledge_base');
    expect(mockExecuteTool).not.toHaveBeenCalled();
  });
});
