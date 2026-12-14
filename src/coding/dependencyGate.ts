/**
 * Dependency gate: a coding draft that adds a package, or changes a lockfile, is held until the user approves it.
 * Held drafts stay in memory with an id. Approving writes them all; nothing is written before that.
 * Pure: the file reads and writes are passed in, so tests fake only the device boundary.
 */
import type { CodedFile } from './codingRole';

export const LOCKFILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'];

const DEP_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;

export interface HeldChange {
  id: string;
  files: CodedFile[];
  /** One line per reason, such as `adds left-pad (package.json)`. Shown to the user with the approval request. */
  reasons: string[];
  /** The coding project (repo) the change belongs to. A rejection reason is saved under it. */
  repo?: string;
}

/** Package names listed in a package.json text. Unreadable JSON gives no names. */
export function dependencyNames(json: string): Set<string> {
  const names = new Set<string>();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json);
  } catch {
    return names;
  }
  for (const field of DEP_FIELDS) {
    const block = parsed[field];
    if (block && typeof block === 'object') Object.keys(block).forEach((name) => names.add(name));
  }
  return names;
}

/** Lists why a set of drafted files needs approval. An empty list means the change may be written now. */
export async function findDependencyReasons(files: CodedFile[], readText: (path: string) => Promise<string | null>): Promise<string[]> {
  const reasons: string[] = [];
  for (const file of files) {
    const base = file.path.split('/').pop() ?? file.path;
    if (LOCKFILES.includes(base)) {
      reasons.push(`changes the lockfile ${file.path}`);
      continue;
    }
    if (base !== 'package.json') continue;
    const before = dependencyNames((await readText(file.path)) ?? '{}');
    for (const name of dependencyNames(file.content)) {
      if (!before.has(name)) reasons.push(`adds ${name} (${file.path})`);
    }
  }
  return reasons;
}

const held = new Map<string, HeldChange>();
let counter = 0;

/** Keeps a draft until the user decides. Returns the held record, with its id. */
export function holdChange(files: CodedFile[], reasons: string[], repo?: string): HeldChange {
  counter += 1;
  const change: HeldChange = { id: `held-${counter}`, files, reasons, ...(repo ? { repo } : {}) };
  held.set(change.id, change);
  return change;
}

/** Adds changes read back from storage. Ids already held are kept, and the id counter moves past every restored id. */
export function restoreHeldChanges(changes: HeldChange[]): void {
  for (const change of changes) {
    if (held.has(change.id)) continue;
    held.set(change.id, change);
    const n = Number(change.id.replace(/^held-/, ''));
    if (Number.isSafeInteger(n) && n > counter) counter = n;
  }
}

export function listHeldChanges(): HeldChange[] {
  return [...held.values()];
}

/** Writes a held draft after the user approves it. Throws when the id is unknown, or when a write fails or is declined (the rest stays held). */
export async function approveHeldChange(id: string, writeFile: (path: string, content: string) => Promise<void>): Promise<string[]> {
  const change = held.get(id);
  if (!change) throw new Error(`No held change with id ${id}.`);
  const done: string[] = [];
  for (const file of change.files) {
    try {
      await writeFile(file.path, file.content);
    } catch (error) {
      // What was not written stays held, so the person can approve it again; nothing is lost and nothing is called written.
      held.set(id, { ...change, files: change.files.filter((f) => !done.includes(f.path)) });
      const why = error instanceof Error ? error.message : String(error);
      throw new Error(`${file.path} was not written: ${why}${done.length ? ` Written: ${done.join(', ')}.` : ''} The rest is still held.`);
    }
    done.push(file.path);
  }
  held.delete(id);
  return done;
}

/** Drops a held draft the user refuses. Returns false when the id is unknown. */
export function rejectHeldChange(id: string): boolean {
  return held.delete(id);
}
