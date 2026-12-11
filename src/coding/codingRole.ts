import type { ExactEdit } from './exactEdit';
/**
 * The coding role: sends the task and the project rules to the model, writes each generated file into the project, and
 * returns only the path and a short summary of each file for the chat. The file contents never enter the chat context.
 * Pure: the model call and the file write are passed in, so tests fake only the device boundary.
 */

/** One file the model produced. `summary` is the model's one-line description, shown in chat. */
export interface CodedFile {
  path: string;
  /** The full file text. Empty when the file is changed by `edits` instead. */
  content: string;
  summary: string;
  /** Exact replacements for an existing file, applied to its current text. */
  edits?: ExactEdit[];
}

export interface CodingDraft {
  files: CodedFile[];
}

export interface CodingRoleInput {
  task: string;
  rules: string;
  /** Notes saved for this project by earlier tasks. Empty when there are none. */
  memory?: string;
  generate: (prompt: string) => Promise<CodingDraft>;
  writeFile: (path: string, content: string) => Promise<void>;
}

export interface CodingRoleResult {
  paths: string[];
  /** One line per file: `path: summary`. The only text from the output that reaches the chat. */
  chatMessage: string;
}

/** Longest summary shown in chat. Longer model text is cut so a verbose summary cannot flood the chat. */
export const MAX_SUMMARY_CHARS = 200;

/** The prompt the coding role sends: the project rules come first, so every task runs under them. */
export function buildCodingPrompt(task: string, rules: string, memory = ''): string {
  const rulesBlock = rules.trim() || '(this project has no rules file)';
  const memoryBlock = memory.trim() ? ['Notes from earlier tasks in this project:', memory.trim(), ''] : [];
  return ['Project rules. Follow every rule:', rulesBlock, '', ...memoryBlock, 'Task:', task.trim()].join('\n');
}

function clipSummary(summary: string): string {
  const flat = summary.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_SUMMARY_CHARS ? `${flat.slice(0, MAX_SUMMARY_CHARS - 1)}…` : flat;
}

/** Runs one coding task: generate, write every file to disk, then report paths and summaries only. */
export async function runCodingRole(input: CodingRoleInput): Promise<CodingRoleResult> {
  const draft = await input.generate(buildCodingPrompt(input.task, input.rules, input.memory));
  const paths: string[] = [];
  const lines: string[] = [];
  for (const file of draft.files) {
    await input.writeFile(file.path, file.content);
    paths.push(file.path);
    lines.push(`${file.path}: ${clipSummary(file.summary)}`);
  }
  return { paths, chatMessage: lines.join('\n') };
}
