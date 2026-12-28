/**
 * File checkpoints: copies of a file taken before Atlas changes it, kept so the person can go back
 * to an older version later. A file can keep the last 20 checkpoints and the whole list is capped
 * at 200. Private and protected chats are never saved here. The list lives in app storage; the
 * saved text of each checkpoint lives in its own file in the app's documents folder.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNFS from 'react-native-fs';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { localUniqueId } from '../../utils/uniqueId';
import { changesText } from '../../coding/lineDiff';
import { isSessionOnlyChat } from '../tools/chatPrivacy';

export interface FileCheckpoint {
  id: string;
  at: number;
  /** The file that changed, as an absolute path. */
  path: string;
  /** What the change was, for the list: "Before replace", "Before adding to", or "Before restore". */
  note: string;
  /** True when the file existed before the change; false means restoring removes the file. */
  existed: boolean;
  /** Size of the saved text, in characters. */
  chars: number;
  /** Hash of the text Atlantis wrote after this checkpoint, when known. Detects later external edits. */
  expectedAfterHash?: string;
  conversationId?: string;
  projectId?: string;
}

export interface CheckpointFilter {
  path?: string;
  conversationId?: string;
  projectId?: string;
}

export interface SaveCheckpointOptions {
  note?: string;
  conversationId?: string;
  projectId?: string;
}

/** Newest checkpoints kept for one file. */
export const MAX_CHECKPOINTS_PER_FILE = 20;
/** Newest checkpoints kept in all. */
export const MAX_CHECKPOINTS = 200;
/** Longest text saved for a checkpoint. A bigger file is written without a checkpoint. */
export const MAX_CHECKPOINT_CHARS = 1_000_000;

const checkpointDir = (): string => `${RNFS.DocumentDirectoryPath}/atlas-file-checkpoints`;
const backupPath = (id: string): string => `${checkpointDir()}/${id}.txt`;

interface CheckpointState {
  entries: FileCheckpoint[];
  append: (entry: FileCheckpoint) => void;
  remove: (ids: string[]) => void;
}

export const useFileCheckpoints = create<CheckpointState>()(persist((set, get) => ({
  entries: [],
  append: (entry) => set({ entries: [entry, ...get().entries] }),
  remove: (ids) => set((s) => ({ entries: s.entries.filter((e) => !ids.includes(e.id)) })),
}), {
  name: 'atlas-file-checkpoints',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ entries: s.entries }),
}));

async function dropBackup(id: string): Promise<void> {
  try { if (await RNFS.exists(backupPath(id))) await RNFS.unlink(backupPath(id)); } catch { /* a leftover file is harmless */ }
}

/** Drops the oldest checkpoints over the per-file limit and over the overall limit, with their saved text. */
async function pruneCheckpoints(keepId: string): Promise<void> {
  const all = useFileCheckpoints.getState().entries;
  const keep = all.find((e) => e.id === keepId);
  const sameFile = all.filter((e) => e.path === keep?.path);
  const overFile = new Set(sameFile.slice(MAX_CHECKPOINTS_PER_FILE).map((e) => e.id));
  const overAll = new Set(all.slice(MAX_CHECKPOINTS).map((e) => e.id));
  const drop = all.filter((e) => (overFile.has(e.id) || overAll.has(e.id)) && e.id !== keepId).map((e) => e.id);
  if (!drop.length) return;
  useFileCheckpoints.getState().remove(drop);
  for (const id of drop) await dropBackup(id);
}

/**
 * Saves the text a file has now as a checkpoint. Returns the entry, or null when nothing was saved
 * (a private or protected chat, a file bigger than the cap, or a file that could not be read).
 * Callers may call this before any change; it never throws, so a write is never blocked by it.
 */
export async function saveFileCheckpoint(path: string, opts: SaveCheckpointOptions = {}): Promise<FileCheckpoint | null> {
  if (isSessionOnlyChat(opts.conversationId)) return null;
  try {
    const existed = await RNFS.exists(path);
    let text = '';
    if (existed) {
      text = await RNFS.readFile(path, 'utf8');
      if (text.length > MAX_CHECKPOINT_CHARS) return null;
    }
    const id = localUniqueId('cp');
    if (existed) {
      await RNFS.mkdir(checkpointDir());
      await RNFS.writeFile(backupPath(id), text, 'utf8');
    }
    const entry: FileCheckpoint = {
      id, at: Date.now(), path, note: opts.note ?? 'Before change', existed, chars: text.length,
      ...(opts.conversationId ? { conversationId: opts.conversationId } : {}),
      ...(opts.projectId ? { projectId: opts.projectId } : {}),
    };
    useFileCheckpoints.getState().append(entry);
    await pruneCheckpoints(id);
    return entry;
  } catch { return null; }
}

/** Saved checkpoints, newest first, filtered by file, chat or project when given. */
/** Records the text Atlantis wrote after a checkpoint, so a later restore can detect an outside edit. */
export function markFileCheckpointApplied(id: string, writtenText: string): void {
  const hash = checkpointContentHash(writtenText);
  useFileCheckpoints.setState((state) => {
    const path = state.entries.find((entry) => entry.id === id)?.path;
    return {
      entries: state.entries.map((entry) =>
        entry.id === id || (path && entry.path === path) ? { ...entry, expectedAfterHash: hash } : entry),
    };
  });
}

export function listFileCheckpoints(filter: CheckpointFilter = {}): FileCheckpoint[] {
  return useFileCheckpoints.getState().entries.filter((e) =>
    (!filter.path || e.path === filter.path) &&
    (!filter.conversationId || e.conversationId === filter.conversationId) &&
    (!filter.projectId || e.projectId === filter.projectId));
}

function findCheckpoint(id: string): FileCheckpoint {
  const entry = useFileCheckpoints.getState().entries.find((e) => e.id === id);
  if (!entry) throw new Error('There is no saved checkpoint with that id.');
  return entry;
}

/** The saved text of a checkpoint. Null when the file did not exist at that checkpoint. */
export async function checkpointText(id: string): Promise<string | null> {
  const entry = findCheckpoint(id);
  if (!entry.existed) return null;
  if (!(await RNFS.exists(backupPath(id)))) throw new Error('The saved text for that checkpoint is gone.');
  return RNFS.readFile(backupPath(id), 'utf8');
}

/** Small stable text hash used to notice an external edit before a restore. */
export function checkpointContentHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a-${hash.toString(16).padStart(8, '0')}-${text.length}`;
}

/**
 * Puts a file back to a saved checkpoint. The state before the restore is kept as a new checkpoint,
 * so the restore itself can be taken back. A checkpoint made before the file existed removes the file.
 * When a file exists now and a safety copy cannot be saved (the file is larger than the cap, cannot be
 * read, or belongs to a private, locked or deleted chat), the restore stops and the file is not touched.
 * Pass `expectedCurrentHash` from the caller that made the last approved edit: if the file changed
 * outside Atlantis since then, the restore stops and leaves the file untouched.
 */
export async function restoreFileCheckpoint(id: string, options: { expectedCurrentHash?: string } = {}): Promise<string> {
  const entry = findCheckpoint(id);
  const text = await checkpointText(id);
  const currentExists = await RNFS.exists(entry.path);
  const expectedHash = options.expectedCurrentHash ?? entry.expectedAfterHash;
  if (expectedHash) {
    const current = currentExists ? await RNFS.readFile(entry.path, 'utf8') : null;
    if (current === null || checkpointContentHash(current) !== expectedHash) {
      throw new Error(`Nothing was changed. ${entry.path} was edited outside Atlantis after the approved change. Review the diff before restoring.`);
    }
  }
  if (currentExists) {
    const safety = await saveFileCheckpoint(entry.path, {
      note: 'Before restore',
      ...(entry.conversationId ? { conversationId: entry.conversationId } : {}),
      ...(entry.projectId ? { projectId: entry.projectId } : {}),
    });
    if (!safety) {
      throw new Error(`Nothing was changed. Atlantis could not save a safety copy of ${entry.path} before the restore. The file may be larger than ${MAX_CHECKPOINT_CHARS} characters, unreadable, or in a private, locked or deleted chat.`);
    }
  }
  if (text === null) {
    if (currentExists) await RNFS.unlink(entry.path);
    return `Removed ${entry.path}: it did not exist when this checkpoint was saved. The state before this restore is kept as a new checkpoint.`;
  }
  const parent = entry.path.substring(0, entry.path.lastIndexOf('/'));
  if (parent) await RNFS.mkdir(parent);
  await RNFS.writeFile(entry.path, text, 'utf8');
  return `Restored ${entry.path} (${text.length} characters) to the copy from ${new Date(entry.at).toISOString()}. The state before this restore is kept as a new checkpoint.`;
}

/** What changed between a saved checkpoint and the file now, as "+" added and "-" removed lines. */
export async function diffFileCheckpoint(id: string): Promise<string> {
  const entry = findCheckpoint(id);
  const before = await checkpointText(id);
  const after = (await RNFS.exists(entry.path)) ? await RNFS.readFile(entry.path, 'utf8') : null;
  if (before === null && after === null) return 'The file is gone now and was not there when this checkpoint was saved.';
  if (after === null) return `The file is gone now. It had ${before?.length ?? 0} characters when this checkpoint was saved.`;
  const diff = changesText([{ path: entry.path, before, after }], 30);
  return diff || 'The file is the same as this checkpoint.';
}
