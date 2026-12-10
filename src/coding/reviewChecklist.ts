/**
 * Review before a PR: a checklist run over a diff. It returns pass, or the list of items that failed.
 * Reuses the dependency gate for the new-package item.
 * Pure: the file read is passed in, so tests fake only the device boundary.
 */
import type { CodedFile } from './codingRole';
import { findDependencyReasons } from './dependencyGate';

/** Longest file a change may leave in the project, in lines. Shared with the generated-file budget. */
export const MAX_FILE_LINES = 500;

/** Credential-looking text. Checked against the content of each changed file. */
const SECRET_PATTERNS: RegExp[] = [
  /AKIA[0-9A-Z]{16}/,
  /gh[pousr]_[A-Za-z0-9]{36,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /(?:api[_-]?key|secret|token|password)\s*[:=]\s*['"][^'"\s]{8,}['"]/i,
];

export type ReviewItemId = 'tests_added' | 'no_new_dependency' | 'no_secrets' | 'file_size';

export interface ReviewItemFailure {
  id: ReviewItemId;
  detail: string;
}

export interface ReviewDiff {
  /** Files the diff adds or changes, with their new content. */
  files: CodedFile[];
}

export type ReviewResult = { verdict: 'pass' } | { verdict: 'fail'; failing: ReviewItemFailure[] };

/** Number of lines in a file. A trailing newline does not add a line. */
export function lineCount(content: string): number {
  return content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
}

function isTestPath(path: string): boolean {
  return /(^|\/)__tests__\//.test(path) || /\.(test|spec)\.[jt]sx?$/.test(path);
}

function isSourcePath(path: string): boolean {
  return /^src\/.*\.[jt]sx?$/.test(path) && !isTestPath(path);
}

/** Runs every checklist item over the diff. An empty failing list means the diff passes. */
export async function reviewDiff(diff: ReviewDiff, readText: (path: string) => Promise<string | null>): Promise<ReviewResult> {
  const failing: ReviewItemFailure[] = [];
  const paths = diff.files.map((f) => f.path);

  const sources = paths.filter(isSourcePath);
  if (sources.length > 0 && !paths.some(isTestPath)) {
    failing.push({ id: 'tests_added', detail: `changes ${sources.join(', ')} with no test file in the diff` });
  }

  for (const reason of await findDependencyReasons(diff.files, readText)) {
    failing.push({ id: 'no_new_dependency', detail: reason });
  }

  for (const file of diff.files) {
    if (SECRET_PATTERNS.some((p) => p.test(file.content))) {
      failing.push({ id: 'no_secrets', detail: `${file.path} contains a credential-like value` });
    }
    const lines = lineCount(file.content);
    if (lines > MAX_FILE_LINES) {
      failing.push({ id: 'file_size', detail: `${file.path} is ${lines} lines (limit ${MAX_FILE_LINES})` });
    }
  }

  return failing.length > 0 ? { verdict: 'fail', failing } : { verdict: 'pass' };
}
