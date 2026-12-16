/** Pick a sibling output path without replacing any earlier edited copy. */
export async function nextEditedCopyPath(path: string, exists: (candidate: string) => Promise<boolean>): Promise<string> {
  const slash = path.lastIndexOf('/');
  const directory = path.slice(0, slash + 1);
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  for (let version = 1; version <= 10_000; version += 1) {
    const suffix = version === 1 ? ' (edited)' : ` (edited ${version})`;
    const candidate = `${directory}${stem}${suffix}${extension}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error('Could not find an unused filename for the edited copy.');
}
