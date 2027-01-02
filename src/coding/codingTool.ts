/* eslint-disable max-lines -- cohesive coding orchestrator: planning, file writes, checks, preview and correction share one run state machine. */
import * as live from '../services/progress/liveProgress';
import { buildRepoMap } from './repoMap';
import { readRepoFiles } from './repoFiles';
import { applyExactEdits } from './exactEdit';
/**
 * The coding action a chat can start: the `coding_task` tool. It reads the project rules, asks the loaded model for
 * files, writes them into the workspace, and returns only the paths and one-line summaries to the chat.
 */
import type { Message } from '../types';
import { completeSmallTask } from '../services/engines';
import * as DT from '../atlasTools/deviceTools';
import { inUndoRun } from '../services/undo/undoLog';
import { isSessionOnlyChat } from '../services/tools/chatPrivacy';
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
import { takeCodingWriteApproval } from './codingWriteApproval';
import { createStreamActivity } from './codingStreamDetail';
import { preflightNotes, type CodingRunTestLog } from './runReport';
import { DeclinedWrite, WriteNotSaved, failedCodingRunReply, finishedRunReply, shellCanRun, streamedModelCall } from './codingRunHelpers';
import { beginCodingJob, codingStepHash, codingStepRecorder, failCodingJob, finishCodingJob } from './codingLedger';
import { openSitePreview, previewOpenLine, verifyWebsiteFiles } from './websitePreview';
import { buildSitePreview } from './sitePreview';

export { CODING_TOOL_DEF } from './codingToolSpec';

const OUTPUT_FORMAT = [
  'Reply with only a JSON object, no prose around it, in this shape:',
  '{"files":[{"path":"relative/path.ext","content":"full file text","summary":"one short line"}]}',
  'To change only part of a file that already exists, send "edits" instead of "content":',
  '{"files":[{"path":"relative/path.ext","edits":[{"old":"exact text already in the file","new":"replacement"}],"summary":"one short line"}]}',
  'Each "old" must appear exactly once in the file, so include enough surrounding text to make it unique.',
  'For a website with buttons, switches, sliders, selects or other controls, include the HTML, CSS and JS that make every control change something visible on the page. The preview check presses each control and reports any that do nothing.',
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
  /** Where the run's steps are shown (an overnight run's own key). Defaults to the chat, or the run going on now. */
  progressKey?: string;
  /** The shared durable ledger job that records this coding run (audit A01). */
  ledgerJobId?: string;
}

/** Test-first tries before the loop stops and reports the last failure. */
export const TEST_FIRST_ATTEMPTS = 3;

/** Runs one coding task and returns the chat text: one `path: summary` line per file. The run is measured for its budgets. */
export const codingRunId = (startedAt: number): string => `coding-${startedAt}`;

export async function runCodingTask(task: string, opts: CodingTaskOptions = {}): Promise<string> {
  const written: CodedFile[] = []; const started = Date.now();
  // Every coding run (chat tool, direct coding chat, overnight and scheduled) writes to the shared durable ledger (audit A01).
  const jobId = await beginCodingJob(task, opts, started);
  try {
    const reply = await inUndoRun(codingRunId(started), () => runCodingTaskBody(task, { ...opts, ledgerJobId: jobId }, written));
    await finishCodingJob(jobId, written, reply);
    return reply;
  } catch (error) {
    await failCodingJob(jobId, written.length, error);
    throw error;
  } finally {
    useCodingRunMeasure.getState().record({ label: task.trim().slice(0, 60), durationMs: Date.now() - started, files: written });
  }
}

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
function projectFiles(opts: CodingTaskOptions, approved: boolean): ProjectFiles {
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
      if (approved) {
        // One approval for the task covers its files, so no second prompt asks for each one.
        await DT.writeApprovedFile(await place(path), content, isSessionOnlyChat(opts.conversationId) ? { conversationId: opts.conversationId } : {});
        return;
      }
      const scope = isSessionOnlyChat(opts.conversationId) ? { conversationId: opts.conversationId } : false;
      const reply = String(await DT.writeFile(await place(path), content, scope));
      if (/^The user declined/.test(reply)) throw new DeclinedWrite(path);
      if (/^(Nothing was written|The file changed after the preview)/.test(reply)) throw new WriteNotSaved(reply);
    },
  };
}

/** Git steps (gitSteps.ts): commits this step's files on the chat's branch, in the Windows work folder. '' when they do not apply. */
async function commitWritten(task: string, written: CodedFile[], opts: CodingTaskOptions): Promise<string> {
  if (opts.unattended || !opts.conversationId || !written.length) return '';
  const { shellAvailable, runShellCommand } = require('../services/tools/shellTool') as typeof import('../services/tools/shellTool');
  const { useWorkFolder } = require('./workFolder') as typeof import('./workFolder');
  const folder = useWorkFolder.getState().folder;
  if (!shellAvailable() || !folder) return '';
  const { commitStep } = require('./gitSteps') as typeof import('./gitSteps');
  // Only paths inside the project: git is run from the work folder.
  const paths = written.map((f) => f.path).filter((p) => !/^([a-zA-Z]:|[\\/])/.test(p));
  return commitStep({ chatId: opts.conversationId, folder, task, paths, run: runShellCommand, confirm: DT.confirm }).catch(() => '');
}

/** Characters of current file text the coding prompt may carry, from the loaded model's memory. */
const fileBudget = (): number => { try { return DT.readBudget(); } catch { return 6000; } };

async function runCodingTaskBody(task: string, opts: CodingTaskOptions, written: CodedFile[]): Promise<string> {
  // App files (the rules file, project notes) live in the app's workspace; the project's own files may be in the work folder.
  const readApp = async (path: string) => {
    const text = await DT.readFile(path);
    return text.startsWith('File not found') ? null : text;
  };
  const files = projectFiles(opts, takeCodingWriteApproval());
  const projectId = opts.projectId ?? '';
  const canUseProjectMemory = !!projectId && !isSessionOnlyChat(opts.conversationId);
  // The note is kept even if the model reply fails, so a lesson from a failed task is not lost.
  // A note that could not be saved must not stop the task it came from.
  if (opts.remember && canUseProjectMemory) await saveCodingNote(projectId, opts.remember, async (path, line) => { await DT.writeFile(path, line, true); }).catch(logIgnored('saving a coding note'));
  const rules = await loadCodingRules(readApp);
  const { workRootForChat } = require('./workFolder') as typeof import('./workFolder');
  const root = opts.conversationId ? await workRootForChat(opts.conversationId).catch(() => null) : null;
  // Notes from earlier tasks, then the rules the person set by rejecting changes in this repo.
  const projectMemory = canUseProjectMemory
    ? [await loadCodingMemory(projectId, readApp), rejectionNotes(rejectionRulesFor(projectId))]
    : [];
  const memory = [...projectMemory, await projectMap(root)].filter((s) => s.trim()).join('\n\n');

  let heldMessage: string | null = null;
  let commitNote = '';
  const runStarted = Date.now();
  const chatLines: string[] = [];
  const checkNotes: string[] = [];
  const testLogs: CodingRunTestLog[] = [];
  let reviewNote: string | undefined;
  const { useWorkFolder } = require('./workFolder') as typeof import('./workFolder');
  const preflight = preflightNotes({ workFolder: useWorkFolder.getState().folder || null, shellAvailable: shellCanRun() });
  const changedSoFar = () => {
    const last = new Map(written.map((f) => [f.path, f.content]));
    return [...files.before].filter(([path]) => last.has(path)).map(([path, was]) => ({ path, before: was, after: last.get(path)! }));
  };
  const show = codingProgress(opts);
  const ask = (content: string, onToken?: (token: string) => void) => completeSmallTask([{ id: `coding-${Date.now()}`, role: 'user', content, timestamp: Date.now() } as Message], 'The model is busy writing a chat answer. Try the coding task again when it finishes.', onToken);
  // One model reply as a draft. An exact edit that does not match is sent back once with the file as it is now, since a model
  // that guessed the text usually gets it right when it can see it.
  const draftFrom = async (prompt: string, update?: (detail: string) => void): Promise<CodingDraft> => {
    const full = `${prompt}\n\n${OUTPUT_FORMAT}`;
    const activity = update ? createStreamActivity(update) : null;
    const fromModel = (content: string) => streamedModelCall({ content, ask, activity, update });
    try {
      return await withEdits(parseCodingDraft(await fromModel(full)), files.read);
    } catch (error) {
      const failed = /^Could not edit (\S+?)\. /.exec(String((error as Error)?.message));
      const current = failed ? await files.read(failed[1]) : null;
      if (!failed || current === null) throw error;
      update?.('The edit did not match the file; asking again with the full file');
      const retry = `${full}\n\nYour last reply could not be applied: ${(error as Error).message}\nHere is ${failed[1]} exactly as it is now. Copy each "old" text exactly from it, or send the whole file as "content":\n${current.slice(0, fileBudget())}`;
      return withEdits(parseCodingDraft(await fromModel(retry)), files.read);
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
        const draft = await show.step('Asking the model for the change', (update) => draftFrom(prompt, update), (d) => (d.files.length ? `The model sent changes for ${d.files.length} ${d.files.length === 1 ? 'file' : 'files'}` : 'The model sent no file changes'));
        show.planWrites(draft.files.map((f) => f.path));
        // A draft that adds a package or changes a lockfile is held, and nothing is written until the user approves.
        const reasons = await findDependencyReasons(draft.files, files.read);
        if (reasons.length && !opts.unattended) {
          if (isSessionOnlyChat(opts.conversationId)) {
            heldMessage = `Needs your approval (${reasons.join('; ')}). Nothing was written, and this private or protected chat cannot save a draft for later approval.`;
            return { files: [] };
          }
          // Held under the path it will be written to, so approving it later writes into the work folder, not the app's storage.
          const placed = await Promise.all(draft.files.map(async (f) => ({ ...f, path: await files.place(f.path) })));
          const change = await holdChangeStored(placed, reasons, projectId);
          heldMessage = `Held for your approval (${change.id}): ${reasons.join('; ')}. Nothing was written yet.`;
          return { files: [] };
        }
        return draft;
      },
      writeFile: async (path, content) => { await show.write(path, () => files.write(path, content)); written.push({ path, content, summary: '' }); },
    });
    if (result.paths.length) chatLines.push(result.chatMessage);
    if (heldMessage) throw new Error('held');
  };

  // The plain run: write, check, and review when asked.
  const writeAndCheck = async (): Promise<void> => {
    show.checklist(['Write the change', 'Check the files for slips', ...(opts.review ? ['Review the change and fix what it finds'] : [])]);
    await role(task);
    show.done(0);
    const left = await checkAndFix(task, { written, read: (p) => files.read(p).catch(() => null), role, show });
    show.done(1, left ? 'Some possible problems are left' : undefined);
    if (left) chatLines.push(`Possible problems the check after the edit still finds (it reads the code without running it):\n${left}`);
    checkNotes.push(left ? `Remaining after the fix: ${firstLine(left)}` : 'The code check after the edit found no problems.');
    const checked = await runAfterEditCheck(task, { written, role, show, chatId: opts.conversationId, unattended: opts.unattended });
    if (checked) { chatLines.push(checked); checkNotes.push(firstLine(checked)); }
    if (opts.review && written.length) {
      const reviewed = await show.step('Reviewing the change', () => reviewWritten(task, { written, readText: files.read, role }), firstLine);
      chatLines.push(reviewed);
      reviewNote = firstLine(reviewed);
      show.done(2);
    }
  };
  // Test-first: a failing test, then code until the test command passes.
  const testFirst = async ({ command, runTests }: TestFirstOptions): Promise<void> => {
    show.checklist(['Write a failing test', `Make the test pass (up to ${TEST_FIRST_ATTEMPTS} tries)`]);
    let tries = 0;
    const run = await runTestFirstLoop({
      maxAttempts: TEST_FIRST_ATTEMPTS,
      testCommand: command,
      writeFailingTest: async () => { await role(`Write only a failing test for this task. Do not change other code.\n${task}`); show.done(0); },
      implement: (_attempt, lastFailure) => role([task, 'Make the failing test pass.', lastFailure ? `The last test run failed with:\n${lastFailure}` : ''].filter(Boolean).join('\n')),
      runTests: (cmd) => { tries += 1; return show.tests(cmd, tries, () => runTests(cmd)); },
    });
    if (run.status === 'passed') show.done(1, `Passed on try ${run.attempts}`); else show.mark(1, 'waiting', `Still failing after ${run.attempts} tries`);
    testLogs.push({ command, passed: run.status === 'passed', summary: run.status === 'passed' ? `passed on attempt ${run.attempts}` : firstLine(run.lastFailure || run.reason || 'failed') });
    chatLines.push(run.status === 'passed'
      ? `Tests passed on attempt ${run.attempts}.`
      : `${run.reason === 'same-failure' ? `Stopped after ${run.attempts} attempts: the last change left the same failure.` : `Tests still fail after ${run.attempts} attempts.`} Last failure:\n${run.lastFailure}`);
  };
  if (opts.testFirst && !opts.testFirst.command.trim()) return 'Test-first needs a test command.';
  // A written page is checked in the real page sandbox and opened in the app preview. One correction is allowed for a
  // structure or runtime problem found by that check, so a simple site does not look broken or stay unverified.
  const checkAndPreviewSite = async (): Promise<void> => {
    if (opts.unattended) return;
    const writtenPaths = [...new Set(written.map((f) => f.path))];
    const htmlPaths = writtenPaths.filter((p) => /\.html?$/i.test(p));
    // A follow-up run may change only app.js or styles.css. Find the existing entry page so that run still verifies and
    // refreshes the preview instead of treating the untouched HTML file as missing.
    const seedEntries = [...htmlPaths];
    if (!seedEntries.length) {
      for (const dir of new Set(writtenPaths.map((p) => (p.includes('/') ? p.replace(/\/[^/]+$/, '') : '')))) {
        const candidate = dir ? `${dir}/index.html` : 'index.html';
        const found = await files.read(candidate).catch(() => null);
        if (found) seedEntries.push(candidate);
      }
    }
    if (!seedEntries.length) return;
    const siteFiles = async (): Promise<{ path: string; content: string }[]> => {
      const contents = new Map<string, string>();
      const load = async (path: string) => {
        if (contents.has(path)) return;
        const text = await files.read(path).catch(() => null);
        if (text !== null && text !== undefined) contents.set(path, text);
      };
      // Read the files this run wrote and the entry pages, including the HTML file when a follow-up changed only an asset.
      for (const path of [...writtenPaths, ...seedEntries]) await load(path);
      // Read local CSS and JS files linked from the page. Two rounds cover a page that links a script that links another file.
      for (let round = 0; round < 2; round += 1) {
        const built = buildSitePreview([...contents].map(([path, content]) => ({ path, content })), seedEntries[0]);
        for (const ref of built.missing) await load(ref);
      }
      return [...contents].map(([path, content]) => ({ path, content }));
    };
    let list = await siteFiles();
    let check = await show.step('Checking the website preview', () => verifyWebsiteFiles(list), (r) => (r.ok ? 'The preview passed the check' : `${r.problems.length} preview ${r.problems.length === 1 ? 'problem' : 'problems'}`));
    if (!check.ok) {
      const issue = (check.problems.length ? check.problems.map((p) => `- ${p}`).join('\n') : check.message).slice(0, 1800);
      await role(`${task}\n\nThe website preview check found problems:\n${issue}\nFix these problems in the website files. Keep the site simple and make sure index.html and its local CSS and JS files exist.`);
      list = await siteFiles();
      check = await show.step('Checking the website preview again', () => verifyWebsiteFiles(list), (r) => (r.ok ? 'The fix cleared the preview problems' : `${r.problems.length} preview ${r.problems.length === 1 ? 'problem is' : 'problems are'} still found`));
    }
    chatLines.push(`Website preview: ${check.message}`);
    checkNotes.push(firstLine(check.message));
    if (check.document && check.entryPath) {
      const opened = openSitePreview(list, { preferredEntry: check.entryPath, path: check.entryPath, title: check.entryPath.split('/').pop() });
      chatLines.push(previewOpenLine(opened));
    }
    const placed = await files.place(check.entryPath ?? written[0].path).catch(() => '');
    if (placed) {
      const rawFolder = placed.includes('/') ? placed.replace(/\/[^/]+$/, '') : await DT.workspaceDir().catch(() => '');
      const folder = /^\/[A-Za-z]:\//.test(rawFolder)
        ? rawFolder.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\')
        : rawFolder;
      if (folder) chatLines.push(`Saved in: ${folder}`);
    }
  };
  try {
    await (opts.testFirst ? testFirst(opts.testFirst) : writeAndCheck());
    await checkAndPreviewSite();
    commitNote = await commitWritten(task, written, opts);
    if (commitNote) { chatLines.push(commitNote); show.note(commitNote); }
  } catch (error) {
    const reply = failedCodingRunReply({
      error, heldMessage, written, note: (text) => show.note(text), task, startedAt: runStarted,
      changed: changedSoFar, checks: checkNotes, tests: testLogs, preflight,
    });
    if (reply !== null) return reply;
    throw error;
  }
  if (opts.unattended && files.pending.size) return holdUnattended({ files, projectId, chatLines, conversationId: opts.conversationId });
  if (!chatLines.length) return 'No files were written.';
  // The last text this run wrote to each file is what the file holds now.
  const changed = changedSoFar();
  // Counts only: the chat model's memory is small, and the lines themselves are one tap away in Agent activity.
  const counts = changeCounts(changed);
  if (counts) chatLines.push(`Lines changed:\n${counts}\nThe changes can be seen line by line, and this whole run undone, in Agent activity.`);
  return finishedRunReply({
    task, startedAt: runStarted, changed, checks: checkNotes, tests: testLogs, preflight, chatLines,
    ...(commitNote ? { commitNote } : {}), ...(reviewNote ? { reviewNote } : {}),
  });
}

interface CheckInput { written: CodedFile[]; read: (p: string) => Promise<string | null>; role: (t: string) => Promise<void>; show?: CodingProgress }
/**
 * Checks the files the run wrote, right after the edit. When something is found, the coder gets one try to fix it, since a
 * check that reads code without running it can be wrong. Returns what is still found after that try, or '' when all is fine.
 */
async function checkAndFix(task: string, { written, read, role, show }: CheckInput): Promise<string> {
  const current = async () => {
    const paths = [...new Set(written.map((f) => f.path))];
    return (await Promise.all(paths.map(async (path) => ({ path, text: (await read(path)) ?? '' })))).filter((f) => f.text);
  };
  if (!written.length) return '';
  const count = (report: string) => (report ? report.split('\n').length : 0);
  const found = editCheckReport(await current());
  show?.result('Checking the written files for slips such as unclosed brackets', found
    ? { ok: false, text: `The check found ${count(found)} possible ${count(found) === 1 ? 'problem' : 'problems'}; asking the coder to fix them once`, why: found.split('\n')[0] }
    : { ok: true, text: 'Checked the written files: nothing found' });
  if (!found) return '';
  await role(`${task}\n\nA check of the files you just wrote found these possible problems:\n${found}\nFix each one that is a real mistake. Leave the code as it is where the check is wrong.`);
  const left = editCheckReport(await current());
  show?.result('Checking the files again after the fix', left
    ? { ok: false, text: `${count(left)} possible ${count(left) === 1 ? 'problem is' : 'problems are'} still found`, why: left.split('\n')[0] }
    : { ok: true, text: 'Checked again: the fix cleared every problem' });
  return left;
}

const firstLine = (text: string): string => text.split('\n')[0].slice(0, 120);

/** The last lines of a command's output, where the error usually is. */
const tail = (text: string, lines = 25): string => text.split('\n').slice(-lines).join('\n');

interface AfterEditInput { written: CodedFile[]; role: (t: string) => Promise<void>; show: CodingProgress; chatId?: string; unattended?: boolean }
/**
 * The person's own check after every edit (Coding rules, "Check after every edit"), such as a lint or type check. It runs in the
 * shell behind the chat's yes for commands. When it fails, the coder gets one try to fix what it reported, and it runs again.
 * Returns a line for the chat, or '' when no check is set, nothing was written, or the run has nobody to approve commands.
 */
async function runAfterEditCheck(task: string, { written, role, show, chatId, unattended }: AfterEditInput): Promise<string> {
  const { useWorkFolder } = require('./workFolder') as typeof import('./workFolder');
  const command = useWorkFolder.getState().afterEdit.trim();
  if (!command || !written.length || unattended) return '';
  const { runCodingTests } = require('./sandboxTestRunner') as typeof import('./sandboxTestRunner');
  const run = (again: boolean) => show.step(`Running your check after the edit${again ? ' again' : ''}: ${command}`, () => runCodingTests(command, chatId), (r) => (r.passed ? 'Your check passed' : 'Your check found problems'));
  let result: TestRunResult;
  try { result = await run(false); } catch (error) { return `Your check after the edit (${command}) did not run: ${firstLine(String((error as Error)?.message ?? error))}`; }
  if (result.passed) return `Your check after the edit (${command}) passed.`;
  await role(`${task}\n\nThe check "${command}" failed after your edit with:\n${tail(result.output)}\nFix what it reports in the files you changed.`);
  result = await run(true);
  return result.passed
    ? `Your check after the edit (${command}) failed once; the coder fixed it and it passed.`
    : `Your check after the edit (${command}) still fails after one fix. Last output:\n${tail(result.output, 12)}`;
}

/** The coding run's steps, shown live under the coding call: a checklist, each model call, each file as it is written, and test runs. */
interface CodingProgress {
  checklist: (labels: string[]) => void;
  done: (index: number, note?: string) => void;
  mark: (index: number, state: 'waiting' | 'running' | 'done', note?: string) => void;
  step: <T>(text: string, work: (update: (detail: string) => void) => Promise<T>, after?: (value: T) => string) => Promise<T>;
  result: (text: string, outcome: { ok: boolean; text: string; why?: string }) => void;
  planWrites: (paths: string[]) => void;
  write: (path: string, work: () => Promise<void>) => Promise<void>;
  tests: (command: string, attempt: number, work: () => Promise<TestRunResult>) => Promise<TestRunResult>;
  note: (text: string) => void;
}

function codingProgress(opts: CodingTaskOptions): CodingProgress {
  const key = opts.progressKey ?? opts.conversationId ?? live.currentRunKey();
  let planned: string[] = []; let doneWrites: string[] = [];
  const ledgerStep = codingStepRecorder(opts.ledgerJobId);
  const step: CodingProgress['step'] = async (text, work, after) => {
    const meta = { text, tool: 'coding', hash: codingStepHash(text) };
    if (!key) return ledgerStep(meta, () => work(() => undefined), after);
    const id = live.startStep(key, text, 'coding');
    const update = (detail: string) => live.setStepDetail(key, id, detail);
    try {
      const value = await ledgerStep(meta, () => work(update), after);
      live.endStep(key, id, { ok: true, ...(after ? { text: after(value) } : {}) });
      return value;
    } catch (error) {
      live.endStep(key, id, { ok: false, why: firstLine(String((error as Error)?.message ?? error)) });
      throw error;
    }
  };
  return {
    checklist: (labels) => key && live.setChecklist(key, 'This coding step', labels),
    done: (index, note) => key && live.markChecklist(key, index, { state: 'done', note }),
    mark: (index, state, note) => key && live.markChecklist(key, index, { state, note, next: false }),
    step,
    result: (text, outcome) => { if (!key) return; const id = live.startStep(key, text, 'coding'); live.endStep(key, id, outcome); },
    planWrites: (paths) => { planned = paths; doneWrites = []; },
    write: async (path, work) => {
      const at = planned.indexOf(path);
      const of = planned.length > 1 && at >= 0 ? ` (${at + 1} of ${planned.length})` : '';
      await step(`${opts.unattended ? 'Drafting' : 'Writing'} ${path}${of}`, work, () => `${opts.unattended ? 'Drafted' : 'Wrote'} ${path}${of}`);
      if (key && !opts.unattended) live.fileChanged(key, path);
      doneWrites.push(path);
      const next = planned.find((p) => !doneWrites.includes(p));
      // Partial progress, said plainly: what is done and what comes next.
      if (key && next && doneWrites.length) live.note(key, `${doneWrites.length} of ${planned.length} files done; now ${next}.`, 'coding');
    },
    tests: async (command, attempt, work) => {
      const text = `Running the tests${attempt > 1 ? ` again (try ${attempt})` : ''}: ${command}`;
      const ledgerWork = () => ledgerStep({ text, tool: 'run_tests', hash: codingStepHash(command) }, work, (run) => (run.passed ? 'The tests passed' : 'The tests failed'));
      if (!key) return ledgerWork();
      const id = live.startStep(key, text, 'coding');
      try {
        const run = await ledgerWork();
        const failing = run.output.split('\n').find((l) => /fail|error|expected/i.test(l)) ?? firstLine(run.output);
        live.endStep(key, id, run.passed ? { ok: true, text: 'The tests passed' } : { ok: false, text: 'The tests failed', why: firstLine(failing || 'no output') });
        return run;
      } catch (error) {
        live.endStep(key, id, { ok: false, why: firstLine(String((error as Error)?.message ?? error)) });
        throw error;
      }
    },
    note: (text) => key && live.note(key, text, 'coding'),
  };
}

/** Holds an unattended run's files as one change for the person to approve or reject, and says so in the reply. */
async function holdUnattended({ files, projectId, chatLines, conversationId }: { files: ProjectFiles; projectId: string; chatLines: string[]; conversationId?: string }): Promise<string> {
  const drafted = [...files.pending].map(([path, content]) => ({ path, content, summary: '' }));
  if (isSessionOnlyChat(conversationId)) return 'The draft was discarded because a private or protected chat cannot save changes for approval after the session.';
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
