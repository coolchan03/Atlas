/**
 * Atomic and reversible edits (audit H16): read before write, compare the version that was read, keep a backup,
 * write through a temporary file and restore the old text if the save fails. The file layer is injected so the same
 * logic works on a device file layer, a project store or the in-memory test layer below.
 */

export interface FileIo {
  read(path: string): Promise<string | null>;
  write(path: string, content: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** When present, used to swap the temporary file into place in one step. */
  rename?(from: string, to: string): Promise<void>;
}

export interface AtomicEditRequest {
  /** The full new text. */
  next: string;
  /** The version returned by a previous readWithVersion or atomicEditFile. A mismatch saves nothing. */
  expectedVersion?: string;
  /** Suffix for the backup copy. Default ".bak". */
  backupSuffix?: string;
}

export interface AtomicEditResult {
  ok: boolean;
  path: string;
  version?: string;
  backupPath?: string;
  error?: string;
  /** True when the file changed since it was read, so nothing was written. */
  conflict?: boolean;
}

/** A short deterministic content version. Not a security hash; it detects changed text between read and write. */
export function contentVersion(text: string | null): string {
  if (text === null) return 'missing';
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) % 4294967296;
  return `v${hash.toString(16)}-${text.length}`;
}

export interface ReadResult { path: string; text: string | null; version: string; exists: boolean }

/** Reads a file together with the version token to pass back on save. */
export async function readWithVersion(io: FileIo, path: string): Promise<ReadResult> {
  const text = await io.read(path);
  return { path, text, version: contentVersion(text), exists: text !== null };
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function restoreOriginal(io: FileIo, path: string, original: string | null): Promise<void> {
  try {
    if (original === null) await io.remove(path);
    else await io.write(path, original);
  } catch {
    // The backup copy, when one was written, is still on disk for rollbackFile.
  }
}

/**
 * Saves `next` to `path` safely. Refuses on a version conflict, keeps the old text at `path + backupSuffix`, and
 * restores it when the final write fails. Returns the new version token for the next edit.
 */
export async function atomicEditFile(io: FileIo, path: string, request: AtomicEditRequest): Promise<AtomicEditResult> {
  let original: string | null;
  try {
    original = await io.read(path);
  } catch (error) {
    return { ok: false, path, error: `The file could not be read: ${messageOf(error)}` };
  }
  const currentVersion = contentVersion(original);
  if (request.expectedVersion !== undefined && request.expectedVersion !== currentVersion) {
    return { ok: false, path, conflict: true, error: 'The file changed after it was read, so nothing was saved.' };
  }
  const backupPath = `${path}${request.backupSuffix ?? '.bak'}`;
  if (original !== null) {
    try {
      await io.write(backupPath, original);
    } catch (error) {
      return { ok: false, path, error: `A backup could not be saved, so nothing was changed: ${messageOf(error)}` };
    }
  }
  const tempPath = `${path}.tmp`;
  try {
    await io.write(tempPath, request.next);
  } catch (error) {
    await io.remove(tempPath).catch(() => undefined);
    return { ok: false, path, backupPath: original !== null ? backupPath : undefined, error: `The new text could not be prepared: ${messageOf(error)}` };
  }
  try {
    if (io.rename) await io.rename(tempPath, path);
    else await io.write(path, request.next);
  } catch (error) {
    await io.remove(tempPath).catch(() => undefined);
    await restoreOriginal(io, path, original);
    return { ok: false, path, backupPath: original !== null ? backupPath : undefined, error: `The save failed and the old text was restored: ${messageOf(error)}` };
  }
  return { ok: true, path, version: contentVersion(request.next), backupPath: original !== null ? backupPath : undefined };
}

/** Puts the backup copy back. Returns false when no backup exists. */
export async function rollbackFile(io: FileIo, path: string, backupPath: string): Promise<boolean> {
  const backup = await io.read(backupPath).catch(() => null);
  if (backup === null) return false;
  try {
    await io.write(path, backup);
    return true;
  } catch {
    return false;
  }
}

export interface MemoryFileIo extends FileIo {
  snapshot(): Record<string, string>;
}

export interface MemoryFileIoHooks {
  /** Return true to make a write or rename to that path fail. */
  fail?: (path: string, count: number) => boolean;
  /** Leave out rename to exercise the direct-write commit path. */
  noRename?: boolean;
}

/** In-memory file layer for tests and previews. Every write and rename is counted for failure injection. */
export function memoryFileIo(initial: Record<string, string> = {}, hooks: MemoryFileIoHooks = {}): MemoryFileIo {
  const files = new Map<string, string>(Object.entries(initial));
  let writes = 0;
  const io: MemoryFileIo = {
    read: async (path) => (files.has(path) ? files.get(path)! : null),
    write: async (path, content) => {
      writes += 1;
      if (hooks.fail?.(path, writes)) throw new Error(`Simulated write failure at ${path}`);
      files.set(path, content);
    },
    remove: async (path) => { files.delete(path); },
    snapshot: () => Object.fromEntries(files.entries()),
  };
  if (!hooks.noRename) {
    io.rename = async (from, to) => {
      writes += 1;
      if (hooks.fail?.(to, writes)) throw new Error(`Simulated rename failure at ${to}`);
      if (!files.has(from)) throw new Error(`Missing temporary file ${from}`);
      files.set(to, files.get(from)!);
      files.delete(from);
    };
  }
  return io;
}
