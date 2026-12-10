/**
 * The coding action a chat can start: the `coding_task` tool. It reads the project rules, asks the loaded model for
 * files, writes them into the workspace, and returns only the paths and one-line summaries to the chat.
 */
import type { ToolDefinition } from '../services/tools/types';
import type { Message } from '../types';
import { completeSmallTask } from '../services/engines';
import * as DT from '../atlasTools/deviceTools';
import { runCodingRole, type CodedFile, type CodingDraft } from './codingRole';
import { loadCodingRules } from './codingRules';
import { loadCodingMemory, saveCodingNote } from './codingMemory';
import { findDependencyReasons, holdChange } from './dependencyGate';

export const CODING_TOOL_DEF: ToolDefinition = {
  id: 'coding_task',
  name: 'coding_task',
  displayName: 'Write code',
  description: 'Write code or text files for a task into the workspace. Each file is saved to disk; the chat only gets the paths and a one-line summary. The user approves first.',
  icon: 'code',
  parameters: {
    task: { type: 'string', description: 'What to build, in full: the files wanted and what each should do', required: true },
    remember: { type: 'string', description: 'Optional. A short note to keep for this project, such as a decision or a past failure. Later coding tasks in this project read it.' },
  },
};

const OUTPUT_FORMAT = [
  'Reply with only a JSON object, no prose around it, in this shape:',
  '{"files":[{"path":"relative/path.ext","content":"full file text","summary":"one short line"}]}',
].join('\n');

/** Pulls the draft out of the model reply. Throws when the reply holds no valid file list. */
export function parseCodingDraft(text: string): CodingDraft {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The model did not return a file list.');
  const parsed = JSON.parse(text.slice(start, end + 1)) as { files?: unknown };
  if (!Array.isArray(parsed.files) || parsed.files.length === 0) throw new Error('The model returned no files.');
  const files: CodedFile[] = parsed.files.map((f: any) => {
    if (typeof f?.path !== 'string' || typeof f?.content !== 'string') throw new Error('A file in the list has no path or content.');
    return { path: f.path, content: f.content, summary: typeof f.summary === 'string' ? f.summary : '' };
  });
  return { files };
}

export interface CodingTaskOptions {
  /** The project the task belongs to. Its notes are loaded, and `remember` is saved to them. */
  projectId?: string;
  remember?: string;
}

/** Runs one coding task and returns the chat text: one `path: summary` line per file. */
export async function runCodingTask(task: string, opts: CodingTaskOptions = {}): Promise<string> {
  const readText = async (path: string) => {
    const text = await DT.readFile(path);
    return text.startsWith('File not found') ? null : text;
  };
  const projectId = opts.projectId ?? '';
  // The note is kept even if the model reply fails, so a lesson from a failed task is not lost.
  if (opts.remember) await saveCodingNote(projectId, opts.remember, (path, line) => DT.writeFile(path, line, true).then(() => undefined));
  const rules = await loadCodingRules(readText);
  const memory = await loadCodingMemory(projectId, readText);
  let heldMessage: string | null = null;
  const result = await runCodingRole({
    task,
    rules,
    memory,
    generate: async (prompt) => {
      const message: Message = { id: `coding-${Date.now()}`, role: 'user', content: `${prompt}\n\n${OUTPUT_FORMAT}`, timestamp: Date.now() };
      const draft = parseCodingDraft(await completeSmallTask([message], 'The model is busy writing a chat answer. Try the coding task again when it finishes.'));
      // A draft that adds a package or changes a lockfile is held, and nothing is written until the user approves.
      const reasons = await findDependencyReasons(draft.files, readText);
      if (reasons.length) {
        const change = holdChange(draft.files, reasons);
        heldMessage = `Held for your approval (${change.id}): ${reasons.join('; ')}. Nothing was written yet.`;
        return { files: [] };
      }
      return draft;
    },
    writeFile: async (path, content) => { await DT.writeFile(path, content, false); },
  });
  if (heldMessage) return heldMessage;
  return result.paths.length ? result.chatMessage : 'No files were written.';
}
