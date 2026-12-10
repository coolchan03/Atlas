/**
 * Per-project coding memory: short notes (decisions, past failures, "do not do this again") kept in one file per project
 * and loaded into the next coding prompt for that project only.
 * Pure: the file calls are passed in, so tests fake only the device boundary.
 */

/** Longest note kept. A longer note is cut so one note cannot flood every later prompt. */
export const MAX_NOTE_CHARS = 300;

/** Most recent notes loaded into a prompt. Older notes stay in the file but are not sent. */
export const MAX_LOADED_NOTES = 50;

/** The memory file for one project. The project id is reduced to safe filename characters. */
export function codingMemoryPath(projectId: string): string {
  const safe = projectId.replace(/[^A-Za-z0-9_-]/g, '_') || 'default';
  return `CODING_MEMORY_${safe}.md`;
}

function oneLine(note: string): string {
  const flat = note.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_NOTE_CHARS ? `${flat.slice(0, MAX_NOTE_CHARS - 1)}…` : flat;
}

/** Reads the project's notes as a bulleted block, newest last. Empty when the project has no notes yet. */
export async function loadCodingMemory(projectId: string, readText: (path: string) => Promise<string | null>): Promise<string> {
  const text = await readText(codingMemoryPath(projectId));
  if (!text) return '';
  const lines = text.split('\n').filter((line) => line.startsWith('- '));
  return lines.slice(-MAX_LOADED_NOTES).join('\n');
}

/** Appends one note to the project's memory file. An empty note is ignored. */
export async function saveCodingNote(
  projectId: string,
  note: string,
  appendText: (path: string, line: string) => Promise<void>,
): Promise<void> {
  const flat = oneLine(note);
  if (!flat) return;
  await appendText(codingMemoryPath(projectId), `- ${flat}\n`);
}
