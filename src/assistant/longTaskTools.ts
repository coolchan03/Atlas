/**
 * Tools that start long-running work from any chat: writing a whole book and a Long run over a project's documents.
 * The work carries on in the background after the tool returns, and progress shows in Long tasks, Tasks and the project.
 */
import type { ToolDefinition } from '../services/tools/types';

export const LONG_TASK_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'write_book',
    name: 'write_book',
    displayName: 'Write a book',
    icon: 'book-open',
    description: 'Start writing a whole book in the background: story bible, outline, three drafts, final copy, then two rounds of editor review and revision. Every stage is saved as a document in the project. Use it after you and the person have agreed what the story is about: pass that agreed idea. In a writing project that has a story bible with content, the book starts from the bible at the outline stage. In a project, its chats and documents are used when no idea is given. In a chat outside a project, what was discussed in this chat is used when no idea is given. If there is no story to use, ask for the idea first. It asks the person before starting.',
    parameters: {
      title: { type: 'string', description: 'The book title. Defaults to the project name or "My book".' },
      idea: { type: 'string', description: 'What the book is about, the premise or instructions. With no idea, the open project chats and files are used.' },
      projectId: { type: 'string', description: 'Optional project id to save the book in. Defaults to the open project, or a new writing project.' },
    },
  },
  {
    id: 'start_long_run',
    name: 'start_long_run',
    displayName: 'Start a long run',
    icon: 'layers',
    description: 'Start a Long run in the background: one instruction done over many documents of the open project (or projectId), one document at a time, with a report at the end. Give the instruction, for example "Summarize each in plain English" or "List every deadline". The person can pause, resume or cancel it in Long tasks or Tasks. It asks the person before starting.',
    parameters: {
      instruction: { type: 'string', description: 'What to do with each document.', required: true },
      projectId: { type: 'string', description: 'Optional project id whose documents to use. Defaults to the open project.' },
    },
  },
];

/** True for the two long-task tools, used by the permission group and tests. */
export const LONG_TASK_TOOL_IDS = LONG_TASK_TOOL_SPECS.map((spec) => spec.id);

type Ctx = { projectId?: string; conversationId?: string };

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Writes a book from an idea or from the open project's notes, in the background. Returns what to tell the person. */
export async function runWriteBookTool(args: Record<string, unknown>, context?: Ctx): Promise<string> {
  const { useProjectStore } = require('../stores/projectStore') as typeof import('../stores/projectStore');
  const title = clean(args.title);
  const idea = clean(args.idea);
  let projectId = clean(args.projectId) || context?.projectId || '';
  if (projectId && !useProjectStore.getState().projects.some((p) => p.id === projectId)) {
    return 'That project was not found. Open the project or give its id again.';
  }
  const { startBookFromProject, gatherConversation } = require('../writing/projectActions') as typeof import('../writing/projectActions');
  const { runBook } = require('../book/bookRun') as typeof import('../book/bookRun');
  // Outside a project, the talk in this chat is the story idea, so a book starts from what was already discussed.
  const talked = projectId ? null : gatherConversation(context?.conversationId);
  const bookIdea = idea || talked?.text || '';
  if (!projectId) {
    if (!bookIdea) return 'Give me the idea for the book, or open this chat in a project with notes or files.';
    const project = useProjectStore.getState().createProject({
      name: (title || talked?.title || 'My book').slice(0, 80), description: '', systemPrompt: '', kind: 'writing',
    });
    projectId = project.id;
  }
  const started = await startBookFromProject(projectId, title || undefined, bookIdea || undefined);
  if (!started.runId) return started.message;
  void runBook(started.runId).catch(() => undefined);
  const fromChat = !idea && talked ? ' It starts from what you discussed in this chat.' : '';
  return `${started.message}${fromChat} Writing runs in the background; progress and each finished stage show in Long tasks.`;
}

/** Starts a Long run over the project's documents in the background. Returns what to tell the person. */
export async function runStartLongRunTool(args: Record<string, unknown>, context?: Ctx): Promise<string> {
  const { useProjectStore } = require('../stores/projectStore') as typeof import('../stores/projectStore');
  const instruction = clean(args.instruction);
  if (!instruction) return 'Say what to do with each document, for example "Summarize each in plain English".';
  const projectId = clean(args.projectId) || context?.projectId || '';
  if (!projectId) return 'Open this chat inside a project with documents, or give a projectId.';
  const project = useProjectStore.getState().projects.find((p) => p.id === projectId);
  if (!project) return 'That project was not found.';
  if (project.pinVerifier) return 'Long Run does not yet support PIN-protected projects. Open the protected project itself instead.';
  const { projectDocuments, startLongRun } = require('../longrun/service') as typeof import('../longrun/service');
  const docs = await projectDocuments(projectId);
  if (!docs.length) return `"${project.name}" has no documents to read yet. Add documents to the project first.`;
  await startLongRun(instruction, docs);
  return `Started a Long run over ${docs.length} document${docs.length === 1 ? '' : 's'} in "${project.name}". Progress shows in Long tasks and Tasks, and the report saves when it finishes.`;
}

/** Runs one of the long-task tools by name. */
export function runLongTaskTool(name: string, args: Record<string, unknown>, context?: Ctx): Promise<string> {
  if (name === 'write_book') return runWriteBookTool(args, context);
  if (name === 'start_long_run') return runStartLongRunTool(args, context);
  return Promise.reject(new Error(`Unknown long-task tool: ${name}`));
}
