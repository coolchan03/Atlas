/** Agent mode gives the chat the computer-use tools on top of its own tools, on every platform (platform-only tools are filtered when sent). */
import { AGENT_MODE_TOOL_IDS, toolsForConversation } from '../../src/services/tools/chatTools';
import { useChatStore } from '../../src/stores/chatStore';

describe('agent mode', () => {
  it('adds the computer-use tools only when agent mode is on', () => {
    expect(AGENT_MODE_TOOL_IDS).toEqual(expect.arrayContaining(['screen_look', 'screen_click', 'run_shell', 'browse_open', 'run_code', 'manage_document', 'work_in_steps', 'step_plan']));
    const on = toolsForConversation({ enabledTools: [], agentMode: true });
    expect(on).toEqual(expect.arrayContaining(['screen_look', 'run_shell', 'browse_open', 'run_code', 'manage_document', 'work_in_steps']));
    expect(on).toEqual(expect.arrayContaining(['read_url'])); // the chat's own tools stay
    expect(toolsForConversation({ enabledTools: [] })).not.toContain('screen_look');
  });

  it('does not add background role tools in a private chat', () => {
    const tools = toolsForConversation({ enabledTools: [], agentMode: true, isPrivate: true });
    expect(tools).not.toContain('start_role');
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
});
