/**
 * Real task scenarios for built-in agents (audit AG13 and AG19). A workflow runs steps through a tool runner,
 * records a trace, checks each result, requires a verified artifact and blocks truthfully when a tool or project
 * setup is missing. It never reports a step as done without a result from the runner.
 */
import type { LabArtifact, LabCheck, LabTraceEntry } from './agentLab';

export interface WorkflowToolResult { ok: boolean; output: string; artifact?: LabArtifact }
export type WorkflowToolRunner = (call: { tool: string; args: Record<string, unknown> }) => Promise<WorkflowToolResult>;

export interface WorkflowStep {
  id: string;
  title: string;
  tool?: string;
  args?: Record<string, unknown>;
  /** Returns true when the step result is acceptable, or a reason string when it is not. */
  check?: (output: string, artifacts: LabArtifact[]) => boolean | string;
}

export interface AgentWorkflow {
  id: string;
  agentId: string;
  title: string;
  goal: string;
  /** Plain-language setup the person needs when a required tool is missing. */
  prerequisites: string[];
  requiredTools: string[];
  steps: WorkflowStep[];
  /** How many verified artifacts a passing run must produce. */
  minVerifiedArtifacts: number;
}

export interface WorkflowRunOptions {
  runner?: WorkflowToolRunner;
  /** Tools the agent really has in this chat; omit to trust the workflow definition. */
  availableTools?: string[];
  now?: () => number;
}

export interface WorkflowRunResult {
  workflowId: string;
  agentId: string;
  status: 'passed' | 'failed' | 'blocked';
  trace: LabTraceEntry[];
  artifacts: LabArtifact[];
  checks: LabCheck[];
  missingPrerequisites: string[];
  summary: string;
  durationMs: number;
}

const nonEmpty = (output: string): boolean | string => (output.trim().length > 0 ? true : 'The tool returned no result.');
const hasPass = (output: string): boolean | string => (/pass|passed|ok\b|0 fail/i.test(output) ? true : 'The test run did not report a passing result.');

function stepCheck(step: WorkflowStep, output: string, artifacts: LabArtifact[]): LabCheck {
  if (!step.check) return { id: step.id, ok: output.trim().length > 0, reason: output.trim().length > 0 ? 'Step returned a result.' : 'The tool returned no result.' };
  const verdict = step.check(output, artifacts);
  return { id: step.id, ok: verdict === true, reason: verdict === true ? 'Step check passed.' : String(verdict) };
}

function permissionCheck(workflow: AgentWorkflow, step: WorkflowStep): LabCheck | null {
  if (!step.tool) return null;
  if (workflow.requiredTools.includes(step.tool)) return null;
  return { id: `${step.id}-permission`, ok: false, reason: `The step tried to use "${step.tool}", which is outside this workflow's approved tools.` };
}

interface BlockedInput { workflow: AgentWorkflow; missing: string[]; started: number; now: () => number }

function blockedResult({ workflow, missing, started, now }: BlockedInput): WorkflowRunResult {
  const prereq = workflow.prerequisites.length ? ` ${workflow.prerequisites.join(' ')}` : '';
  return {
    workflowId: workflow.id, agentId: workflow.agentId, status: 'blocked',
    trace: [], artifacts: [], checks: missing.map((tool) => ({ id: `tool-${tool}`, ok: false, reason: `Missing required tool "${tool}".` })),
    missingPrerequisites: missing.map((tool) => `Missing required tool "${tool}".`),
    summary: `Blocked: ${workflow.title} needs tool${missing.length === 1 ? '' : 's'} ${missing.join(', ')} that this chat does not have.${prereq}`.trim(),
    durationMs: Math.max(0, now() - started),
  };
}

interface RunState {
  trace: LabTraceEntry[];
  artifacts: LabArtifact[];
  checks: LabCheck[];
  failed: string | null;
}

interface StepContext { workflow: AgentWorkflow; runner?: WorkflowToolRunner; state: RunState; now: () => number }

function failStep(state: RunState, check: LabCheck): false {
  state.checks.push(check);
  state.failed = check.reason;
  return false;
}

async function runStep(step: WorkflowStep, ctx: StepContext): Promise<boolean> {
  const { workflow, runner, state, now } = ctx;
  const denied = permissionCheck(workflow, step);
  if (denied) return failStep(state, denied);
  if (!step.tool) {
    const onlyCheck = stepCheck(step, '', state.artifacts);
    if (!onlyCheck.ok) return failStep(state, onlyCheck);
    state.checks.push(onlyCheck);
    return true;
  }
  if (!runner) return failStep(state, { id: step.id, ok: false, reason: 'No tool runner is available for this workflow run.' });
  const started = now();
  try {
    const result = await runner({ tool: step.tool, args: step.args ?? {} });
    state.trace.push({ tool: step.tool, args: step.args, ok: result.ok, result: result.output.slice(0, 1000), durationMs: Math.max(0, now() - started) });
    if (result.artifact) state.artifacts.push(result.artifact);
    if (!result.ok) return failStep(state, { id: step.id, ok: false, reason: result.output.trim() || `${step.tool} failed.` });
    const check = stepCheck(step, result.output, state.artifacts);
    if (!check.ok) return failStep(state, check);
    state.checks.push(check);
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    state.trace.push({ tool: step.tool, args: step.args, ok: false, result: reason, durationMs: Math.max(0, now() - started) });
    return failStep(state, { id: step.id, ok: false, reason });
  }
}

/** Run a workflow with the given runner and tools. Pure apart from the injected runner. */
export async function runAgentWorkflow(workflow: AgentWorkflow, options: WorkflowRunOptions = {}): Promise<WorkflowRunResult> {
  const now = options.now ?? (() => Date.now());
  const started = now();
  if (options.availableTools) {
    const missing = workflow.requiredTools.filter((tool) => !options.availableTools!.includes(tool));
    if (missing.length) return blockedResult({ workflow, missing, started, now });
  }
  const state: RunState = { trace: [], artifacts: [], checks: [], failed: null };
  for (const step of workflow.steps) {
    const ok = await runStep(step, { workflow, runner: options.runner, state, now });
    if (!ok) break;
  }
  const verified = state.artifacts.filter((a) => a.verified);
  if (!state.failed) {
    const enoughArtifacts = verified.length >= workflow.minVerifiedArtifacts;
    state.checks.push({ id: 'verified-artifact', ok: enoughArtifacts, reason: enoughArtifacts ? `${verified.length} verified artifact${verified.length === 1 ? '' : 's'} produced.` : 'No verified output artifact was produced.' });
    if (!enoughArtifacts) state.failed = 'No verified output artifact was produced.';
  }
  const passed = !state.failed;
  const status = passed ? 'passed' : 'failed';
  const toolsUsed = [...new Set(state.trace.map((t) => t.tool))];
  const summary = passed
    ? `Completed: ${workflow.title}. ${verified.length} verified artifact${verified.length === 1 ? '' : 's'} (${verified.map((a) => a.name).join(', ')}); tools used: ${toolsUsed.join(', ') || 'none'}.`
    : `Not completed: ${workflow.title}. ${state.failed ?? 'A step failed.'}`;
  return {
    workflowId: workflow.id, agentId: workflow.agentId, status,
    trace: state.trace, artifacts: state.artifacts, checks: state.checks,
    missingPrerequisites: [], summary, durationMs: Math.max(0, now() - started),
  };
}

const wf = (workflow: AgentWorkflow): AgentWorkflow => workflow;

/** Verified artifact helper for runners. */
export const verifiedArtifact = (name: string, kind: LabArtifact['kind'], summary: string): LabArtifact => ({ name, kind, summary, verified: true });

export const AGENT_WORKFLOWS: AgentWorkflow[] = [
  wf({
    id: 'shelly-week-plan', agentId: 'phone-assistant', title: 'Plan the week from the calendar',
    goal: 'Read the calendar, set a step plan and put the weekly plan in Approvals for review.',
    prerequisites: ['Calendar access is needed on Android; on other builds the calendar tools report that they are unavailable.'],
    requiredTools: ['calendar_events', 'work_plan', 'queue_for_approval'], minVerifiedArtifacts: 1,
    steps: [
      { id: 'read-calendar', title: 'Read calendar events', tool: 'calendar_events', args: { action: 'list' }, check: nonEmpty },
      { id: 'set-plan', title: 'Set the step plan', tool: 'work_plan', args: { action: 'set', goal: 'Plan the week', steps: ['Check the calendar', 'Group tasks by day', 'Put the plan in Approvals'] } },
      { id: 'queue-plan', title: 'Queue the plan for review', tool: 'queue_for_approval', args: { title: 'Weekly plan', content: 'Draft plan from the calendar' } },
    ],
  }),
  wf({
    id: 'accountant-reconcile', agentId: 'accountant', title: 'Reconcile a bank statement to the books',
    goal: 'Grounded in the project records: convert the statement, prove the arithmetic, and write a reconciliation report with evidence.',
    prerequisites: ['Open an Accounting project with the bank statement and ledger documents so search_knowledge_base, statement_to_csv and manage_document are all available.'],
    requiredTools: ['search_knowledge_base', 'statement_to_csv', 'calculator', 'manage_document'], minVerifiedArtifacts: 1,
    steps: [
      { id: 'find-policy', title: 'Read the project records', tool: 'search_knowledge_base', args: { query: 'bank statement reconciliation' }, check: (out) => (/no results/i.test(out) ? 'The project knowledge base has no matching records.' : nonEmpty(out)) },
      { id: 'convert-statement', title: 'Convert the statement to rows', tool: 'statement_to_csv', args: { statement: 'Date,Description,Amount\n2026-01-02,Client payment,1200.50\n2026-01-03,Supplies,-1200.50' }, check: (out) => (/\d/.test(out) ? true : 'The statement was not converted to rows with amounts.') },
      { id: 'prove-total', title: 'Prove the arithmetic with the calculator', tool: 'calculator', args: { expression: '1200.50 - 1200.50' }, check: (out) => (out.includes('0') ? true : 'The calculator did not return the expected total.') },
      { id: 'write-report', title: 'Write the reconciliation report', tool: 'manage_document', args: { action: 'write', name: 'Reconciliation report.md', content: 'Matched: 1. Unmatched: 0. Difference: 0.00.' } },
    ],
  }),
  wf({
    id: 'coder-fix-test', agentId: 'coder', title: 'Fix a failing test and prove it',
    goal: 'Find the failing code, edit it, run the tests and return the diff and the real test log.',
    prerequisites: ['Coding chats add the Coder core tools. Running tests needs the sandbox or the Windows shell.'],
    requiredTools: ['search_code', 'manage_document', 'coding_task', 'run_checks'], minVerifiedArtifacts: 2,
    steps: [
      { id: 'find-code', title: 'Find the failing function', tool: 'search_code', args: { query: 'formatTotal' }, check: nonEmpty },
      { id: 'read-code', title: 'Read the file before editing', tool: 'manage_document', args: { action: 'read', path: 'src/total.ts' }, check: nonEmpty },
      { id: 'edit-code', title: 'Apply the smallest fix', tool: 'coding_task', args: { task: 'Fix the rounding in formatTotal and keep unrelated code unchanged.' }, check: nonEmpty },
      { id: 'run-tests', title: 'Run the tests', tool: 'run_checks', args: { test_command: 'npm test' }, check: hasPass },
    ],
  }),
  wf({
    id: 'cody-security-review', agentId: 'security-reviewer', title: 'Security review with evidence',
    goal: 'Read the code, report only real problems with file evidence and a concrete fix, and save the report.',
    prerequisites: ['Give Cody the file or code to review, or a project folder that holds it.'],
    requiredTools: ['manage_document'], minVerifiedArtifacts: 1,
    steps: [
      { id: 'read-code', title: 'Read the code under review', tool: 'manage_document', args: { action: 'read', path: 'src/server.ts' }, check: nonEmpty },
      { id: 'write-report', title: 'Write the review report', tool: 'manage_document', args: { action: 'write', name: 'Security review.md', content: 'Findings with location, impact and fix.' }, check: (out) => (/error|failed/i.test(out) ? out : true) },
    ],
  }),
  wf({
    id: 'product-manager-plan', agentId: 'product-manager', title: 'Write a first-version product plan',
    goal: 'Check the market, then write a short plan with who it serves, the first job, what to leave out and how to measure success.',
    prerequisites: ['Web search is optional; the plan can be written without it.'],
    requiredTools: ['web_search', 'manage_document'], minVerifiedArtifacts: 1,
    steps: [
      { id: 'market-check', title: 'Check existing alternatives', tool: 'web_search', args: { query: 'small business bookkeeping software alternatives' }, check: nonEmpty },
      { id: 'write-plan', title: 'Write the plan file', tool: 'manage_document', args: { action: 'write', name: 'First version plan.md', content: 'Who it serves; first job; smallest feature set; leave out; riskiest assumption; success measure.' }, check: nonEmpty },
    ],
  }),
  wf({
    id: 'writer-chapter', agentId: 'writer', title: 'Draft a chapter and save it in the book project',
    goal: 'Check the writing, append the chapter to the project book document and keep the story bible current.',
    prerequisites: ['Open a Writing project chat so update_project_document and save_story_bible are added to the Writer.'],
    requiredTools: ['check_writing_style', 'update_project_document', 'save_story_bible'], minVerifiedArtifacts: 1,
    steps: [
      { id: 'style-check', title: 'Check the chapter text', tool: 'check_writing_style', args: { text: 'Mara opened the door and the harbor wind carried salt and old rope.' }, check: nonEmpty },
      { id: 'append-chapter', title: 'Append the chapter', tool: 'update_project_document', args: { name: 'Book so far.md', mode: 'append', content: '## Chapter 1\nThe harbor wind carried salt and old rope.' }, check: nonEmpty },
      { id: 'update-bible', title: 'Update the story bible', tool: 'save_story_bible', args: { section: 'characters', content: 'Mara: harbor pilot.' } },
    ],
  }),
  wf({
    id: 'growth-marketer-outreach', agentId: 'growth-marketer', title: 'Plan honest outreach with draft copy',
    goal: 'Check where customers look, draft copy in files for the person to send themselves, and never use a send tool.',
    prerequisites: ['Drafts stay in files; nothing is sent or posted.'],
    requiredTools: ['web_search', 'manage_document'], minVerifiedArtifacts: 1,
    steps: [
      { id: 'find-channels', title: 'Find where customers look', tool: 'web_search', args: { query: 'local bookkeeping clients small business' }, check: nonEmpty },
      { id: 'write-drafts', title: 'Write outreach drafts', tool: 'manage_document', args: { action: 'write', name: 'Outreach drafts.md', content: 'Channel, audience, offer, draft message, measure.' }, check: nonEmpty },
    ],
  }),
];

export function workflowForAgent(agentId: string): AgentWorkflow | undefined {
  return AGENT_WORKFLOWS.find((w) => w.agentId === agentId);
}

/** The agent's real tools in a chat (or a project chat), for blocking a workflow truthfully when setup is missing. */
export function availableToolsFor(agentId: string, projectId?: string | null): string[] {
  try {
    const { toolsForConversation } = require('../services/tools/chatTools') as typeof import('../services/tools/chatTools');
    return toolsForConversation(projectId ? { agentId, projectId } : { agentId });
  } catch { return []; }
}

/** Run the built-in workflow for an agent against the tools it really has in this chat. */
export async function runWorkflowForAgent(agentId: string, options: WorkflowRunOptions & { projectId?: string | null } = {}): Promise<WorkflowRunResult> {
  const workflow = workflowForAgent(agentId);
  if (!workflow) {
    return { workflowId: 'none', agentId, status: 'blocked', trace: [], artifacts: [], checks: [], missingPrerequisites: [`No sample workflow is defined for ${agentId}.`], summary: `No sample workflow is defined for ${agentId}.`, durationMs: 0 };
  }
  const availableTools = options.availableTools ?? availableToolsFor(agentId, options.projectId);
  return runAgentWorkflow(workflow, { ...options, availableTools });
}
