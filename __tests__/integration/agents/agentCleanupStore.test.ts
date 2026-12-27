/** Store cleanup: duplicates removed, facts merged, chats moved, active agent updated and save merge cleaned. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

const at = '2026-01-01T00:00:00.000Z';
const agent = (over: Record<string, unknown>) => ({
  id: 'acc-a', name: 'Accountant', description: 'Keeps books', systemPrompt: 'Keep the books exact.',
  createdAt: at, updatedAt: at, ...over,
});

function load() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  return {
    agentStore: require('../../../src/stores/agentStore'),
    chatStore: require('../../../src/stores/chatStore'),
  };
}

describe('cleanupAgentDuplicates', () => {
  it('removes active and archived duplicates, merges facts and moves chats to the kept agent', () => {
    const { agentStore, chatStore } = load();
    const store = agentStore.useAgentStore;
    store.setState({
      agents: [
        agent({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z', memories: ['Cash basis'] }),
        agent({ id: 'acc-b', createdAt: '2026-02-01T00:00:00.000Z', memories: ['VAT quarterly'] }),
      ],
      archivedAgents: { 'acc-old': agent({ id: 'acc-old', memories: ['Old fact'] }) },
      activeAgentId: 'acc-b',
    });
    chatStore.useChatStore.setState({
      conversations: [
        { id: 'chat-1', agentId: 'acc-b', updatedAt: at, messages: [] },
        { id: 'chat-2', agentId: 'acc-old', updatedAt: at, messages: [] },
      ],
    });

    const summary = store.getState().cleanupAgentDuplicates();
    const state = store.getState();
    expect(summary.duplicateActiveIds).toEqual(['acc-b']);
    expect(summary.removedArchivedIds).toContain('acc-old');
    expect(state.agents.map((item: any) => item.id)).toEqual(['acc-a']);
    expect(state.agents[0].memories).toEqual(expect.arrayContaining(['Cash basis', 'VAT quarterly', 'Old fact']));
    expect(state.archivedAgents).toEqual({});
    expect(state.activeAgentId).toBe('acc-a');
    // A chat that used the archived snapshot also moves to the kept agent, so no chat loses its agent.
    expect(chatStore.useChatStore.getState().conversations.map((item: any) => item.agentId)).toEqual(['acc-a', 'acc-a']);
  });

  it('does nothing when there are no duplicates', () => {
    const { agentStore } = load();
    const store = agentStore.useAgentStore;
    store.setState({ agents: [agent({ id: 'solo' })], archivedAgents: {}, activeAgentId: 'solo' });
    const before = store.getState().agents;
    const summary = store.getState().cleanupAgentDuplicates();
    expect(summary.changed).toBe(false);
    expect(store.getState().agents).toBe(before);
  });
});

describe('persist merge hydration', () => {
  it('keeps saved copies during hydration, then the explicit cleanup removes them with chat moves', () => {
    const { agentStore, chatStore } = load();
    const store = agentStore.useAgentStore;
    const merge = (persisted: unknown) => store.persist.getOptions().merge(persisted, store.getState());
    const seenDefaults = agentStore.DEFAULT_AGENTS.map((item: any) => item.id);
    const out = merge({
      seenDefaults,
      activeAgentId: 'acc-b',
      agents: [agent({ id: 'acc-a' }), agent({ id: 'acc-b' })],
      archivedAgents: { 'acc-old': agent({ id: 'acc-old', memories: ['Old fact'] }) },
    });
    // Hydration keeps the copies so chats that point at them (active or archived) do not lose their agent.
    expect(out.agents.map((item: any) => item.id)).toEqual(['acc-a', 'acc-b', 'phone-assistant', 'security-reviewer']);
    expect(Object.keys(out.archivedAgents)).toEqual(['acc-old']);
    expect(out.activeAgentId).toBe('acc-b');
    store.setState({ agents: out.agents, archivedAgents: out.archivedAgents, activeAgentId: out.activeAgentId });
    chatStore.useChatStore.setState({
      conversations: [
        { id: 'c-old', agentId: 'acc-old', updatedAt: at, messages: [] },
        { id: 'c-dup', agentId: 'acc-b', updatedAt: at, messages: [] },
      ],
    });
    store.getState().cleanupAgentDuplicates();
    const state = store.getState();
    expect(state.agents.map((item: any) => item.id)).toEqual(expect.arrayContaining(['acc-a', 'phone-assistant', 'security-reviewer']));
    expect(state.agents.some((item: any) => item.id === 'acc-b')).toBe(false);
    expect(state.archivedAgents).toEqual({});
    expect(state.activeAgentId).toBe('acc-a');
    expect(chatStore.useChatStore.getState().conversations.map((item: any) => item.agentId)).toEqual(['acc-a', 'acc-a']);
  });
});
