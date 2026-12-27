/**
 * Standard error categories and recovery wording (audit H18). Every failed action should say what kind of problem
 * happened, at which stage, and what the person can do next. Pure, so every message can be tested.
 */
import type { StatusTone } from './system';

export type ErrorCategory = 'network' | 'permission' | 'model' | 'input' | 'storage' | 'tool' | 'unknown';

export interface ErrorCategoryInfo {
  id: ErrorCategory;
  /** Short heading shown above the message. */
  label: string;
  tone: StatusTone;
  /** What usually causes this kind of failure. */
  hint: string;
  /** The most useful next step. */
  recovery: string;
}

export const ERROR_CATEGORIES: Record<ErrorCategory, ErrorCategoryInfo> = {
  network: { id: 'network', label: 'Connection problem', tone: 'warning', hint: 'Atlantis could not reach the service or the internet connection dropped.', recovery: 'Check the connection, then try again.' },
  permission: { id: 'permission', label: 'Not allowed', tone: 'warning', hint: 'The action needs permission that was refused or is not granted.', recovery: 'Review the permission, allow it if you agree, then try again.' },
  model: { id: 'model', label: 'Model problem', tone: 'error', hint: 'The model could not load, ran out of memory, or the answer was cut off.', recovery: 'Load a smaller model or free memory, then try again.' },
  input: { id: 'input', label: 'Check the input', tone: 'info', hint: 'Something required is missing or not in the expected form.', recovery: 'Fix the marked input and try again.' },
  storage: { id: 'storage', label: 'File problem', tone: 'error', hint: 'A file or folder could not be read, saved or opened.', recovery: 'Check free space and the folder permission, then try again.' },
  tool: { id: 'tool', label: 'Tool failed', tone: 'error', hint: 'A tool or command reported an error, so the action did not finish.', recovery: 'Read the details, change the request or the setup, then try again.' },
  unknown: { id: 'unknown', label: 'Something went wrong', tone: 'error', hint: 'The action did not finish and the cause is not clear.', recovery: 'Try again. If it fails the same way, make a support report.' },
};

const RULES: Array<{ category: ErrorCategory; test: RegExp }> = [
  { category: 'permission', test: /\b(permission|denied|not allowed|refused|forbidden|unauthori[sz]ed|approval|access is denied|401|403)\b/i },
  { category: 'model', test: /\b(model|gguf|context (length|window)|out of memory|memory|llama|quantiz|token limit|overloaded)\b/i },
  { category: 'storage', test: /\b(file|folder|disk|storage|save|written|read-only|enospc|enoent|no such file|quota)\b/i },
  { category: 'network', test: /\b(network|offline|internet|timed? ?out|timeout|dns|socket|unreachable|fetch|connection|http 5\d\d|502|503|504)\b/i },
  { category: 'input', test: /\b(invalid|missing|required|too (large|long|big)|unsupported|empty|not a valid|must start|must be)\b/i },
  { category: 'tool', test: /\b(tool|command|script|shell|exit code|browser|page|element|api|server)\b/i },
];

export interface ErrorClassification {
  category: ErrorCategory;
  label: string;
  tone: StatusTone;
  hint: string;
  recovery: string;
}

/** Picks a category from an explicit choice, an HTTP status or the message wording. */
export function classifyError(message: string, opts: { category?: ErrorCategory; status?: number } = {}): ErrorClassification {
  const explicit = opts.category;
  const status = opts.status;
  let category: ErrorCategory = explicit ?? 'unknown';
  if (!explicit) {
    if (status === 401 || status === 403) category = 'permission';
    else if (status !== undefined && status >= 500) category = 'network';
    else if (status !== undefined && status >= 400) category = 'input';
    else category = RULES.find((rule) => rule.test.test(message))?.category ?? 'unknown';
  }
  const info = ERROR_CATEGORIES[category];
  return { category: info.id, label: info.label, tone: info.tone, hint: info.hint, recovery: info.recovery };
}

/** One compact line for logs and support reports: category, optional stage and the plain message. */
export function errorLine(message: string, opts: { category?: ErrorCategory; stage?: string } = {}): string {
  const info = classifyError(message, { category: opts.category });
  const where = opts.stage ? ` at ${opts.stage}` : '';
  return `[${info.label}${where}] ${message.trim() || 'No details were given.'}`;
}

/** A short stage trace such as "model -> tool -> save" for the failure card. */
export function formatStageTrace(stages: string[]): string {
  return stages.map((s) => s.trim()).filter(Boolean).join(' > ');
}
