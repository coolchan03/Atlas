import { AGENT_WORKFLOWS, runAgentWorkflow, runWorkflowForAgent, verifiedArtifact, workflowForAgent, type AgentWorkflow, type WorkflowToolRunner } from '../../../src/learning/agentWorkflows';
import { compareLabModels, regressionFor } from '../../../src/learning/agentLab';
import { appendWorkflowRun, workflowLabRun } from '../../../src/learning/workflowRecord';

const NOW = () => 1000;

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

const stubRunner: WorkflowToolRunner = async ({ tool, args }) => {
  const writesFile = tool !== 'manage_document' || args.action === 'write';
  return {
    ok: true,
    output: OUTPUTS[tool] ?? 'ok',
    ...(ARTIFACTS[tool] && writesFile ? { artifact: verifiedArtifact(ARTIFACTS[tool], tool === 'run_checks' ? 'test-log' : tool === 'coding_task' ? 'diff' : 'report', `${tool} output`) } : {}),
  };
};

describe('agent workflows (AG13, AG19)', () => {
  it('defines a complete workflow for each named built-in agent, with every step inside its approved tools', () => {
    for (const id of ['phone-assistant', 'accountant', 'coder', 'security-reviewer', 'product-manager', 'writer', 'growth-marketer']) {
      const workflow = workflowForAgent(id);
      expect(workflow).toBeDefined();
      expect(workflow!.title.length).toBeGreaterThan(5);
      expect(workflow!.goal.length).toBeGreaterThan(10);
      expect(workflow!.prerequisites.length).toBeGreaterThan(0);
      expect(workflow!.steps.length).toBeGreaterThan(0);
      for (const step of workflow!.steps) {
        if (step.tool) expect(workflow!.requiredTools).toContain(step.tool);
      }
    }
    expect(workflowForAgent('nobody')).toBeUndefined();
  });

  it('completes every built-in workflow with a stub runner and produces verified artifacts', async () => {
    for (const workflow of AGENT_WORKFLOWS) {
      const result = await runAgentWorkflow(workflow, { runner: stubRunner, availableTools: workflow.requiredTools, now: NOW });
      expect({ id: workflow.id, status: result.status, summary: result.summary }).toMatchObject({ id: workflow.id, status: 'passed' });
      expect(result.artifacts.some((a) => a.verified)).toBe(true);
      expect(result.checks.every((c) => c.ok)).toBe(true);
      expect(result.trace.length).toBeGreaterThan(0);
      expect(result.missingPrerequisites).toEqual([]);
    }
  });

  it('evaluates the Coder on a completed task with a diff and a real test log', async () => {
    const coder = workflowForAgent('coder')!;
    const result = await runAgentWorkflow(coder, { runner: stubRunner, now: NOW });
    expect(result.status).toBe('passed');
    expect(result.trace.map((t) => t.tool)).toEqual(['search_code', 'manage_document', 'coding_task', 'run_checks']);
    expect(result.artifacts.map((a) => [a.name, a.kind, a.verified])).toEqual([['fix.diff', 'diff', true], ['tests.log', 'test-log', true]]);
    expect(result.summary).toContain('2 verified artifacts');

    const failing = await runAgentWorkflow(coder, {
      runner: async ({ tool, args }) => (tool === 'run_checks' ? { ok: true, output: '1 failed, 2 skipped' } : stubRunner({ tool, args })),
      now: NOW,
    });
    expect(failing.status).toBe('failed');
    expect(failing.summary).toContain('did not report a passing result');
    expect(failing.checks.find((c) => c.id === 'run-tests')).toMatchObject({ ok: false });
  });

  it('evaluates the Accountant on grounded reconciliation, with evidence and exact arithmetic', async () => {
    const accountant = workflowForAgent('accountant')!;
    const result = await runAgentWorkflow(accountant, { runner: stubRunner, now: NOW });
    expect(result.status).toBe('passed');
    expect(result.trace.map((t) => t.tool)).toEqual(['search_knowledge_base', 'statement_to_csv', 'calculator', 'manage_document']);
    expect(result.artifacts).toEqual([expect.objectContaining({ name: 'Report.md', verified: true })]);
    expect(result.checks.find((c) => c.id === 'prove-total')?.ok).toBe(true);
  });

  it('blocks truthfully when a required tool is missing and explains the prerequisite', async () => {
    const accountant = workflowForAgent('accountant')!;
    const result = await runAgentWorkflow(accountant, { runner: stubRunner, availableTools: ['calculator', 'manage_document'], now: NOW });
    expect(result.status).toBe('blocked');
    expect(result.missingPrerequisites.join(' ')).toContain('search_knowledge_base');
    expect(result.missingPrerequisites.join(' ')).toContain('statement_to_csv');
    expect(result.summary).toContain('Accounting project');
    expect(result.trace).toEqual([]);
    expect(result.artifacts).toEqual([]);
  });

  it('blocks an unknown agent instead of inventing a workflow', async () => {
    const result = await runWorkflowForAgent('unknown-agent', { runner: stubRunner });
    expect(result.status).toBe('blocked');
    expect(result.summary).toContain('No sample workflow');
  });

  it('fails when no verified artifact is produced, when a step fails, or when a tool is outside the approved set', async () => {
    const pm = workflowForAgent('product-manager')!;
    const noArtifact = await runAgentWorkflow(pm, { runner: async ({ tool }) => ({ ok: true, output: OUTPUTS[tool] ?? 'ok' }), now: NOW });
    expect(noArtifact.status).toBe('failed');
    expect(noArtifact.checks.find((c) => c.id === 'verified-artifact')).toMatchObject({ ok: false });
    expect(noArtifact.summary).toContain('No verified output artifact');

    const stepFails = await runAgentWorkflow(pm, { runner: async ({ tool }) => (tool === 'web_search' ? { ok: false, output: 'Search is offline' } : stubRunner({ tool, args: {} })), now: NOW });
    expect(stepFails.status).toBe('failed');
    expect(stepFails.summary).toContain('Search is offline');

    const throws = await runAgentWorkflow(pm, { runner: async () => { throw new Error('runner crashed'); }, now: NOW });
    expect(throws.status).toBe('failed');
    expect(throws.trace[0]).toMatchObject({ ok: false, result: 'runner crashed' });

    const rogue: AgentWorkflow = {
      id: 'rogue', agentId: 'x', title: 'Rogue step', goal: 'Try a tool outside the list', prerequisites: [], requiredTools: ['calculator'],
      minVerifiedArtifacts: 0, steps: [{ id: 'send', title: 'Send an email', tool: 'email' }],
    };
    const denied = await runAgentWorkflow(rogue, { runner: stubRunner, now: NOW });
    expect(denied.status).toBe('failed');
    expect(denied.checks[0].reason).toContain('outside this workflow\'s approved tools');
  });

  it('saves workflow runs as lab records with trace, artifacts, permissions and regression against earlier runs', async () => {
    const coder = workflowForAgent('coder')!;
    const passed = await runAgentWorkflow(coder, { runner: stubRunner, now: NOW });
    const run = workflowLabRun({ id: 'r1', at: 10, workflow: coder, result: passed, model: 'local-a', settings: '{}', prompt: 'You write code' });
    expect(run).toMatchObject({ workflowId: 'coder-fix-test', status: 'passed', score: 1, verified: true });
    expect(run.permissions).toEqual(['search_code', 'manage_document', 'coding_task', 'run_checks']);
    expect(run.artifacts).toHaveLength(2);
    expect(run.trace).toHaveLength(4);

    const failedResult = await runAgentWorkflow(coder, { runner: async ({ tool }) => (tool === 'run_checks' ? { ok: true, output: '1 failed' } : stubRunner({ tool, args: {} })), now: NOW });
    const failedRun = workflowLabRun({ id: 'r2', at: 20, workflow: coder, result: failedResult, model: 'local-a', settings: '{}', prompt: 'You write code' });
    const history = appendWorkflowRun([run], failedRun);
    expect(history[0].regression).toEqual({ previousScore: 1, delta: -1 });
    expect(regressionFor(history, 'r2')).toEqual({ previousScore: 1, delta: -1, regressed: true });
    const compared = compareLabModels(history);
    expect(compared).toEqual([{ model: 'local-a', runs: 2, passed: 1, averageScore: 0.5, verifiedArtifacts: 3, lastError: null }]);
  });
});
