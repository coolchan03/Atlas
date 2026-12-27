/**
 * How a project's page is arranged for what the project is for (UI/UX spec part 9). The kind already decides a project's
 * instructions, agent, skills and tools (projectTypes.ts, chatTools.ts); this decides what its page puts first.
 *
 * - Business and accounting: clients, books, reports, tasks and knowledge first.
 * - Coding: code (coding chat, sandbox, repo), artifacts and task results first.
 * - School, research and writing: study tools, notebooks and documents first.
 * - General, work and therapy: conversations, files and tasks first.
 *
 * Nothing is removed: panels a kind does not put first are listed under "More for this project". Pure data, one engine.
 */
import type { ProjectKind } from './projectTypes';

export type ProjectFocus = 'business' | 'coding' | 'learning' | 'general';

export type ProjectPanel =
  | 'tools' // the kind's own workspace tools (below)
  | 'starts' // quick starts
  | 'conversations' // chats and the knowledge base, side by side when there is room
  | 'study' | 'notebook' | 'courses'
  | 'github' | 'folders' | 'snapshots' | 'pinned' | 'actions' | 'widgets' | 'overview';

export interface ProjectTool {
  id: string;
  label: string;
  sub: string;
  icon: string;
  /** Root-stack route; `projectId` is passed along. */
  route?: string;
  /** Extra route params, added to `projectId`. */
  params?: Record<string, unknown>;
  /** A tool that runs code instead of opening a screen. */
  action?: 'coding-chat';
  /** Kept from the screen's earlier layout so existing links and tests still find it. */
  testID?: string;
}

export interface ProjectLayout { focus: ProjectFocus; title: string; primary: ProjectPanel[]; secondary: ProjectPanel[]; tools: ProjectTool[]; chatsFirst: boolean }

export function focusFor(kind?: ProjectKind | string): ProjectFocus {
  switch (kind) {
    case 'business': case 'accounting': return 'business';
    case 'coding': return 'coding';
    case 'school': case 'research': case 'writing': return 'learning';
    default: return 'general';
  }
}

const TASKS: ProjectTool = { id: 'tasks', label: 'Tasks', sub: 'Running, waiting and failed jobs, and scheduled tasks', icon: 'check-square', route: 'TaskCenter' };

const TOOLS: Record<ProjectFocus, ProjectTool[]> = {
  business: [
    { id: 'clients', label: 'My practice', sub: 'Clients and leads, deadlines, time, invoices, letters and pricing for this business only', icon: 'briefcase', route: 'MyPractice', testID: 'project-business-practice' },
    { id: 'outreach', label: 'Sales outreach', sub: 'Find prospects, draft personal email and track replies; nothing sends without your OK', icon: 'send', route: 'Outreach', testID: 'project-business-outreach' },
    { id: 'books', label: 'Import statements', sub: 'Bank and card statements into the books, checked against their balances', icon: 'dollar-sign', route: 'Workflows', params: { job: 'accountant' } },
    { id: 'reports', label: 'Reports and decks', sub: 'Financial reports and presentations, exported to PDF', icon: 'bar-chart-2', route: 'Presentations' },
    TASKS,
  ],
  coding: [
    { id: 'coding-chat', label: 'Coding chat', sub: 'Every message is a coding task in this project', icon: 'code', action: 'coding-chat' },
    { id: 'sandbox', label: 'Code sandbox', sub: 'Write code and run it on this device', icon: 'terminal', route: 'CodeSandbox' },
    { id: 'artifacts', label: 'Artifacts', sub: 'Code, pages and documents made in this project', icon: 'layers', route: 'Artifacts' },
    { id: 'rules', label: 'Coding rules', sub: 'The rules every coding task here follows', icon: 'list', route: 'CodingRules' },
    { ...TASKS, label: 'Tasks and results', sub: 'Long jobs, checks and test runs, with their results' },
  ],
  learning: [],
  general: [TASKS],
};

const ALL: ProjectPanel[] = ['overview', 'tools', 'widgets', 'starts', 'conversations', 'study', 'notebook', 'courses', 'github', 'folders', 'snapshots', 'pinned', 'actions'];

const PRIMARY: Record<ProjectFocus, ProjectPanel[]> = {
  business: ['overview', 'tools', 'widgets', 'starts', 'conversations', 'pinned', 'actions', 'folders'],
  coding: ['overview', 'tools', 'widgets', 'github', 'starts', 'conversations', 'actions', 'folders'],
  learning: ['overview', 'starts', 'study', 'widgets', 'conversations', 'notebook', 'courses', 'pinned', 'folders'],
  general: ['overview', 'starts', 'conversations', 'folders', 'tools', 'widgets', 'pinned', 'snapshots', 'actions'],
};

const TITLES: Record<ProjectFocus, string> = { business: 'Business workspace', coding: 'Code workspace', learning: 'Study workspace', general: 'Project tools' };

export function projectLayout(kind?: ProjectKind | string): ProjectLayout {
  const focus = focusFor(kind);
  // A writing project shows its actions up front, so a book can be started from the project page.
  const base = PRIMARY[focus];
  const ordered = kind === 'writing' ? base.flatMap((p) => (p === 'overview' ? [p, 'actions' as const] : [p])) : base;
  const primary = ordered.filter((p) => p !== 'tools' || TOOLS[focus].length > 0);
  return {
    focus,
    title: TITLES[focus],
    primary,
    secondary: ALL.filter((p) => !primary.includes(p) && (p !== 'tools' || TOOLS[focus].length > 0)),
    tools: TOOLS[focus],
    chatsFirst: focus !== 'business',
  };
}

export interface OverviewTile { id: 'chats' | 'artifacts' | 'tasks' | 'knowledge'; label: string; value: string; icon: string }

/** Counts for the project overview, from the stores the app already keeps. A task belongs to the project when its link says so. */
export function projectOverview(projectId: string, { conversations, artifacts, tasks }: {
  conversations: Array<{ projectId?: string | null }>;
  artifacts: Array<{ source?: { projectId?: string } }>;
  tasks: Array<{ status: string; link?: { params?: Record<string, unknown> } }>;
}): OverviewTile[] {
  const chats = conversations.filter((c) => c.projectId === projectId).length;
  const made = artifacts.filter((a) => a.source?.projectId === projectId).length;
  const working = tasks.filter((t) => t.link?.params?.projectId === projectId && (t.status === 'running' || t.status === 'queued')).length;
  return [
    { id: 'chats', label: chats === 1 ? 'Conversation' : 'Conversations', value: String(chats), icon: 'message-square' },
    { id: 'artifacts', label: made === 1 ? 'Artifact' : 'Artifacts', value: String(made), icon: 'layers' },
    { id: 'tasks', label: 'Running tasks', value: String(working), icon: 'check-square' },
    { id: 'knowledge', label: 'Files and notes', value: 'Open', icon: 'book' },
  ];
}
