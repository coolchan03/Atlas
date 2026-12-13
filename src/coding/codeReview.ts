/**
 * Review loop for an ordinary coding task: after the files are written, a reviewer reads them and lists real problems
 * (bugs, missing pieces the task asked for, secrets, files over the size limit). Each round with findings asks the coder
 * to fix them, then reviews again, for at most REVIEW_ROUNDS rounds (reviewLoop.ts bounds it).
 * Pure over the injected ask and fix, so tests run without a model.
 */
import type { CodedFile } from './codingRole';
import { runReviewLoop, type Finding } from './reviewLoop';
import { MAX_FILE_LINES } from './reviewChecklist';
import { parseRecord } from '../utils/parseRecord';

export const REVIEW_ROUNDS = 2;
/** Characters of each file the reviewer sees, so a big file does not crowd out the rest. */
const FILE_CHARS = 6000;
const SECRET = /(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/;

export interface CodeReviewDeps {
  /** One model call with the prompt; returns the reply text. */
  ask: (prompt: string) => Promise<string>;
  /** Asks the coder to change the files for these findings. */
  fix: (findings: Finding[]) => Promise<void>;
  /** The latest text of the written files, read again before each review. */
  files: () => Promise<CodedFile[]>;
}

/** Problems a script can see without a model: secrets and files longer than the limit. */
export function quickFindings(files: CodedFile[]): Finding[] {
  const out: Finding[] = [];
  for (const f of files) {
    if (SECRET.test(f.content)) out.push({ id: `secret:${f.path}`, text: `${f.path} holds what looks like a key or token. Read it from settings instead.` });
    const lines = f.content.split('\n').length;
    if (lines > MAX_FILE_LINES) out.push({ id: `size:${f.path}`, text: `${f.path} has ${lines} lines; split it to stay under ${MAX_FILE_LINES}.` });
  }
  return out;
}

export function reviewPrompt(task: string, files: CodedFile[]): string {
  const shown = files.map((f) => `--- ${f.path}\n${f.content.slice(0, FILE_CHARS)}`).join('\n\n');
  return [
    'You review code someone just wrote for this task:',
    task,
    'List only real problems: bugs, crashes, wrong logic, or something the task asked for that is missing. Skip style.',
    'Reply with only JSON: {"findings":[{"file":"path","problem":"one sentence"}]}. Use an empty list when the code is fine.',
    shown,
  ].join('\n\n');
}

/** Reads the reviewer reply. An unreadable reply counts as no findings, so a confused reviewer cannot loop the coder. */
export function parseFindings(text: string): Finding[] {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  try {
    const parsed = parseRecord(text.slice(start, end + 1), 'The review') as { findings?: unknown };
    if (!Array.isArray(parsed.findings)) return [];
    return parsed.findings
      .filter((f: any) => typeof f?.problem === 'string' && f.problem.trim())
      .slice(0, 8)
      .map((f: any, i: number) => ({ id: `review:${i}:${String(f.file ?? '')}`, text: f.file ? `${f.file}: ${f.problem}` : f.problem }));
  } catch {
    return [];
  }
}

/** The fix request sent back to the coder. */
export function fixTask(task: string, findings: Finding[]): string {
  return [task, 'A review of the files you wrote found these problems. Fix them and change nothing else:', ...findings.map((f) => `- ${f.text}`)].join('\n');
}

/** Runs the bounded review and returns one chat line on how it ended. */
export async function reviewCodingRun(task: string, deps: CodeReviewDeps): Promise<string> {
  const result = await runReviewLoop(
    REVIEW_ROUNDS,
    async () => {
      const files = await deps.files();
      const quick = quickFindings(files);
      return [...quick, ...parseFindings(await deps.ask(reviewPrompt(task, files)))];
    },
    deps.fix,
  );
  const fixed = result.rounds.slice(0, -1).reduce((n, r) => n + r.findings.length, 0);
  if (result.status === 'clean') return fixed ? `Review: fixed ${fixed} problem${fixed === 1 ? '' : 's'}, and the last review found none.` : 'Review: no problems found.';
  const open = result.rounds[result.rounds.length - 1].findings;
  return `Review: still open after ${result.rounds.length} rounds:\n${open.map((f) => `- ${f.text}`).join('\n')}`;
}
