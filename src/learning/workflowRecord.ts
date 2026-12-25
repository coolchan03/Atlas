import { regressionFor, type LabRun } from './agentLab';
import type { AgentWorkflow, WorkflowRunResult } from './agentWorkflows';

export interface WorkflowRecordInput {
  id: string;
  at: number;
  workflow: AgentWorkflow;
  result: WorkflowRunResult;
  model: string;
  settings: string;
  prompt: string;
}

/** Convert a workflow result into a saved lab run (same shape as graded answer runs, plus trace and artifacts). */
export function workflowLabRun(input: WorkflowRecordInput): LabRun {
  const { workflow, result } = input;
  const passed = result.status === 'passed';
  const verified = passed && result.artifacts.some((a) => a.verified);
  const failed = result.checks.filter((c) => !c.ok);
  const run: LabRun = {
    id: input.id, at: input.at,
    test: { question: workflow.title, expected: result.checks.map((c) => c.id).join('\n') },
    prompt: input.prompt.slice(0, 6000), model: input.model, settings: input.settings,
    durationMs: result.durationMs, answer: result.summary,
    score: result.status === 'blocked' ? null : passed ? 1 : 0,
    missing: result.status === 'blocked' ? [...result.missingPrerequisites] : failed.map((c) => c.reason),
    ...(result.status === 'blocked' ? { error: result.summary } : {}),
    workflowId: workflow.id, status: result.status,
    trace: result.trace, artifacts: result.artifacts, checks: result.checks, verified,
    permissions: [...new Set(result.trace.map((t) => t.tool))],
  };
  return run;
}

/** Add a workflow run to a history and attach its regression against the previous run of the same task. */
export function appendWorkflowRun(history: LabRun[] | undefined, run: LabRun, limit = 5): LabRun[] {
  const next = [run, ...(history ?? [])].slice(0, Math.max(limit, 1));
  const regression = regressionFor(next, run.id);
  if (regression.previousScore !== null || regression.delta !== null) {
    next[0] = { ...run, regression: { previousScore: regression.previousScore, delta: regression.delta } };
  }
  return next;
}
