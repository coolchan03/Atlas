/** Effective agent identity across the real stores: prompt, tools, sampling, model fallback and deletion (AG01, AG08, AG11, AG12, AG15, AG16). */
import { agentPromptWithLessons, activeAgentOverrides, activeAgentTools, useAgentStore } from '../../../src/stores/agentStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { resolveAgentPrompt } from '../../../src/services/agentPrompt';
import { toolsForConversation, toolSourceFor } from '../../../src/services/tools/chatTools';
import { liveEffectiveContext } from '../../../src/agents/effectiveAgentLive';
import { useAgentModelFallbacks } from '../../../src/agents/agentModel';

const reset = () => {
  const st = useAgentStore.getState();
  useAgentStore.setState({ agents: st.agents, archivedAgents: {}, activeAgentId: null });
  useChatStore.setState({ conversations: [], activeConversationId: null });
  useAgentModelFallbacks.setState({ fallbacks: {} });
};

describe('effective agent identity end to end', () => {
  beforeEach(reset);

  it('gives a globally selected custom agent and a chat-specific agent their exact prompts, tools and sampling', () => {
    const st = useAgentStore.getState();
    const globalAgent = st.createAgent({ name: 'Global Helper', description: '', systemPrompt: 'GLOBAL PROMPT UNIQUE', enabledTools: ['calculator'], temperature: 0.35 });
    const chatAgent = st.createAgent({ name: 'Chat Helper', description: '', systemPrompt: 'CHAT PROMPT UNIQUE', enabledTools: ['read_url'], temperature: 0.6 });
    st.setActiveAgent(globalAgent.id);

    const id = useChatStore.getState().createConversation('m1', 'Plain chat');
    const plainChat = useChatStore.getState().conversations.find((c) => c.id === id)!;
    expect(plainChat.agentId).toBeUndefined();

    // No chat agent: the globally selected agent answers, and its tools and sampling agree with its prompt.
    const globalPrompt = resolveAgentPrompt(undefined, 'BASE PROMPT');
    expect(globalPrompt).toContain('GLOBAL PROMPT UNIQUE');
    expect(globalPrompt).not.toContain('BASE PROMPT');
    expect(globalPrompt).toContain('SESSION FACTS');
    expect(toolsForConversation(plainChat)).toEqual(['calculator']);
    expect(toolSourceFor(plainChat)).toBe('agent');
    expect(activeAgentOverrides()).toMatchObject({ temperature: 0.35 });
    expect(activeAgentTools()).toEqual(['calculator']);
    expect(liveEffectiveContext(id)).toMatchObject({ agentId: globalAgent.id, agentSource: 'global', toolSource: 'agent' });

    // Chat-specific agent: both prompt and tools switch to that agent, even though the global agent is different.
    useChatStore.getState().setConversationAgent(id, chatAgent.id);
    const bound = useChatStore.getState().conversations.find((c) => c.id === id)!;
    const chatPrompt = resolveAgentPrompt(undefined, 'BASE PROMPT');
    expect(chatPrompt).toContain('CHAT PROMPT UNIQUE');
    expect(chatPrompt).not.toContain('GLOBAL PROMPT UNIQUE');
    expect(toolsForConversation(bound)).toEqual(['read_url']);
    expect(toolSourceFor(bound)).toBe('agent');
    expect(activeAgentOverrides()).toMatchObject({ temperature: 0.6 });
    expect(activeAgentTools()).toEqual(['read_url']);

    // A chat-specific tool list wins for the tools; the chat agent still answers.
    useChatStore.getState().setConversationTools(id, ['web_search']);
    const withTools = useChatStore.getState().conversations.find((c) => c.id === id)!;
    expect(toolsForConversation(withTools)).toEqual(['web_search']);
    expect(toolSourceFor(withTools)).toBe('chat');
    expect(resolveAgentPrompt(undefined, 'BASE PROMPT')).toContain('CHAT PROMPT UNIQUE');
    useChatStore.getState().setConversationTools(id, null);
    expect(toolsForConversation(useChatStore.getState().conversations.find((c) => c.id === id)!)).toEqual(['read_url']);
  });

  it('keeps old chats on an archived snapshot when an agent is deleted, then supports explicit reassign and default', () => {
    const st = useAgentStore.getState();
    const globalAgent = st.createAgent({ name: 'Global Helper', description: '', systemPrompt: 'GLOBAL PROMPT UNIQUE', enabledTools: ['calculator'] });
    const chatAgent = st.createAgent({ name: 'Chat Helper', description: '', systemPrompt: 'CHAT PROMPT UNIQUE', enabledTools: ['read_url'], memories: ['Old memory'] });
    st.setActiveAgent(globalAgent.id);
    const id = useChatStore.getState().createConversation('m1', 'Keep personality');
    useChatStore.getState().setConversationAgent(id, chatAgent.id);

    st.deleteAgent(chatAgent.id);
    expect(useAgentStore.getState().getAgent(chatAgent.id)).toBeUndefined();
    expect(useAgentStore.getState().getArchivedAgent(chatAgent.id)?.name).toBe('Chat Helper');
    const conv = () => useChatStore.getState().conversations.find((c) => c.id === id)!;
    expect(conv().agentId).toBe(chatAgent.id);
    expect(resolveAgentPrompt(undefined, 'BASE PROMPT')).toContain('CHAT PROMPT UNIQUE');
    expect(toolsForConversation(conv())).toEqual(['read_url']);
    expect(liveEffectiveContext(id)).toMatchObject({ agentId: chatAgent.id, agentSource: 'archived' });

    // Restore brings it back; reassign moves old chats to the chosen agent.
    useAgentStore.getState().restoreAgent(chatAgent.id);
    expect(useAgentStore.getState().getAgent(chatAgent.id)?.name).toBe('Chat Helper');
    useAgentStore.getState().deleteAgent(chatAgent.id, { mode: 'reassign', reassignTo: globalAgent.id });
    expect(conv().agentId).toBe(globalAgent.id);
    expect(resolveAgentPrompt(undefined, 'BASE PROMPT')).toContain('GLOBAL PROMPT UNIQUE');
    expect(toolsForConversation(conv())).toEqual(['calculator']);

    // Default clears the binding; no agent remains active, so the base prompt answers.
    useAgentStore.getState().deleteAgent(globalAgent.id, { mode: 'default' });
    expect(conv().agentId).toBeUndefined();
    expect(useAgentStore.getState().activeAgentId).toBeNull();
    const base = resolveAgentPrompt(undefined, 'BASE PROMPT');
    expect(base).toContain('BASE PROMPT');
    expect(base).not.toContain('GLOBAL PROMPT UNIQUE');
    expect(toolSourceFor(conv())).toBe('app');
  });

  it('records an observable fallback when an agent preferred model is not available', () => {
    const st = useAgentStore.getState();
    const missingModel = st.createAgent({ name: 'Model Agent', description: '', systemPrompt: 'p', modelId: 'not-downloaded-model' });
    st.setActiveAgent(missingModel.id);
    expect(useAgentModelFallbacks.getState().fallbacks[missingModel.id]).toContain('not-downloaded-model');
    expect(useAgentModelFallbacks.getState().fallbacks[missingModel.id]).toContain('is used instead');

    const other = st.createAgent({ name: 'Other Model Agent', description: '', systemPrompt: 'p', modelId: 'other-missing-model' });
    const id = useChatStore.getState().createConversation('m1', 'Model chat');
    useChatStore.getState().setConversationAgent(id, other.id);
    expect(useAgentModelFallbacks.getState().fallbacks[other.id]).toContain('other-missing-model');
    expect(useAgentModelFallbacks.getState().fallbacks[other.id]).toContain('is not downloaded');
  });

  it('neutralizes phone-only claims in shipped prompts and states the real session facts', () => {
    const writer = useAgentStore.getState().getAgent('writer')!;
    expect(writer.systemPrompt).not.toMatch(/running (privately|entirely) on the user's (own )?phone/);
    const prompt = agentPromptWithLessons(writer);
    expect(prompt).toContain('chosen privacy setting');
    expect(prompt).not.toMatch(/running (privately|entirely) on the user's (own )?phone/);

    const oldSaved = agentPromptWithLessons({ ...writer, systemPrompt: "You are a private assistant running entirely on the user's phone. Keep my custom ending." });
    expect(oldSaved).not.toContain("running entirely on the user's phone");
    expect(oldSaved).toContain('Keep my custom ending.');

    const chatPrompt = resolveAgentPrompt(undefined, 'BASE');
    expect(chatPrompt).toContain('SESSION FACTS');
    expect(chatPrompt).toMatch(/Do not say you run entirely on the phone/);
  });

  it('gives Writer the project tools its book rules use only inside a writing project, and keeps tool ids current', () => {
    useProjectStore.setState({ projects: [
      { id: 'book1', name: 'Book', description: '', kind: 'writing', createdAt: '', updatedAt: '' } as never,
    ] });
    const outside = toolsForConversation({ agentId: 'writer' });
    expect(outside).toEqual(expect.arrayContaining(['check_writing_style', 'remember']));
    expect(outside).not.toContain('update_project_document');
    const inside = toolsForConversation({ agentId: 'writer', projectId: 'book1' });
    expect(inside).toEqual(expect.arrayContaining(['update_project_document', 'save_story_bible', 'check_writing_style']));
    const legacyIds = ['read_file', 'write_file', 'open_file', 'edit_document', 'read_spreadsheet', 'write_pdf'];
    for (const agent of useAgentStore.getState().agents) {
      const tools = agent.enabledTools ?? [];
      expect(tools.filter((t) => legacyIds.includes(t))).toEqual([]);
      expect(tools.length).toBe(new Set(tools).size);
    }
  });
});
