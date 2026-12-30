/** Agent store migrations and safe deletion helpers added for the audit (AG11, AG16). */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function load() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const mod = require('../../../src/stores/agentStore');
  return { ...mod, merge: (persisted: unknown) => mod.useAgentStore.persist.getOptions().merge(persisted, mod.useAgentStore.getState()) };
}
const agent = (over: Record<string, unknown>) => ({ id: 'x', name: 'X', description: '', systemPrompt: 'p', createdAt: 1, updatedAt: 1, ...over });

describe('agent store audit migrations', () => {
  it('migrates legacy per-agent document tools to manage_document and removes repeats', () => {
    const { migrateAgentToolIds } = load();
    expect(migrateAgentToolIds(['read_file', 'write_file', 'open_file', 'manage_document', 'calculator', 'calculator', 'edit_pdf'])).toEqual(['manage_document', 'calculator']);
    expect(migrateAgentToolIds(['web_search', 'remember'])).toEqual(['web_search', 'remember']);
  });

  it('migrates saved agent tool lists and keeps archived snapshots when merging saved state', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const archived = agent({ id: 'old-agent', name: 'Old Agent', enabledTools: ['read_file'], memories: ['Kept fact'] });
    const out = merge({
      seenDefaults: seen, archivedAgents: { 'old-agent': archived },
      agents: [agent({ id: 'legacy-tools', enabledTools: ['read_file', 'write_file', 'calculator'] })],
    });
    expect(out.agents.find((a: any) => a.id === 'legacy-tools').enabledTools).toEqual(['manage_document', 'calculator', 'analysis', 'study_math', 'science_data', 'study_helpers']);
    expect(out.archivedAgents['old-agent']).toMatchObject({ id: 'old-agent', name: 'Old Agent', memories: ['Kept fact'] });
    const badArchive = merge({ seenDefaults: seen, agents: [], archivedAgents: 'not-an-object' });
    expect(badArchive.archivedAgents).toEqual({});
  });

  it('archives a deleted agent by default, restores it, and only drops the snapshot after an explicit reassign when no memories exist', () => {
    const { useAgentStore } = load();
    const st = () => useAgentStore.getState();
    const made = st().createAgent({ name: 'Keeper', description: '', systemPrompt: 'keeper prompt' });
    st().setActiveAgent(made.id);
    st().deleteAgent(made.id);
    expect(st().getAgent(made.id)).toBeUndefined();
    expect(st().getArchivedAgent(made.id)?.name).toBe('Keeper');
    expect(st().activeAgentId).toBeNull();
    const restored = st().restoreAgent(made.id);
    expect(restored?.name).toBe('Keeper');
    expect(st().getAgent(made.id)?.name).toBe('Keeper');
    expect(st().getArchivedAgent(made.id)).toBeUndefined();

    const withMemory = st().createAgent({ name: 'Memory Keeper', description: '', systemPrompt: 'p', memories: ['Fact to keep'] });
    st().deleteAgent(withMemory.id, { mode: 'default' });
    expect(st().getArchivedAgent(withMemory.id)?.memories).toEqual(['Fact to keep']);

    const plain = st().createAgent({ name: 'Plain', description: '', systemPrompt: 'p' });
    st().deleteAgent(plain.id, { mode: 'default' });
    expect(st().getArchivedAgent(plain.id)).toBeUndefined();
    expect(st().deleteAgent('not-there')).toBeUndefined();
    expect(st().restoreAgent('not-there')).toBeUndefined();
  });

  it('moves chats to a reassigned agent and clears them for the default option through the real chat store', () => {
    const { useAgentStore } = load();
    const { useChatStore } = require('../../../src/stores/chatStore');
    const target = useAgentStore.getState().createAgent({ name: 'Target', description: '', systemPrompt: 'target' });
    const doomed = useAgentStore.getState().createAgent({ name: 'Doomed', description: '', systemPrompt: 'doomed' });
    const id = useChatStore.getState().createConversation('m1', 'Uses doomed agent');
    useChatStore.getState().setConversationAgent(id, doomed.id);
    useAgentStore.getState().deleteAgent(doomed.id, { mode: 'reassign', reassignTo: target.id });
    expect(useChatStore.getState().conversations.find((c: any) => c.id === id)?.agentId).toBe(target.id);
    useAgentStore.getState().deleteAgent(target.id, { mode: 'default' });
    expect(useChatStore.getState().conversations.find((c: any) => c.id === id)?.agentId).toBeUndefined();
    const made = useAgentStore.getState().createAgent({ name: 'Third', description: '', systemPrompt: 'third' });
    useChatStore.getState().setConversationAgent(id, made.id);
    useChatStore.getState().reassignConversations(made.id, target.id);
    expect(useChatStore.getState().conversations.find((c: any) => c.id === id)?.agentId).toBe(target.id);
  });
});
