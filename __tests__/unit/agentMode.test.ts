/** Agent mode gives the chat its platform's tools: the computer set on Windows, only the websites and web tools on Android. */
import { AGENT_MODE_TOOL_IDS, toolsForConversation } from '../../src/services/tools/chatTools';
import { agentModeToolsFor, agentModeSummary, agentModeIsWebOnly } from '../../src/assistant/agentModeCopy';
import { useChatStore } from '../../src/stores/chatStore';
import { useAppStore } from '../../src/stores/appStore';
import { startAgentChat } from '../../src/chats/startAgentChat';

describe('agent mode', () => {
  it('keeps Agent mode to websites and web tools on Android and the web, and gives Windows the computer tools', () => {
    expect(agentModeIsWebOnly('android', 'android')).toBe(true);
    expect(agentModeIsWebOnly('windows', 'android')).toBe(false);
    const android = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android', 'android');
    expect(android).toEqual(expect.arrayContaining(['browse_open', 'web_search', 'read_url', 'deep_research']));
    expect(android).not.toContain('screen_look');
    expect(android).not.toContain('run_shell');
    expect(android).not.toContain('open_in_vscode');
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'windows', 'android')).toContain('screen_look');
    expect(agentModeSummary('android')).not.toMatch(/computer|desktop|PowerShell/i);
    expect(agentModeSummary('windows')).toContain('computer');
    expect(agentModeToolsFor(AGENT_MODE_TOOL_IDS)).toEqual(AGENT_MODE_TOOL_IDS);
  });

  it('adds the agent tools only when agent mode is on', () => {
    expect(AGENT_MODE_TOOL_IDS).toEqual(expect.arrayContaining(['screen_look', 'screen_click', 'run_shell', 'browse_open', 'run_code', 'manage_document', 'work_in_steps', 'step_plan', 'write_book', 'start_long_run', 'schedule_task', 'goal', 'search_chats']));
    const on = toolsForConversation({ enabledTools: [], agentMode: true });
    expect(on).toEqual(expect.arrayContaining(['screen_look', 'run_shell', 'browse_open', 'run_code', 'manage_document', 'work_in_steps', 'write_book', 'start_long_run', 'schedule_task']));
    expect(on).toEqual(expect.arrayContaining(['read_url'])); // the chat's own tools stay
    expect(toolsForConversation({ enabledTools: [] })).not.toContain('screen_look');
  });

  it('does not add background job tools in a private chat', () => {
    const tools = toolsForConversation({ enabledTools: [], agentMode: true, isPrivate: true });
    expect(tools).not.toContain('start_role');
    expect(tools).not.toContain('write_book');
    expect(tools).not.toContain('start_long_run');
    expect(tools).toContain('screen_look');
  });

  it('stores the switch on the conversation and keeps the chat tools untouched', () => {
    useChatStore.setState({ conversations: [{ id: 'a', title: 'A', modelId: 'm', messages: [], createdAt: '', updatedAt: '', enabledTools: ['calculator'] } as any], activeConversationId: 'a' });
    useChatStore.getState().setConversationAgentMode('a', true);
    const conv = useChatStore.getState().conversations[0];
    expect(conv.agentMode).toBe(true);
    expect(conv.enabledTools).toEqual(['calculator']);
    useChatStore.getState().setConversationAgentMode('a', false);
    expect(useChatStore.getState().conversations[0].agentMode).toBeUndefined();
  });

  it('starts a first-class agent chat from its own button and shortcut helper', () => {
    useChatStore.setState({ conversations: [], activeConversationId: null } as never);
    useAppStore.setState({ activeModelId: null });
    expect(startAgentChat()).toBeNull();
    useAppStore.setState({ activeModelId: 'm1' });
    const id = startAgentChat();
    const made = useChatStore.getState().conversations.find((c) => c.id === id);
    expect(made?.kind).toBe('agent');
    expect(made?.agentMode).toBe(true);
    expect(useChatStore.getState().activeConversationId).toBe(id);
  });
});
