/**
 * A short map of a project's code: each file with the names it declares at the top level. The coding prompt reads it, so the
 * model can find the right file without the whole project being sent. Pure: the files are passed in.
 */

export interface RepoFile { path: string; text: string }

/** The most characters the map may use. A larger project lists the first files and says how many were left out. */
export const REPO_MAP_CHARS = 3000;
const NAMES_PER_FILE = 12;

const DECLARED = /^\s*(?:export\s+(?:default\s+)?)?(?:(?:public|private|internal|protected)\s+)?(?:async\s+)?(?:function|class|interface|type|enum|def|fun|object)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORTED_VALUE = /^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)/gm;

/** The top-level names a file declares, in the order they appear, without repeats. */
export function declaredNames(text: string): string[] {
  const names: string[] = [];
  for (const re of [DECLARED, EXPORTED_VALUE]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) if (!names.includes(m[1])) names.push(m[1]);
  }
  return names.slice(0, NAMES_PER_FILE);
}

/** One line per file, sorted by path, cut to the character budget. */
export function buildRepoMap(files: RepoFile[], maxChars = REPO_MAP_CHARS): string {
  const lines: string[] = [];
  let used = 0;
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const [i, file] of sorted.entries()) {
    const names = declaredNames(file.text);
    const line = `${file.path}: ${names.length ? names.join(', ') : '(no top-level names)'}`;
    if (used + line.length > maxChars) return `${lines.join('\n')}\n...and ${sorted.length - i} more files.`;
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join('\n');
}
