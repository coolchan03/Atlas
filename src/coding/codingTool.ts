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
import { changeCounts } from './lineDiff';
import { editCheckReport } from './editChecks';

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
    test_command: { type: 'string', description: 'When test_first is on: the name of a saved test suite (save one with run_code and save_as), or on the Windows app a command such as npm test or pytest, run in the work folder after each try (exit code 0 passes).' },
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

/** The files and top-level names of the project folder, for the prompt. Empty when the folder cannot be read, so the task still runs. */
async function projectMap(root: string | null): Promise<string> {
  try {
    const map = buildRepoMap(await readRepoFiles(root ?? await DT.workspaceDir()));
    return map ? `Project files and their top-level names:\n${map}` : '';
  } catch {
    return '';
  }
}

/** Paths a task names, like src/app.ts or notes/plan.md. At most six, so a long task cannot pull in the whole project. */
export function pathsInTask(task: string): string[] {
  // Links are taken out first, so a web address in the task is not read as a file.
  const found = task.replace(/\b[a-z][a-z+.-]*:\/\/\S+/gi, ' ').match(/[\w@.-]+(?:\/[\w@.-]+)*\.(?:tsx?|jsx?|mjs|cjs|py|rb|go|rs|java|kt|kts|swift|c|cc|cpp|h|cs|php|html?|css|scss|json|ya?ml|toml|md|sh|ps1|sql|xml|gradle)\b/g) ?? [];
  return [...new Set(found.map((p) => p.replace(/^\.\//, '')).filter((p) => !/node_modules/.test(p)))].slice(0, 6);
}

/**
 * The current text of the files a task names, for the prompt, so the model edits what is really there instead of guessing the
 * "old" text of an exact edit. Bounded by `budget` characters in all; a file that does not exist yet is left out.
 */
export async function currentFilesBlock(paths: string[], read: (path: string) => Promise<string | null>, budget: number): Promise<string> {
  const parts: string[] = [];
  let left = budget;
  for (const path of paths) {
    if (left < 400) break;
    const text = await read(path).catch(() => null);
    if (text === null) continue;
    const shown = text.length > left ? `${text.slice(0, left)}\n[... the rest of the file is not shown; send whole-file content only if you have read all of it]` : text;
    left -= Math.min(text.length, left);
    parts.push(`--- ${path} (as it is now)\n${shown}`);
  }
  return parts.length ? `Files the task names, as they are now. Copy "old" text for edits exactly from here:\n${parts.join('\n\n')}` : '';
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
  /** The chat the task runs in. In a coding chat on Windows with a work folder, the files go in the work folder. */
  conversationId?: string;
  /**
   * Nobody is there to say yes (an overnight or scheduled run). Nothing is written: the files are kept in memory while the run
   * reviews and tests them, then held as one change the person approves or rejects later.
   */
  unattended?: boolean;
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

/** A write the person said no to (or did not answer). The run stops there, and the chat says what was and was not written. */
class DeclinedWrite extends Error {}

interface ProjectFiles {
  read: (path: string) => Promise<string | null>;
  write: (path: string, content: string) => Promise<void>;
  /** Files written only in memory by an unattended run, to be held for approval at the end. */
  pending: Map<string, string>;
  /** The file as it is on disk, ignoring what this run holds in memory. */
  onDisk: (path: string) => Promise<string | null>;
  /** Where a project path really is: in the work folder for a Windows coding chat, else the path as given. */
  place: (path: string) => Promise<string>;
  /** Each written file as it was before this run first wrote it (null when the run created it), to show what changed. */
  before: Map<string, string | null>;
}

/** Where the task's files are read and written: the project folder on disk, or memory for an unattended run. */
function projectFiles(opts: CodingTaskOptions): ProjectFiles {
  const { pathForChat } = require('./workFolder') as typeof import('./workFolder');
  const place = (path: string) => (opts.conversationId ? pathForChat(path, opts.conversationId) : Promise.resolve(path));
  const pending = new Map<string, string>();
  const before = new Map<string, string | null>();
  const fromDisk = async (path: string) => DT.readWholeText(await place(path)).catch(() => null);
  return {
    pending,
    place,
    before,
    onDisk: fromDisk,
    read: async (path) => (pending.has(path) ? pending.get(path)! : fromDisk(path)),
    write: async (path, content) => {
      // Only for showing what changed: a file that cannot be read here counts as new, and the write below still decides.
      if (!before.has(path)) before.set(path, pending.has(path) ? pending.get(path)! : await fromDisk(path).catch(() => null));
      if (opts.unattended) { pending.set(path, content); return; }
      const reply = await DT.writeFile(await place(path), content, false);
      if (/^The user declined/.test(String(reply))) throw new DeclinedWrite(path);
    },
  };
}

/** Characters of current file text the coding prompt may carry, from the loaded model's memory. */
const fileBudget = (): number => { try { return DT.readBudget(); } catch { return 6000; } };

async function runCodingTaskBody(task: string, opts: CodingTaskOptions, written: CodedFile[]): Promise<string> {
  // App files (the rules file, project notes) live in the app's workspace; the project's own files may be in the work folder.
  const readApp = async (path: string) => {
    const text = await DT.readFile(path);
    return text.startsWith('File not found') ? null : text;
  };
  const files = projectFiles(opts);
  const projectId = opts.projectId ?? '';
  // The note is kept even if the model reply fails, so a lesson from a failed task is not lost.
  // A note that could not be saved must not stop the task it came from.
  if (opts.remember) await saveCodingNote(projectId, opts.remember, (path, line) => DT.writeFile(path, line, true).then(() => undefined)).catch(logIgnored('saving a coding note'));
  const rules = await loadCodingRules(readApp);
  const { workRootForChat } = require('./workFolder') as typeof import('./workFolder');
  const root = opts.conversationId ? await workRootForChat(opts.conversationId).catch(() => null) : null;
  // Notes from earlier tasks, then the rules the person set by rejecting changes in this repo.
  const memory = [await loadCodingMemory(projectId, readApp), rejectionNotes(rejectionRulesFor(projectId)), await projectMap(root)].filter((s) => s.trim()).join('\n\n');

  let heldMessage: string | null = null;
  const chatLines: string[] = [];
  const ask = (content: string) => completeSmallTask([{ id: `coding-${Date.now()}`, role: 'user', content, timestamp: Date.now() } as Message], 'The model is busy writing a chat answer. Try the coding task again when it finishes.');
  // One model reply as a draft. An exact edit that does not match is sent back once with the file as it is now, since a model
  // that guessed the text usually gets it right when it can see it.
  const draftFrom = async (prompt: string): Promise<CodingDraft> => {
    const full = `${prompt}\n\n${OUTPUT_FORMAT}`;
    try {
      return await withEdits(parseCodingDraft(await ask(full)), files.read);
    } catch (error) {
      const failed = /^Could not edit (\S+?)\. /.exec(String((error as Error)?.message));
      const current = failed ? await files.read(failed[1]) : null;
      if (!failed || current === null) throw error;
      const retry = `${full}\n\nYour last reply could not be applied: ${(error as Error).message}\nHere is ${failed[1]} exactly as it is now. Copy each "old" text exactly from it, or send the whole file as "content":\n${current.slice(0, fileBudget())}`;
      return withEdits(parseCodingDraft(await ask(retry)), files.read);
    }
  };
  // One model call and its file writes. A held draft stops the run: nothing is written, and the caller returns the held message.
  const role = async (text: string): Promise<void> => {
    const seen = await currentFilesBlock([...new Set([...pathsInTask(text), ...written.map((f) => f.path)])], files.read, fileBudget());
    const result = await runCodingRole({
      task: seen ? `${text}\n\n${seen}` : text,
      rules,
      memory,
      generate: async (prompt) => {
        const draft = await draftFrom(prompt);
        // A draft that adds a package or changes a lockfile is held, and nothing is written until the user approves.
        const reasons = await findDependencyReasons(draft.files, files.read);
        if (reasons.length && !opts.unattended) {
          // Held under the path it will be written to, so approving it later writes into the work folder, not the app's storage.
          const placed = await Promise.all(draft.files.map(async (f) => ({ ...f, path: await files.place(f.path) })));
          const change = await holdChangeStored(placed, reasons, projectId);
          heldMessage = `Held for your approval (${change.id}): ${reasons.join('; ')}. Nothing was written yet.`;
          return { files: [] };
        }
        return draft;
      },
      writeFile: async (path, content) => { await files.write(path, content); written.push({ path, content, summary: '' }); },
    });
    if (result.paths.length) chatLines.push(result.chatMessage);
    if (heldMessage) throw new Error('held');
  };

  try {
    if (!opts.testFirst) {
      await role(task);
      const left = await checkAndFix(task, { written, read: (p) => files.read(p).catch(() => null), role });
      if (left) chatLines.push(`Possible problems the check after the edit still finds (it reads the code without running it):\n${left}`);
      if (opts.review && written.length) chatLines.push(await reviewWritten(task, { written, readText: files.read, role }));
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
    if (error instanceof DeclinedWrite) {
      const saved = [...new Set(written.map((f) => f.path))];
      return `Stopped: ${error.message} was not written, because the write was declined or not answered in time.${saved.length ? ` Written before that: ${saved.join(', ')}.` : ' Nothing was written.'}`;
    }
    throw error;
  }
  if (opts.unattended && files.pending.size) return holdUnattended(files, projectId, chatLines);
  if (!chatLines.length) return 'No files were written.';
  // The last text this run wrote to each file is what the file holds now.
  const lastWritten = new Map(written.map((f) => [f.path, f.content]));
  const changed = [...files.before].filter(([path]) => lastWritten.has(path)).map(([path, was]) => ({ path, before: was, after: lastWritten.get(path)! }));
  // Counts only: the chat model's memory is small, and the lines themselves are one tap away in Agent activity.
  const counts = changeCounts(changed);
  if (counts) chatLines.push(`Lines changed:\n${counts}\nThe changes can be seen line by line, and this whole run undone, in Agent activity.`);
  return chatLines.join('\n');
}

interface CheckInput { written: CodedFile[]; read: (p: string) => Promise<string | null>; role: (t: string) => Promise<void> }
/**
 * Checks the files the run wrote, right after the edit. When something is found, the coder gets one try to fix it, since a
 * check that reads code without running it can be wrong. Returns what is still found after that try, or '' when all is fine.
 */
async function checkAndFix(task: string, { written, read, role }: CheckInput): Promise<string> {
  const current = async () => {
    const paths = [...new Set(written.map((f) => f.path))];
    return (await Promise.all(paths.map(async (path) => ({ path, text: (await read(path)) ?? '' })))).filter((f) => f.text);
  };
  const found = editCheckReport(await current());
  if (!found) return '';
  await role(`${task}\n\nA check of the files you just wrote found these possible problems:\n${found}\nFix each one that is a real mistake. Leave the code as it is where the check is wrong.`);
  return editCheckReport(await current());
}

/** Holds an unattended run's files as one change for the person to approve or reject, and says so in the reply. */
async function holdUnattended(files: ProjectFiles, projectId: string, chatLines: string[]): Promise<string> {
  const drafted = [...files.pending].map(([path, content]) => ({ path, content, summary: '' }));
  const reasons = ['Written while you were away; check the files before they are saved', ...await findDependencyReasons(drafted, files.onDisk).catch(() => [])];
  const change = await holdChangeStored(drafted, reasons, projectId);
  return [`Held for your approval (${change.id}): nothing was saved yet. Approve or reject it in Coding rules.`, ...chatLines].join('\n');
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
