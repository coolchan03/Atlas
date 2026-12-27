/**
 * Changes Atlas made to files, kept so the person can take them back. Before a file is changed, the text it had is saved in a
 * file of its own; undoing puts that text back, or removes the file when Atlas created it. Only the list is in app storage.
 */
import RNFS from 'react-native-fs';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../../utils/uniqueId';
import { isSessionOnlyChat } from '../tools/chatPrivacy';

export interface UndoEntry {
  id: string;
  at: number;
  /** The file that changed, as an absolute path. */
  path: string;
  /** What Atlas did, for the list: "Created", "Replaced", "Added to". */
  note: string;
  /** Whether the file existed before the change. False means undo removes it. */
  existed: boolean;
  /** The run that made the change (for example a coding run), so the whole run can be taken back at once. */
  run?: string;
}

/** Longest text kept for undo. A bigger change is saved without a way back, and the reply says so. */
export const MAX_UNDO_CHARS = 1_000_000;
const MAX_ENTRIES = 30;
const DIR = `${RNFS.DocumentDirectoryPath}/atlas-undo`;

interface UndoState {
  entries: UndoEntry[];
  add: (entry: UndoEntry) => UndoEntry[];
  remove: (id: string) => void;
}

export const useUndoLog = create<UndoState>()(persist((set, get) => ({
  entries: [],
  /** Adds a change to the top of the list, and returns the entries pushed out (their backups can go). */
  add: (entry) => {
    const all = [entry, ...get().entries];
    set({ entries: all.slice(0, MAX_ENTRIES) });
    return all.slice(MAX_ENTRIES);
  },
  remove: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
}), {
  name: 'atlas-undo',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ entries: s.entries }),
}));

const backupPath = (id: string) => `${DIR}/${id}.txt`;

async function dropBackup(id: string): Promise<void> {
  try { if (await RNFS.exists(backupPath(id))) await RNFS.unlink(backupPath(id)); } catch { /* a leftover file is harmless */ }
}

/**
 * Saves what the file says now, before the change. Returns the entry, or null when the change cannot be undone (the file is too big
 * to keep, or could not be read). The caller should then say the change cannot be taken back.
 */
/** The run that changes made right now belong to. Set only while that run's work is awaited (see inUndoRun). */
let activeRun: string | undefined;

/** The undo run that changes made right now belong to, for the reply's metadata (undefined outside a run). */
export const currentUndoRun = (): string | undefined => activeRun;

/** Tags every change made while `work` runs with `run`, so undoRun can take them back together. */
export async function inUndoRun<T>(run: string, work: () => Promise<T>): Promise<T> {
  const previous = activeRun;
  activeRun = run;
  try { return await work(); } finally { activeRun = previous; }
}

export async function rememberBeforeChange(path: string, note: string, conversationId?: string): Promise<UndoEntry | null> {
  // The chat itself is the session-only action record; never copy its prior file contents into durable undo storage.
  if (isSessionOnlyChat(conversationId)) return null;
  const id = localUniqueId('undo');
  const existed = await RNFS.exists(path);
  if (existed) {
    let text: string;
    try { text = await RNFS.readFile(path, 'utf8'); } catch { return null; }
    if (text.length > MAX_UNDO_CHARS) return null;
    await RNFS.mkdir(DIR);
    await RNFS.writeFile(backupPath(id), text, 'utf8');
  }
  const entry: UndoEntry = { id, at: Date.now(), path, note, existed, ...(activeRun ? { run: activeRun } : {}) };
  for (const old of useUndoLog.getState().add(entry)) await dropBackup(old.id);
  return entry;
}

/** The changes made at or after `since` (a time in ms), newest first. Used to rewind a chat to one of its messages. */
export function changesSince(since: number): UndoEntry[] {
  return useUndoLog.getState().entries.filter((e) => e.at >= since);
}

/** Takes back every change made at or after `since`, newest first. Returns one line per change for the reply. */
export async function undoSince(since: number): Promise<string[]> {
  const lines: string[] = [];
  for (const entry of changesSince(since)) lines.push(await undoChange(entry.id));
  return lines;
}

/**
 * The file's text before and after a change, to show what the change did: before is null when Atlas created the file, and
 * after is null when the file is gone now. Throws when the saved text for the change is gone.
 */
export async function changeTexts(id: string): Promise<{ path: string; before: string | null; after: string | null }> {
  const entry = useUndoLog.getState().entries.find((e) => e.id === id);
  if (!entry) throw new Error('That change is no longer in the list.');
  let before: string | null = null;
  if (entry.existed) {
    if (!(await RNFS.exists(backupPath(id)))) throw new Error('The saved text for that change is gone.');
    before = await RNFS.readFile(backupPath(id), 'utf8');
  }
  const after = (await RNFS.exists(entry.path)) ? await RNFS.readFile(entry.path, 'utf8') : null;
  return { path: entry.path, before, after };
}

/** Puts the file back the way it was before the change, and drops that change from the list. */
export async function undoChange(id: string): Promise<string> {
  const entry = useUndoLog.getState().entries.find((e) => e.id === id);
  if (!entry) return 'That change is no longer in the list.';
  if (entry.existed) {
    if (!(await RNFS.exists(backupPath(id)))) return 'The saved text for that change is gone, so it cannot be undone.';
    await RNFS.writeFile(entry.path, await RNFS.readFile(backupPath(id), 'utf8'), 'utf8');
  } else if (await RNFS.exists(entry.path)) {
    await RNFS.unlink(entry.path);
  }
  await dropBackup(id);
  useUndoLog.getState().remove(id);
  return `Undone: ${entry.path}`;
}

/** Takes back every change a run made, newest first. Returns one line per change. */
export async function undoRun(run: string): Promise<string[]> {
  const ids = useUndoLog.getState().entries.filter((e) => e.run === run).map((e) => e.id);
  const lines: string[] = [];
  for (const id of ids) lines.push(await undoChange(id));
  return lines;
}
