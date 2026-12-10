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
import { findDependencyReasons } from './dependencyGate';
import { holdChangeStored } from './heldChangesStore';
import { rejectionNotes } from './rejectionRules';
import { useCodingRunMeasure } from './codingRunMeasure';
import { rejectionRulesFor } from './rejectionRuleStore';
import { runTestFirstLoop, type TestRunResult } from './testFirstLoop';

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
    test_command: { type: 'string', description: 'The test command to run when test_first is on, such as "npx jest path/to/test".' },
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

export interface TestFirstOptions {
  command: string;
  /** Runs the test command on the device. Null until a device test runner exists, so test-first stops with a message. */
  runTests: ((command: string) => Promise<TestRunResult>) | null;
}

export interface CodingTaskOptions {
  /** The project the task belongs to. Its notes are loaded, and `remember` is saved to them. */
  projectId?: string;
  remember?: string;
  testFirst?: TestFirstOptions;
}

/** Test-first tries before the loop stops and reports the last failure. */
export const TEST_FIRST_ATTEMPTS = 3;

/** Parked: the device has no shell or test runner yet. Until it does, test-first says so and runs nothing. */
export const DEVICE_TEST_RUNNER: TestFirstOptions['runTests'] = null;

const NO_TEST_RUNNER = 'Test-first is on, but this device has no test runner yet. Nothing was written or run.';

/** Runs one coding task and returns the chat text: one `path: summary` line per file. The run is measured for its budgets. */
export async function runCodingTask(task: string, opts: CodingTaskOptions = {}): Promise<string> {
  const written: CodedFile[] = [];
  const started = Date.now();
  try {
    return await runCodingTaskBody(task, opts, written);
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
  if (opts.remember) await saveCodingNote(projectId, opts.remember, (path, line) => DT.writeFile(path, line, true).then(() => undefined));
  const rules = await loadCodingRules(readText);
  // Notes from earlier tasks, then the rules the person set by rejecting changes in this repo.
  const memory = [await loadCodingMemory(projectId, readText), rejectionNotes(rejectionRulesFor(projectId))].filter((s) => s.trim()).join('\n\n');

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
        const draft = parseCodingDraft(await completeSmallTask([message], 'The model is busy writing a chat answer. Try the coding task again when it finishes.'));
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
    } else {
      const { command, runTests } = opts.testFirst;
      if (!runTests) return NO_TEST_RUNNER;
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
        : `Tests still fail after ${run.attempts} attempts. Last failure:\n${run.lastFailure}`);
    }
  } catch (error) {
    if (heldMessage) return heldMessage;
    throw error;
  }
  return chatLines.length ? chatLines.join('\n') : 'No files were written.';
}
