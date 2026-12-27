import { baseToolsForChat, effectiveAgentIdForChat, explainEffectiveContext, resolveEffectiveContext, type EffectiveAgentInput } from '../../../src/agents/effectiveAgent';
import type { Agent } from '../../../src/stores/agentStore';

const agent = (id: string, over: Partial<Agent> = {}): Agent => ({
  id, name: id, description: '', systemPrompt: `${id} prompt`, createdAt: '', updatedAt: '', ...over,
});
const agents: Agent[] = [
  agent('shelly', { name: 'Shelly', enabledTools: ['web_search', 'remember'] }),
  agent('accountant', { name: 'Accountant', enabledTools: ['calculator', 'manage_document'], modelId: 'local-accounting' }),
  agent('coder', { name: 'Coder', enabledTools: ['coding_task'] }),
];

const base = (over: Partial<EffectiveAgentInput> = {}): EffectiveAgentInput => ({
  agents, activeAgentId: null, archivedAgents: {}, appDefaults: ['remember'], safeMode: false, ...over,
});

describe('effective agent resolver (AG01, AG15)', () => {
  it('lets a chat agent win over the globally active agent, with its own prompt, tools and model', () => {
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1', agentId: 'accountant' }, activeAgentId: 'shelly' }));
    expect(ctx.agent?.name).toBe('Accountant');
    expect(ctx.agentSource).toBe('chat');
    expect(ctx.agentId).toBe('accountant');
    expect(ctx.toolSource).toBe('agent');
    expect(ctx.agentTools).toEqual(['calculator', 'manage_document']);
    expect(ctx.chatTools).toBeNull();
    expect(ctx.preferredModelId).toBe('local-accounting');
    expect(ctx.reasoning[0]).toContain('wins over the globally active agent');
  });

  it('uses the globally active agent, tools and memory when the chat has no agent', () => {
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1' }, activeAgentId: 'shelly' }));
    expect(ctx.agentId).toBe('shelly');
    expect(ctx.agentSource).toBe('global');
    expect(ctx.agentTools).toEqual(['web_search', 'remember']);
    expect(ctx.toolSource).toBe('agent');
    expect(ctx.memoryScope).toBe('normal');
  });

  it('prefers a chat tool list over the agent list and the app defaults', () => {
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1', agentId: 'accountant', enabledTools: ['calculator'] } }));
    expect(ctx.toolSource).toBe('chat');
    expect(ctx.chatTools).toEqual(['calculator']);
    expect(ctx.agentTools).toEqual(['calculator', 'manage_document']);
    expect(baseToolsForChat({ id: 'c1', agentId: 'accountant', enabledTools: ['calculator'] }, base()).tools).toEqual(['calculator']);
  });

  it('falls back to app defaults only when neither the chat nor its effective agent has a list', () => {
    const plain = [agent('plain')];
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1' }, agents: plain, activeAgentId: 'plain', appDefaults: ['web_search'] }));
    expect(ctx.agentId).toBe('plain');
    expect(ctx.toolSource).toBe('app');
    expect(ctx.defaultTools).toEqual(['web_search']);
    expect(baseToolsForChat({ id: 'c1' }, base({ agents: plain, activeAgentId: 'plain', appDefaults: ['web_search'] })).tools).toEqual(['web_search']);
  });

  it('keeps an old chat on the saved snapshot of a deleted agent instead of switching personality', () => {
    const archived = agent('shelly', { name: 'Old Shelly', systemPrompt: 'old prompt', enabledTools: ['calculator'] });
    const ctx = resolveEffectiveContext(base({
      chat: { id: 'c1', agentId: 'shelly' },
      agents: agents.filter((a) => a.id !== 'shelly'),
      archivedAgents: { shelly: archived },
      activeAgentId: 'coder',
    }));
    expect(ctx.agentSource).toBe('archived');
    expect(ctx.agent?.name).toBe('Old Shelly');
    expect(ctx.agentTools).toEqual(['calculator']);
    expect(ctx.missingAgentId).toBeNull();
  });

  it('falls back to the global agent and records a missing chat agent id when the record is gone', () => {
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1', agentId: 'gone' }, activeAgentId: 'coder' }));
    expect(ctx.agentSource).toBe('global');
    expect(ctx.agentId).toBe('coder');
    expect(ctx.missingAgentId).toBe('gone');
    expect(ctx.reasoning.join(' ')).toContain('no longer exists');
    const none = resolveEffectiveContext(base({ chat: { id: 'c1', agentId: 'gone' } }));
    expect(none.agent).toBeNull();
    expect(none.agentSource).toBe('none');
    expect(none.missingAgentId).toBe('gone');
  });

  it('resolves project scope, preset, private memory and agent-mode denials in one place', () => {
    const project = { id: 'p1', kind: 'accounting', toolPreset: 'read' };
    const projectCtx = resolveEffectiveContext(base({ chat: { id: 'c1', projectId: 'p1', agentMode: true }, project }));
    expect(projectCtx.inProject).toBe(true);
    expect(projectCtx.projectId).toBe('p1');
    expect(projectCtx.projectKind).toBe('accounting');
    expect(projectCtx.projectToolPreset).toBe('read');
    expect(projectCtx.agentMode).toBe(true);
    expect(projectCtx.toolDenials.join(' ')).toContain('accounting project kind');
    expect(projectCtx.toolDenials.join(' ')).toContain('preset "read"');
    expect(projectCtx.toolDenials.join(' ')).toContain('Agent mode');

    const privateCtx = resolveEffectiveContext(base({ chat: { id: 'c2', isPrivate: true, projectId: 'p1' }, project }));
    expect(privateCtx.privateChat).toBe(true);
    expect(privateCtx.projectId).toBeNull();
    expect(privateCtx.memoryScope).toBe('private');
    expect(privateCtx.toolDenials.join(' ')).toContain('Background tools are denied');

    const sealed = resolveEffectiveContext(base({ chat: { id: 'c3', projectId: 'p1' }, project: { ...project, pinVerifier: 'hash' } }));
    expect(sealed.memoryScope).toBe('private');
    const missingProject = resolveEffectiveContext(base({ chat: { id: 'c4', projectId: 'p1' }, project: null }));
    expect(missingProject.memoryScope).toBe('private');
  });

  it('fails closed when the chat id does not match the conversation being resolved', () => {
    const ctx = resolveEffectiveContext(base({ conversationId: 'other', chat: { id: 'c1' } }));
    expect(ctx.memoryScope).toBe('private');
    expect(ctx.privateMemory).toBe(true);
  });

  it('records safe-mode and coding denials deterministically', () => {
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1' }, safeMode: true }));
    expect(ctx.safeMode).toBe(true);
    expect(ctx.toolDenials[0]).toContain('safe mode');
    expect(ctx.toolDenials.join(' ')).toContain('Coding tools are denied');
    expect(ctx.toolDenials.join(' ')).toContain('Project tools are denied');
  });

  it('returns the same deterministic result for every precedence combination and freezes it', () => {
    const cases: Array<[string, Partial<EffectiveAgentInput>, { id: string | null; source: string; toolSource: string }]> = [
      ['chat agent + global agent', { chat: { id: 'c', agentId: 'accountant' }, activeAgentId: 'shelly' }, { id: 'accountant', source: 'chat', toolSource: 'agent' }],
      ['chat agent + chat tools', { chat: { id: 'c', agentId: 'accountant', enabledTools: ['web_search'] }, activeAgentId: 'shelly' }, { id: 'accountant', source: 'chat', toolSource: 'chat' }],
      ['global agent only', { chat: { id: 'c' }, activeAgentId: 'coder' }, { id: 'coder', source: 'global', toolSource: 'agent' }],
      ['archived snapshot over global', { chat: { id: 'c', agentId: 'ghost' }, activeAgentId: 'coder', archivedAgents: { ghost: agent('ghost', { enabledTools: ['remember'] }) } }, { id: 'ghost', source: 'archived', toolSource: 'agent' }],
      ['no agent at all', { chat: { id: 'c' } }, { id: null, source: 'none', toolSource: 'app' }],
    ];
    for (const [label, input, expected] of cases) {
      const first = resolveEffectiveContext(base(input));
      const second = resolveEffectiveContext(base(input));
      expect({ label, id: first.agentId, source: first.agentSource, toolSource: first.toolSource }).toEqual({ label, ...expected });
      expect(second).toEqual(first);
      expect(Object.isFrozen(first)).toBe(true);
      expect(Object.isFrozen(first.toolDenials)).toBe(true);
      expect(Object.isFrozen(first.reasoning)).toBe(true);
      expect(effectiveAgentIdForChat(input.chat ?? null, base(input))).toBe(expected.id);
    }
  });

  it('explains the effective context in plain lines', () => {
    const ctx = resolveEffectiveContext(base({ chat: { id: 'c1', agentId: 'accountant', enabledTools: ['calculator'] } }));
    const lines = explainEffectiveContext(ctx).join('\n');
    expect(lines).toContain('Agent: Accountant (chat, preferred model local-accounting)');
    expect(lines).toContain('Tools: this chat has its own saved tool list.');
    expect(lines).toContain('Memory scope is normal.');
  });
});
