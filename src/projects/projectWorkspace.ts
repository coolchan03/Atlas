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
  | 'github' | 'folders' | 'snapshots' | 'pinned' | 'actions';

export interface ProjectTool {
  id: string;
  label: string;
  sub: string;
  icon: string;
  /** Root-stack route; `projectId` is passed along. */
  route?: string;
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
    { id: 'clients', label: 'Clients and leads', sub: 'A project-only pipeline, deadlines, time, invoices, letters and pricing', icon: 'briefcase', route: 'MyPractice', testID: 'project-business-practice' },
    { id: 'books', label: 'Import statements', sub: 'Bank and card statements into the books, checked against their balances', icon: 'dollar-sign', route: 'AccountingImport' },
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

const ALL: ProjectPanel[] = ['tools', 'starts', 'conversations', 'study', 'notebook', 'courses', 'github', 'folders', 'snapshots', 'pinned', 'actions'];

const PRIMARY: Record<ProjectFocus, ProjectPanel[]> = {
  business: ['tools', 'starts', 'conversations', 'pinned', 'actions', 'folders'],
  coding: ['tools', 'github', 'starts', 'conversations', 'actions', 'folders'],
  learning: ['starts', 'study', 'conversations', 'notebook', 'courses', 'pinned', 'folders'],
  general: ['starts', 'conversations', 'folders', 'tools', 'pinned', 'snapshots', 'actions'],
};

const TITLES: Record<ProjectFocus, string> = { business: 'Business workspace', coding: 'Code workspace', learning: 'Study workspace', general: 'Project tools' };

export function projectLayout(kind?: ProjectKind | string): ProjectLayout {
  const focus = focusFor(kind);
  const primary = PRIMARY[focus].filter((p) => p !== 'tools' || TOOLS[focus].length > 0);
  return {
    focus,
    title: TITLES[focus],
    primary,
    secondary: ALL.filter((p) => !primary.includes(p) && (p !== 'tools' || TOOLS[focus].length > 0)),
    tools: TOOLS[focus],
    chatsFirst: focus !== 'business',
  };
}
