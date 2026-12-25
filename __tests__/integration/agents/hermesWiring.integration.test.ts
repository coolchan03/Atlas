/**
 * Integration checks for the Hermes-agent parity wiring: new tools reach the dispatcher, the permission
 * groups and Agent mode, the X search and memory paths work through the handler, trajectory export saves a
 * real chat, and the built-in Accountant uses the bundled accounting and tax skills with RAG.
 */
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { AGENT_MODE_TOOL_IDS, TOOL_GROUPS, toolsForConversation } from '../../../src/services/tools/chatTools';
import { AGENT_MODE_WEB_TOOL_IDS } from '../../../src/assistant/agentModeCopy';
import { classifyTool } from '../../../src/services/tools/toolPolicy';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { agentSkillNames, chatSkills } from '../../../src/skills/agentSkills';
import { ACCOUNTANT_SKILL_NAMES } from '../../../src/skills/packs';
import { useXSearchSettings } from '../../../src/services/tools/xSearch';
import { useMemoryProviderSettings } from '../../../src/memory/memoryProviders';

jest.mock('../../../src/atlasTools/deviceTools', () => {
  const actual = jest.requireActual('../../../src/atlasTools/deviceTools');
  return { ...actual, writeFile: jest.fn(async () => 'Saved the file.') };
});

const call = (name: string, args: Record<string, unknown> = {}, conversationId?: string) =>
  executeToolCall({ id: `call-${name}`, name, arguments: args, ...(conversationId ? { context: { conversationId } } : {}) });

const NEW_TOOLS = ['list_checkpoints', 'checkpoint_diff', 'restore_checkpoint', 'ssh_hosts', 'ssh_exec', 'x_search', 'improve_skill', 'export_trajectory'];
const WEB_TOOLS = ['x_search', 'list_checkpoints', 'checkpoint_diff', 'restore_checkpoint', 'export_trajectory', 'improve_skill'];

describe('Hermes parity tools are wired end to end', () => {
  it('registers every new tool as visible, grouped, and in Agent mode', () => {
    const grouped = TOOL_GROUPS.flatMap((group) => group.tools);
    for (const id of NEW_TOOLS) {
      const tool = AVAILABLE_TOOLS.find((t) => t.id === id);
      expect(tool).toBeDefined();
      expect(tool?.hidden).toBeFalsy();
      expect(tool?.description).toBeTruthy();
      expect(grouped).toContain(id);
      expect(AGENT_MODE_TOOL_IDS).toContain(id);
    }
    for (const id of WEB_TOOLS) expect(AGENT_MODE_WEB_TOOL_IDS).toContain(id);
    expect(classifyTool('list_checkpoints')).toBe('read');
    expect(classifyTool('checkpoint_diff')).toBe('read');
    expect(classifyTool('x_search')).toBe('network');
    expect(classifyTool('ssh_exec')).toBe('execute');
    expect(classifyTool('ssh_hosts', { action: 'list' })).toBe('read');
    expect(classifyTool('ssh_hosts', { action: 'add' })).toBe('write');
    expect(classifyTool('improve_skill')).toBe('edit');
    expect(classifyTool('export_trajectory')).toBe('edit');
  });

  it('lists checkpoints and SSH hosts through the dispatcher', async () => {
    const checkpoints = await call('list_checkpoints');
    expect(checkpoints.error).toBeUndefined();
    expect(checkpoints.content).toMatch(/checkpoint/i);
    // This test build is not the Windows app: desktop tools are refused before they reach the handler.
    const refused = await call('ssh_hosts', { action: 'list' });
    expect(refused.error).toMatch(/cannot run the ssh_hosts tool/);
    const g = globalThis as { atlasHost?: unknown };
    const previousHost = g.atlasHost;
    g.atlasHost = { shell: { run: jest.fn() } };
    try {
      const hosts = await call('ssh_hosts', { action: 'list' });
      expect(hosts.error).toBeUndefined();
      expect(hosts.content).toMatch(/No SSH hosts are saved/);
    } finally {
      if (previousHost === undefined) delete g.atlasHost; else g.atlasHost = previousHost;
    }
  });

  it('runs an X search through the dispatcher with a mocked xAI reply', async () => {
    const originalFetch = global.fetch;
    useXSearchSettings.setState({ apiKey: 'test-key' });
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify({
        output_text: 'The release is out.',
        citations: [{ url: 'https://x.com/alice/status/12345', title: 'Alice on X' }],
      }),
    }));
    try {
      const res = await call('x_search', { query: 'new release' });
      expect(res.error).toBeUndefined();
      expect(res.content).toContain('The release is out.');
      expect(res.content).toContain('x.com/alice/status/12345');
    } finally {
      global.fetch = originalFetch;
      useXSearchSettings.setState({ apiKey: '' });
    }
  });

  it('saves a remembered fact in an external memory provider and keeps the local reply', async () => {
    const originalFetch = global.fetch;
    (global as unknown as { fetch: jest.Mock }).fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => '{}' }));
    useMemoryProviderSettings.setState({ provider: 'mem0', keys: { mem0: 'test-key' } });
    try {
      const res = await call('remember', { fact: 'The main vendor is Acme Software.' });
      expect(res.error).toBeUndefined();
      expect(res.content).toMatch(/Acme Software/);
      expect(res.content).toMatch(/Mem0/);
    } finally {
      global.fetch = originalFetch;
      useMemoryProviderSettings.setState({ provider: 'local', keys: {} });
    }
  });

  it('exports the chat trajectory through the dispatcher', async () => {
    const chatId = useChatStore.getState().createConversation('test-model', 'Trajectory test');
    useChatStore.getState().addMessage(chatId, { role: 'user', content: 'Hello there' });
    const res = await call('export_trajectory', { format: 'jsonl' }, chatId);
    expect(res.error).toBeUndefined();
    expect(res.content).toMatch(/Saved 1 chat \(1 messages\) as JSONL to trajectories\//);
  });

  it('routes improve_skill for an unknown skill without asking the model', async () => {
    const res = await call('improve_skill', { skill: 'not-an-installed-skill' });
    expect(res.error).toBeUndefined();
    expect(res.content).toMatch(/no installed skill/i);
  });

  it('gives the Accountant agent the accounting and tax skills and RAG tools', () => {
    const accountant = useAgentStore.getState().getAgent('accountant');
    expect(accountant?.systemPrompt).toMatch(/search_knowledge_base/);
    expect(accountant?.systemPrompt).toMatch(/Cite the document/);
    expect(accountant?.enabledTools).toEqual(expect.arrayContaining(['search_knowledge_base', 'calculator', 'statement_to_csv', 'manage_document']));
    const names = agentSkillNames('accountant');
    expect(names).toEqual(expect.arrayContaining(['bank-reconciliation', 'receipt-processing', 'monthly-close', 'tax-prep', 'tax-filer', 'audit-workpaper']));
    expect(ACCOUNTANT_SKILL_NAMES.length).toBeGreaterThan(150);
    const skills = chatSkills({ agentId: 'accountant' });
    expect(skills.some((s) => s.name === 'tax-filer' && s.enabled)).toBe(true);
    expect(skills.some((s) => s.name === 'bookkeeping' && s.enabled)).toBe(true);
  });

  it('gives the Accountant agent RAG tools inside an Accounting project, and not in a plain chat', () => {
    useProjectStore.setState({ projects: [{ id: 'acc1', name: 'Books', kind: 'accounting' }] as never });
    const tools = toolsForConversation({ agentId: 'accountant', projectId: 'acc1' });
    expect(tools).toEqual(expect.arrayContaining(['search_knowledge_base', 'update_project_document', 'statement_to_csv', 'calculator', 'manage_document']));
    expect(toolsForConversation({ agentId: 'accountant' })).not.toContain('search_knowledge_base');
  });
});
