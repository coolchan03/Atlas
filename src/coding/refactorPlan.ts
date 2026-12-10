/**
 * Refactor job: plans a rename or a file move as a list of edits. Pure. Nothing is applied; the caller shows the
 * list and applies it only after a person approves.
 */
export interface FileEdit { file: string; line: number; before: string; after: string }
export interface RefactorPlan { edits: FileEdit[]; renamedFiles: Array<{ from: string; to: string }>; warnings: string[] }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Plans a symbol rename across the given files, matching whole words only. */
export function planRename(files: Record<string, string>, from: string, to: string): RefactorPlan {
  if (!/^[A-Za-z_$][\w$]*$/.test(to)) throw new Error(`"${to}" is not a valid identifier.`);
  const re = new RegExp(`(?<![\\w$])${escapeRe(from)}(?![\\w$])`, 'g');
  const edits: FileEdit[] = [];
  const warnings: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    text.split('\n').forEach((line, i) => {
      if (!re.test(line)) { re.lastIndex = 0; return; }
      re.lastIndex = 0;
      edits.push({ file, line: i + 1, before: line, after: line.replace(re, to) });
    });
  }
  if (edits.length === 0) warnings.push(`"${from}" was not found in any file.`);
  return { edits, renamedFiles: [], warnings };
}

/** Plans moving a file: the new path, and the import lines that point at the old path. */
export function planMove(files: Record<string, string>, from: string, to: string): RefactorPlan {
  const stem = (p: string) => p.replace(/\.(tsx?|jsx?)$/, '');
  const oldRef = new RegExp(`(['"])((?:\\.{1,2}/)*)${escapeRe(stem(from).replace(/^src\//, ''))}\\1`);
  const edits: FileEdit[] = [];
  const warnings: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    if (file === from) continue;
    text.split('\n').forEach((line, i) => {
      if (/\b(from|import|require)\b/.test(line) && oldRef.test(line)) {
        edits.push({ file, line: i + 1, before: line, after: line.replace(oldRef, (_m, q: string, prefix: string) => `${q}${prefix}${stem(to).replace(/^src\//, '')}${q}`) });
      }
    });
  }
  if (!(from in files)) warnings.push(`"${from}" is not in the file list.`);
  return { edits, renamedFiles: [{ from, to }], warnings: warnings.concat('Relative import paths are rewritten only when they name the old file.') };
}
