/**
 * Guided example workflows (audit H29): short, tested starting points for research, coding, documents, agent teams
 * and bank statements. Each one checks its real prerequisites first and says plainly what is missing instead of
 * letting a person start a flow that cannot finish. Pure, so every check is tested without a device.
 */
import type { PermissionScope } from './permissions';

export type GuidedWorkflowId = 'research' | 'coding' | 'documents' | 'agent-team' | 'bank-statement';

export interface GuidedWorkflowState {
  /** Tool ids switched on for this chat. */
  tools: string[];
  /** True when a text model is downloaded and can be loaded. */
  hasModel: boolean;
  /** True when the chat is inside a project. */
  hasProject: boolean;
  /** Number of available agents, including built-in ones. */
  agents?: number;
  /** True when the project is linked to GitHub. */
  hasGithubProject?: boolean;
}

export interface WorkflowPrerequisite {
  id: string;
  /** Plain words for what is needed. */
  label: string;
  ok: (state: GuidedWorkflowState) => boolean;
}

export interface GuidedWorkflow {
  id: GuidedWorkflowId;
  title: string;
  goal: string;
  detail: string;
  /** Tool ids the workflow uses. */
  tools: string[];
  steps: string[];
  /** A ready-to-send first message; the person can edit it. */
  starter: string;
  prerequisites: WorkflowPrerequisite[];
  /** Permission scopes the workflow can ask for, for the label on the start card. */
  scopes: PermissionScope[];
}

const needsModel: WorkflowPrerequisite = { id: 'model', label: 'Download and select a model', ok: (s) => s.hasModel };
const needsProject: WorkflowPrerequisite = { id: 'project', label: 'Open or create a project', ok: (s) => s.hasProject };

const needsTwoAgents: WorkflowPrerequisite = {
  id: 'agents',
  label: 'Have at least two agents available',
  ok: (state) => (state.agents ?? 0) >= 2,
};

export const GUIDED_WORKFLOWS: GuidedWorkflow[] = [
  {
    id: 'research',
    title: 'Research a question with sources',
    goal: 'Get an answer that names where each fact came from.',
    detail: 'Searches the web, reads the pages and compares them. Quick research is clearly marked as bounded; deep research reads more sources and lists them.',
    tools: ['web_search', 'read_url', 'deep_research'],
    steps: ['Start this chat; web search, read link and deep research are added for this chat.', 'Ask one clear question.', 'Open the cited pages to check key claims.'],
    starter: 'Research this question and cite your sources for each main point: ',
    prerequisites: [needsModel],
    scopes: ['read'],
  },
  {
    id: 'coding',
    title: 'Make a small code change and test it',
    goal: 'Change a project file and see the checks pass or fail with the real output.',
    detail: 'Uses the Coder tools: plan, search, edit, run checks. Each command that runs on your computer asks first.',
    tools: ['coding_task', 'run_code', 'run_checks'],
    steps: ['Start this chat; the Coder tools are added for this chat, or use the Coder agent.', 'Describe one small change and the expected result.', 'Read the changed files and the test output.'],
    starter: 'Make this small change and run the checks: ',
    prerequisites: [needsModel],
    scopes: ['modify', 'execute'],
  },
  {
    id: 'documents',
    title: 'Work on a project document',
    goal: 'Read, edit or create a document in a project and keep earlier versions.',
    detail: 'Uses the project knowledge base and the document tools. The document stays in the project so later chats can find it.',
    tools: ['manage_document'],
    steps: ['Open a project and add or pick a document.', 'Ask for the change in plain words.', 'Check the preview or diff before you keep it.'],
    starter: 'Edit this project document and show me what changed: ',
    prerequisites: [needsModel, needsProject],
    scopes: ['read', 'modify'],
  },
  {
    id: 'agent-team',
    title: 'Run a small agent team',
    goal: 'Split one task between an author and a reviewer, or parallel workers, and get one checked result.',
    detail: 'Members get their own prompts, tools and limits. Each step is saved, so an interrupted run can resume without repeating finished actions.',
    tools: [],
    steps: ['Open Agents and pick a team preset.', 'Write one task with a clear finish line.', 'Review the final deliverable and the open findings.'],
    starter: 'Plan and produce this, then review it before you finish: ',
    prerequisites: [needsModel, needsTwoAgents],
    scopes: ['read', 'modify'],
  },
  {
    id: 'bank-statement',
    title: 'Turn a bank statement into a table',
    goal: 'Convert statement text into rows and check the totals against the source.',
    detail: 'The conversion helper reads statement text, not bank PDF pictures. A PDF that is a scan needs OCR first; statements balance only when the source totals match.',
    tools: ['statement_to_csv', 'manage_document'],
    steps: ['Paste the statement text or attach a text-readable file.', 'Ask for the table and the closing balance check.', 'Review flagged or unmatched rows before using them.'],
    starter: 'Convert this bank statement to rows and check the totals: ',
    prerequisites: [needsModel],
    scopes: ['read', 'modify', 'finance'],
  },
];

/** The prerequisite labels that are not met right now. Empty means the workflow can start. */
export function missingPrerequisites(workflow: GuidedWorkflow, state: GuidedWorkflowState): string[] {
  return workflow.prerequisites.filter((item) => !item.ok(state)).map((item) => item.label);
}

export function workflowReadiness(workflow: GuidedWorkflow, state: GuidedWorkflowState): { ready: boolean; missing: string[] } {
  const missing = missingPrerequisites(workflow, state);
  return { ready: missing.length === 0, missing };
}

/** The workflow's tools that are missing from the state, in the order the workflow lists them. */
export function missingWorkflowTools(workflow: GuidedWorkflow, state: GuidedWorkflowState): string[] {
  return workflow.tools.filter((id) => !state.tools.includes(id));
}

/** The Chat route params for a workflow: its starter text, plus its tools added for that chat only. */
export function workflowChatParams(workflow: GuidedWorkflow): { starter: string; scopedTools?: string[] } {
  return workflow.tools.length
    ? { starter: workflow.starter, scopedTools: [...workflow.tools] }
    : { starter: workflow.starter };
}

export const workflowById = (id: GuidedWorkflowId): GuidedWorkflow => GUIDED_WORKFLOWS.find((w) => w.id === id)!;
