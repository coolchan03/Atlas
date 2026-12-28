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
  /** Short title for the starter row. */
  title: string;
  /** One short line under the title. */
  preview: string;
  goal: string;
  /** The expanded detail shown before work starts: what it uses and what it needs. */
  detail: string;
  /** Feather icon name for the row. */
  icon: string;
  /** Tool ids the workflow uses. */
  tools: string[];
  steps: string[];
  /** A ready-to-send first message; the person can edit it. */
  starter: string;
  prerequisites: WorkflowPrerequisite[];
  /** Permission scopes the workflow can ask for, shown before execution. */
  scopes: PermissionScope[];
}

const needsModel: WorkflowPrerequisite = { id: 'model', label: 'Download and select a model', ok: (s) => s.hasModel };
const needsProject: WorkflowPrerequisite = { id: 'project', label: 'Open or create a project', ok: (s) => s.hasProject };

const needsTwoAgents: WorkflowPrerequisite = {
  id: 'agents',
  label: 'Have at least two agents available',
  ok: (state) => (state.agents ?? 0) >= 2,
};

export const GUIDED_WORKFLOW_IDS: GuidedWorkflowId[] = ['research', 'coding', 'documents', 'agent-team', 'bank-statement'];

export const GUIDED_WORKFLOWS: GuidedWorkflow[] = [
  {
    id: 'research',
    title: 'Research',
    preview: 'Answer with sources',
    goal: 'Get an answer that names where each fact came from.',
    detail: 'Searches the web and reads the pages. Browsing must be on. Each main point cites the source it came from.',
    icon: 'search',
    tools: ['web_search', 'read_url', 'deep_research'],
    steps: ['Start this chat; web search, read link and deep research are added for this chat.', 'Ask one clear question.', 'Open the cited pages to check key claims.'],
    starter: 'Research this question and cite your sources for each main point: ',
    prerequisites: [needsModel],
    scopes: ['read'],
  },
  {
    id: 'coding',
    title: 'Code change',
    preview: 'Edit and run tests',
    goal: 'Change a project file and see the checks pass or fail with the real output.',
    detail: 'Uses the Coder tools to plan, search and edit files in the project folder, then runs the project test command. Commands ask before they run.',
    icon: 'code',
    tools: ['coding_task', 'run_code', 'run_checks'],
    steps: ['Start this chat; the Coder tools are added for this chat, or use the Coder agent.', 'Describe one small change and the expected result.', 'Read the changed files and the test output.'],
    starter: 'Make this small change and run the checks: ',
    prerequisites: [needsModel],
    scopes: ['modify', 'execute'],
  },
  {
    id: 'documents',
    title: 'Document',
    preview: 'Create or revise a file',
    goal: 'Read, edit or create a document in a project and keep earlier versions.',
    detail: 'Uses project documents and the knowledge base. You pick the document; earlier versions stay in the project.',
    icon: 'file-text',
    tools: ['manage_document'],
    steps: ['Open a project and add or pick a document.', 'Ask for the change in plain words.', 'Check the preview or diff before you keep it.'],
    starter: 'Edit this project document and show me what changed: ',
    prerequisites: [needsModel, needsProject],
    scopes: ['read', 'modify'],
  },
  {
    id: 'agent-team',
    title: 'Agent team',
    preview: 'Draft and review together',
    goal: 'Split one task between an author and a reviewer, or parallel workers, and get one checked result.',
    detail: 'Splits one task between an author and a reviewer, or parallel workers. Each member has its own prompt, tools, model and limits. Needs two agents.',
    icon: 'users',
    tools: [],
    steps: ['Open Agents and pick a team preset.', 'Write one task with a clear finish line.', 'Review the final deliverable and the open findings.'],
    starter: 'Plan and produce this, then review it before you finish: ',
    prerequisites: [needsModel, needsTwoAgents],
    scopes: ['read', 'modify'],
  },
  {
    id: 'bank-statement',
    title: 'Bank statement',
    preview: 'Check the totals in a table',
    goal: 'Convert statement text into rows and check the totals against the source.',
    detail: 'Reads statement text, not bank PDF pictures. A PDF that is a scan needs OCR first; statements balance only when the source totals match.',
    icon: 'grid',
    tools: ['statement_to_csv', 'manage_document'],
    steps: ['Paste the statement text or attach a text-readable file.', 'Ask for the table and the closing balance check.', 'Review flagged or unmatched rows before using them.'],
    starter: 'Convert this bank statement to rows and check the totals: ',
    prerequisites: [needsModel],
    scopes: ['read', 'modify', 'finance'],
  },
];

/** True for a saved starter id that still exists. */
export function isGuidedWorkflowId(value: unknown): value is GuidedWorkflowId {
  return typeof value === 'string' && (GUIDED_WORKFLOW_IDS as string[]).includes(value);
}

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

/** Templates whose title, preview, detail or goal contains the search words. An empty search shows all. */
export function filterGuidedWorkflows(query: string, workflows: readonly GuidedWorkflow[] = GUIDED_WORKFLOWS): GuidedWorkflow[] {
  const words = query.trim().toLowerCase();
  if (!words) return [...workflows];
  return workflows.filter((workflow) =>
    [workflow.title, workflow.preview, workflow.detail, workflow.goal].some((text) => text.toLowerCase().includes(words)));
}

export interface StarterSection {
  id: 'recent' | 'favorites' | 'all' | 'results';
  title: string;
  items: GuidedWorkflow[];
}

/**
 * The sections shown in "See all": recent starters first, then favorites, then every template. A search shows one
 * results list instead. Saved ids that no longer exist are skipped, so stale preferences never break the list.
 */
export function buildStarterSections(
  favorites: readonly GuidedWorkflowId[],
  recents: readonly GuidedWorkflowId[],
  query = '',
): StarterSection[] {
  if (query.trim()) return [{ id: 'results', title: 'Results', items: filterGuidedWorkflows(query) }];
  const sections: StarterSection[] = [];
  const seenRecent = new Set<GuidedWorkflowId>();
  const recentItems: GuidedWorkflow[] = [];
  for (const id of recents) {
    const workflow = GUIDED_WORKFLOWS.find((item) => item.id === id);
    if (!workflow || seenRecent.has(id)) continue;
    seenRecent.add(id);
    recentItems.push(workflow);
  }
  if (recentItems.length > 0) sections.push({ id: 'recent', title: 'Recent', items: recentItems });
  const favoriteItems = GUIDED_WORKFLOWS.filter((workflow) => favorites.includes(workflow.id));
  if (favoriteItems.length > 0) sections.push({ id: 'favorites', title: 'Favorites', items: favoriteItems });
  sections.push({ id: 'all', title: 'All templates', items: [...GUIDED_WORKFLOWS] });
  return sections;
}
