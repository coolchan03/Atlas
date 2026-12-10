/**
 * Project rules for coding roles: a plain-text file in the project documents that every coding role reads before it acts.
 * Pure: the caller passes in how to read a file, so tests fake only that device boundary.
 */

/** File name of the per-project rules text, relative to the project documents folder. */
export const CODING_RULES_FILE = 'CODING_RULES.md';

/** Reads the project's rules text. A missing file gives an empty string, so a project without rules still runs. */
export async function loadCodingRules(readText: (path: string) => Promise<string | null>): Promise<string> {
  const text = await readText(CODING_RULES_FILE);
  return text ? text.trim() : '';
}

/** Saves the user's edited rules. The next coding task reads the file again, so the edit applies at once. */
export async function saveCodingRules(text: string, writeText: (path: string, content: string) => Promise<void>): Promise<void> {
  await writeText(CODING_RULES_FILE, `${text.trim()}\n`);
}
