/**
 * Resuming a coding project that was left unfinished. The brief is built from what is on disk and in the project's coding notes, not from a
 * chat that may be gone: the files (as a map of their top-level names), the notes saved by earlier tasks, and every TODO or FIXME left in
 * the code. The coding chat that starts from it is asked to say what looks unfinished, then do the next step (planning first when the
 * job is big). Pure text building; resumeCodingProject.ts reads the files and starts the chat.
 */
import type { RepoFile } from './repoMap';

export const MAX_TODOS = 30;
const MARKER = /(?:\/\/|#|\/\*|<!--|--)\s*(TODO|FIXME|XXX)\b[:\s-]*(.*)$/i;

export interface TodoItem { path: string; line: number; text: string }

/** Every TODO, FIXME or XXX comment in the files, in file order, cut to a bounded list. */
export function findTodos(files: RepoFile[], limit = MAX_TODOS): TodoItem[] {
  const out: TodoItem[] = [];
  for (const file of files) {
    const lines = file.text.split('\n');
    for (let i = 0; i < lines.length && out.length < limit; i += 1) {
      const m = MARKER.exec(lines[i]);
      if (m) out.push({ path: file.path, line: i + 1, text: (m[2].replace(/\*\/|-->/g, '').trim() || m[1].toUpperCase()).slice(0, 160) });
    }
    if (out.length >= limit) break;
  }
  return out;
}

export interface ResumeInput { projectName: string; fileMap: string; notes: string; todos: TodoItem[]; fileCount: number }

/** The message the resumed coding chat starts with. */
export function buildResumeBrief(input: ResumeInput): string {
  const parts = [`Resume work on the project "${input.projectName}". It was left unfinished. Read what follows, say in a few lines what looks unfinished, then do the next step. If the rest of the job is big, call step_plan first.`];
  if (!input.fileCount) parts.push('The project has no code files yet, so start from what the person asks for next.');
  if (input.fileMap) parts.push(`Files (${input.fileCount}) and their top-level names:\n${input.fileMap}`);
  if (input.notes.trim()) parts.push(`Notes saved by earlier tasks:\n${input.notes.trim()}`);
  if (input.todos.length) parts.push(`Left in the code:\n${input.todos.map((t) => `- ${t.path}:${t.line} ${t.text}`).join('\n')}`);
  else if (input.fileCount) parts.push('No TODO or FIXME comments were found in the code.');
  return parts.join('\n\n');
}
