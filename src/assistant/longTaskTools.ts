/**
 * Tools that start long-running work from any chat: writing a whole book and a Long run over a project's documents.
 * The work carries on in the background after the tool returns, and progress shows in Long tasks, Tasks and the project.
 */
import { longRunActions } from '../longrun/serviceRefs';

export { LONG_TASK_TOOL_IDS, LONG_TASK_TOOL_SPECS } from './longTaskSpecs';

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
  const { startBook, gatherConversation } = require('../writing/projectActions') as typeof import('../writing/projectActions');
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
  const started = await startBook(projectId, { title: title || undefined, idea: bookIdea || undefined, useNotes: args.useNotes !== false });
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
  const actions = longRunActions();
  if (!actions) return 'The Long run engine is not ready yet. Open Long tasks, then try again.';
  const docs = await actions.projectDocuments(projectId);
  if (!docs.length) return `"${project.name}" has no documents to read yet. Add documents to the project first.`;
  await actions.startLongRun(instruction, docs);
  return `Started a Long run over ${docs.length} document${docs.length === 1 ? '' : 's'} in "${project.name}". Progress shows in Long tasks and Tasks, and the report saves when it finishes.`;
}

/** Runs one of the long-task tools by name. */
export function runLongTaskTool(name: string, args: Record<string, unknown>, context?: Ctx): Promise<string> {
  if (name === 'write_book') return runWriteBookTool(args, context);
  if (name === 'start_long_run') return runStartLongRunTool(args, context);
  return Promise.reject(new Error(`Unknown long-task tool: ${name}`));
}
