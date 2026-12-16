const reserved = new Set<string>();

function siblingCandidate(path: string, version: number): string {
  const slash = path.lastIndexOf('/');
  const directory = path.slice(0, slash + 1);
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  const suffix = version === 1 ? ' (edited)' : ` (edited ${version})`;
  return `${directory}${stem}${suffix}${extension}`;
}

/** Pick a sibling output path without replacing any earlier edited copy. */
export async function nextEditedCopyPath(path: string, exists: (candidate: string) => Promise<boolean>): Promise<string> {
  for (let version = 1; version <= 10_000; version += 1) {
    const candidate = siblingCandidate(path, version);
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error('Could not find an unused filename for the edited copy.');
}

/** Reserve an output name until its write ends, preventing two chats from targeting the same new copy. */
export async function reserveEditedCopyPath(path: string, exists: (candidate: string) => Promise<boolean>): Promise<{ path: string; release: () => void }> {
  for (let version = 1; version <= 10_000; version += 1) {
    const candidate = siblingCandidate(path, version);
    if (reserved.has(candidate) || await exists(candidate) || reserved.has(candidate)) continue;
    reserved.add(candidate);
    let active = true;
    return {
      path: candidate,
      release: () => {
        if (!active) return;
        active = false;
        reserved.delete(candidate);
      },
    };
  }
  throw new Error('Could not reserve an unused filename for the edited copy.');
}
