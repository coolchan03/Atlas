/** Built-in agent workflows against the real tool lists and built-in agents (AG13, AG19). */
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAgentStore, DEFAULT_AGENTS } from '../../../src/stores/agentStore';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { availableToolsFor, runWorkflowForAgent, verifiedArtifact, workflowForAgent, type WorkflowToolRunner } from '../../../src/learning/agentWorkflows';
import { neutralizePhoneClaims } from '../../../src/agents/sessionFacts';

const OUTPUTS: Record<string, string> = {
  calendar_events: 'Monday 09:00 Standup', work_plan: 'Plan saved', queue_for_approval: 'Draft queued',
  search_knowledge_base: '[1] Bank policy.md: reconcile monthly', statement_to_csv: 'Date,Description,Amount\n2026-01-02,Client,1200.50',
  calculator: '0', manage_document: 'Saved', search_code: 'src/total.ts: formatTotal', coding_task: 'Changed src/total.ts',
  run_checks: '3 passed, 0 failed', check_writing_style: 'OK', update_project_document: 'Appended', save_story_bible: 'Saved',
  web_search: 'Three alternatives found',
};
const ARTIFACTS: Record<string, string> = {
  queue_for_approval: 'Weekly plan', manage_document: 'Report.md', update_project_document: 'Book so far.md',
  coding_task: 'fix.diff', run_checks: 'tests.log',
};
const runner: WorkflowToolRunner = async ({ tool }) => ({
  ok: true, output: OUTPUTS[tool] ?? 'ok',
  ...(ARTIFACTS[tool] ? { artifact: verifiedArtifact(ARTIFACTS[tool], tool === 'run_checks' ? 'test-log' : tool === 'coding_task' ? 'diff' : 'report', 'verified output') } : {}),
});

describe('built-in agent workflows with real tools', () => {
  beforeEach(() => {
    useProjectStore.setState({ projects: [] });
  });

  it('runs the Accountant workflow when the chat is in an Accounting project and blocks it truthfully outside one', async () => {
    useProjectStore.setState({ projects: [{ id: 'acc1', name: 'Books', description: '', kind: 'accounting', createdAt: '', updatedAt: '' } as never] });
    expect(availableToolsFor('accountant')).not.toContain('search_knowledge_base');
    expect(availableToolsFor('accountant', 'acc1')).toEqual(expect.arrayContaining(['search_knowledge_base', 'statement_to_csv', 'calculator', 'manage_document']));

    const blocked = await runWorkflowForAgent('accountant', { runner });
    expect(blocked.status).toBe('blocked');
    expect(blocked.missingPrerequisites.join(' ')).toContain('search_knowledge_base');
    expect(blocked.summary).toContain('Accounting project');

    const passed = await runWorkflowForAgent('accountant', { projectId: 'acc1', runner });
    expect(passed.status).toBe('passed');
    expect(passed.summary).toContain('Completed: Reconcile a bank statement to the books');
    expect(passed.artifacts.some((a) => a.verified)).toBe(true);
  });

  it('runs the Writer workflow only inside a Writing project', async () => {
    useProjectStore.setState({ projects: [{ id: 'book1', name: 'Book', description: '', kind: 'writing', createdAt: '', updatedAt: '' } as never] });
    const plain = await runWorkflowForAgent('writer', { runner });
    expect(plain.status).toBe('blocked');
    expect(plain.summary).toContain('Writing project');
    const inProject = await runWorkflowForAgent('writer', { projectId: 'book1', runner });
    expect(inProject.status).toBe('passed');
    expect(inProject.artifacts.map((a) => a.name)).toEqual(['Book so far.md']);
  });

  it('runs Coder, Cody, Shelly, Product Manager and Growth Marketer workflows against their real built-in tools', async () => {
    for (const agentId of ['phone-assistant', 'coder', 'security-reviewer', 'product-manager', 'growth-marketer']) {
      const result = await runWorkflowForAgent(agentId, { runner });
      expect({ agentId, status: result.status, summary: result.summary }).toMatchObject({ agentId, status: 'passed' });
      expect(result.artifacts.some((a) => a.verified)).toBe(true);
      expect(result.checks.every((c) => c.ok)).toBe(true);
      expect(result.trace.length).toBeGreaterThan(0);
    }
  });

  it('ships every sample workflow agent as a built-in agent, with current tool ids and no phone-only claims', () => {
    const ids = useAgentStore.getState().agents.map((a) => a.id);
    const registryIds = new Set(AVAILABLE_TOOLS.filter((t) => !t.hidden).map((t) => t.id));
    expect(ids).toEqual(expect.arrayContaining(['phone-assistant', 'accountant', 'coder', 'security-reviewer', 'product-manager', 'writer', 'growth-marketer']));
    for (const id of ['phone-assistant', 'accountant', 'coder', 'security-reviewer', 'product-manager', 'writer', 'growth-marketer']) {
      expect(workflowForAgent(id)).toBeDefined();
    }
    for (const agent of DEFAULT_AGENTS) {
      for (const tool of agent.enabledTools ?? []) {
        expect({ agent: agent.id, tool, known: registryIds.has(tool) }).toMatchObject({ known: true });
      }
      const neutral = neutralizePhoneClaims(agent.systemPrompt);
      expect(neutral).not.toMatch(/running (privately|entirely) on the user's (own )?phone/);
    }
    // The Accountant and Writer promises match their real scoped tools.
    expect(DEFAULT_AGENTS.find((a) => a.id === 'accountant')?.systemPrompt).toMatch(/search_knowledge_base/);
    expect(DEFAULT_AGENTS.find((a) => a.id === 'writer')?.systemPrompt).toMatch(/update_project_document/);
    expect(workflowForAgent('coder')?.requiredTools).toEqual(expect.arrayContaining(['search_code', 'manage_document', 'coding_task', 'run_checks']));
  });
});
