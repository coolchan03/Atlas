import { buildRepoMap } from './repoMap';
import { readRepoFiles } from './repoFiles';
import { applyExactEdits } from './exactEdit';
/**
 * The coding action a chat can start: the `coding_task` tool. It reads the project rules, asks the loaded model for
 * files, writes them into the workspace, and returns only the paths and one-line summaries to the chat.
 */
import type { ToolDefinition } from '../services/tools/types';
import type { Message } from '../types';
import { completeSmallTask } from '../services/engines';
import * as DT from '../atlasTools/deviceTools';
import { inUndoRun } from '../services/undo/undoLog';
import { runCodingRole, type CodedFile, type CodingDraft } from './codingRole';
import { loadCodingRules } from './codingRules';
import { loadCodingMemory, saveCodingNote } from './codingMemory';
import { findDependencyReasons } from './dependencyGate';
import { holdChangeStored } from './heldChangesStore';
import { rejectionNotes } from './rejectionRules';
import { useCodingRunMeasure } from './codingRunMeasure';
import { rejectionRulesFor } from './rejectionRuleStore';
import { runTestFirstLoop, type TestRunResult } from './testFirstLoop';
import { parseRecord } from '../utils/parseRecord';
import { logIgnored } from '../utils/logIgnored';
import { reviewCodingRun, fixTask } from './codeReview';

export const CODING_TOOL_DEF: ToolDefinition = {
  id: 'coding_task',
  name: 'coding_task',
  displayName: 'Write code',
  description: 'Write code or text files for a task into the workspace. Each file is saved to disk; the chat only gets the paths and a one-line summary. The user approves first.',
  icon: 'code',
  parameters: {
    task: { type: 'string', description: 'What to build, in full: the files wanted and what each should do', required: true },
    remember: { type: 'string', description: 'Optional. A short note to keep for this project, such as a decision or a past failure. Later coding tasks in this project read it.' },
    test_first: { type: 'boolean', description: 'Optional. Write a failing test first, then code until the test command passes (up to 3 tries).' },
    test_command: { type: 'string', description: 'When test_first is on: the name of a saved test suite (save one with run_code and save_as). The phone runs it after each try.' },
    review: { type: 'boolean', description: 'Optional. After writing, review the files for bugs and missing pieces and fix what the review finds (up to 2 rounds). Use it for anything more than a small change.' },
  },
};

const OUTPUT_FORMAT = [
  'Reply with only a JSON object, no prose around it, in this shape:',
  '{"files":[{"path":"relative/path.ext","content":"full file text","summary":"one short line"}]}',
  'To change only part of a file that already exists, send "edits" instead of "content":',
  '{"files":[{"path":"relative/path.ext","edits":[{"old":"exact text already in the file","new":"replacement"}],"summary":"one short line"}]}',
  'Each "old" must appear exactly once in the file, so include enough surrounding text to make it unique.',
].join('\n');

/** The files and top-level names of the workspace, for the prompt. Empty when the folder cannot be read, so the task still runs. */
async function projectMap(): Promise<string> {
  try {
    const map = buildRepoMap(await readRepoFiles(await DT.workspaceDir()));
    return map ? `Project files and their top-level names:\n${map}` : '';
  } catch {
    return '';
  }
}

/** Turns each file's exact edits into its full text, from the file as it is now. A refused edit stops the draft, so nothing is written. */
export async function withEdits(draft: CodingDraft, readFile: (path: string) => Promise<string | null>): Promise<CodingDraft> {
  const files: CodedFile[] = [];
  for (const file of draft.files) {
    if (!file.edits) { files.push(file); continue; }
    const current = await readFile(file.path);
    if (current === null) throw new Error(`Could not edit ${file.path}, because the file does not exist. Nothing was written.`);
    const applied = applyExactEdits(current, file.edits);
    if (!applied.ok) throw new Error(`Could not edit ${file.path}. ${applied.reason} Nothing was written.`);
    files.push({ path: file.path, content: applied.text, summary: file.summary });
  }
  return { files };
}

/** Pulls the draft out of the model reply. Throws when the reply holds no valid file list. */
export function parseCodingDraft(text: string): CodingDraft {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The model did not return a file list.');
  const parsed = parseRecord(text.slice(start, end + 1), 'The model file list') as { files?: unknown };
  if (!Array.isArray(parsed.files) || parsed.files.length === 0) throw new Error('The model returned no files.');
  const files: CodedFile[] = parsed.files.map((f: any) => {
    const summary = typeof f?.summary === 'string' ? f.summary : '';
    if (typeof f?.path !== 'string') throw new Error('A file in the list has no path.');
    if (Array.isArray(f.edits)) return { path: f.path, content: '', summary, edits: f.edits };
    if (typeof f?.content !== 'string') throw new Error('A file in the list has no content or edits.');
    return { path: f.path, content: f.content, summary };
  });
  return { files };
}

export interface TestFirstOptions {
  command: string;
  /** Runs the test command: on the phone, the command is a saved test suite (see sandboxTestRunner.ts). */
  runTests: (command: string) => Promise<TestRunResult>;
}

export interface CodingTaskOptions {
  /** The project the task belongs to. Its notes are loaded, and `remember` is saved to them. */
  projectId?: string;
  remember?: string;
  testFirst?: TestFirstOptions;
  /** Review the written files and fix what the review finds (codeReview.ts). */
  review?: boolean;
}

/** Test-first tries before the loop stops and reports the last failure. */
export const TEST_FIRST_ATTEMPTS = 3;

/** Runs one coding task and returns the chat text: one `path: summary` line per file. The run is measured for its budgets. */
/** The id a coding run's file changes are filed under. Undo that id to take the whole run back. */
export const codingRunId = (startedAt: number): string => `coding-${startedAt}`;

export async function runCodingTask(task: string, opts: CodingTaskOptions = {}): Promise<string> {
  const written: CodedFile[] = [];
  const started = Date.now();
  try {
    return await inUndoRun(codingRunId(started), () => runCodingTaskBody(task, opts, written));
  } finally {
    useCodingRunMeasure.getState().record({ label: task.trim().slice(0, 60), durationMs: Date.now() - started, files: written });
  }
}

async function runCodingTaskBody(task: string, opts: CodingTaskOptions, written: CodedFile[]): Promise<string> {
  const readText = async (path: string) => {
    const text = await DT.readFile(path);
    return text.startsWith('File not found') ? null : text;
  };
  const projectId = opts.projectId ?? '';
  // The note is kept even if the model reply fails, so a lesson from a failed task is not lost.
  // A note that could not be saved must not stop the task it came from.
  if (opts.remember) await saveCodingNote(projectId, opts.remember, (path, line) => DT.writeFile(path, line, true).then(() => undefined)).catch(logIgnored('saving a coding note'));
  const rules = await loadCodingRules(readText);
  // Notes from earlier tasks, then the rules the person set by rejecting changes in this repo.
  const memory = [await loadCodingMemory(projectId, readText), rejectionNotes(rejectionRulesFor(projectId)), await projectMap()].filter((s) => s.trim()).join('\n\n');

  let heldMessage: string | null = null;
  const chatLines: string[] = [];
  // One model call and its file writes. A held draft stops the run: nothing is written, and the caller returns the held message.
  const role = async (text: string): Promise<void> => {
    const result = await runCodingRole({
      task: text,
      rules,
      memory,
      generate: async (prompt) => {
        const message: Message = { id: `coding-${Date.now()}`, role: 'user', content: `${prompt}\n\n${OUTPUT_FORMAT}`, timestamp: Date.now() };
        const draft = await withEdits(parseCodingDraft(await completeSmallTask([message], 'The model is busy writing a chat answer. Try the coding task again when it finishes.')), readText);
        // A draft that adds a package or changes a lockfile is held, and nothing is written until the user approves.
        const reasons = await findDependencyReasons(draft.files, readText);
        if (reasons.length) {
          const change = await holdChangeStored(draft.files, reasons, projectId);
          heldMessage = `Held for your approval (${change.id}): ${reasons.join('; ')}. Nothing was written yet.`;
          return { files: [] };
        }
        return draft;
      },
      writeFile: async (path, content) => { await DT.writeFile(path, content, false); written.push({ path, content, summary: '' }); },
    });
    if (result.paths.length) chatLines.push(result.chatMessage);
    if (heldMessage) throw new Error('held');
  };

  try {
    if (!opts.testFirst) {
      await role(task);
      if (opts.review && written.length) chatLines.push(await reviewWritten(task, { written, readText, role }));
    } else {
      const { command, runTests } = opts.testFirst;
      if (!command.trim()) return 'Test-first needs a test command.';
      const run = await runTestFirstLoop({
        maxAttempts: TEST_FIRST_ATTEMPTS,
        testCommand: command,
        writeFailingTest: () => role(`Write only a failing test for this task. Do not change other code.\n${task}`),
        implement: (_attempt, lastFailure) => role([task, 'Make the failing test pass.', lastFailure ? `The last test run failed with:\n${lastFailure}` : ''].filter(Boolean).join('\n')),
        runTests,
      });
      chatLines.push(run.status === 'passed'
        ? `Tests passed on attempt ${run.attempts}.`
        : `${run.reason === 'same-failure' ? `Stopped after ${run.attempts} attempts: the last change left the same failure.` : `Tests still fail after ${run.attempts} attempts.`} Last failure:\n${run.lastFailure}`);
    }
  } catch (error) {
    if (heldMessage) return heldMessage;
    throw error;
  }
  return chatLines.length ? chatLines.join('\n') : 'No files were written.';
}

/** Reviews the files this run wrote, as they are on disk now, and lets the coder fix what the review finds. */
interface ReviewInput { written: CodedFile[]; readText: (p: string) => Promise<string | null>; role: (t: string) => Promise<void> }
async function reviewWritten(task: string, { written, readText, role }: ReviewInput): Promise<string> {
  const ask = async (prompt: string) => completeSmallTask([{ id: `review-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], 'The model is busy writing a chat answer.');
  const files = async () => {
    const paths = [...new Set(written.map((f) => f.path))];
    const read = await Promise.all(paths.map(async (path) => ({ path, content: (await readText(path)) ?? '', summary: '' })));
    return read.filter((f) => f.content);
  };
  return reviewCodingRun(task, { ask, files, fix: (findings) => role(fixTask(task, findings)) });
}
