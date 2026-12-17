/**
 * Picking a folder and acting on it, on the phone and on Windows. Windows shows its own folder dialog (the desktop
 * shell) and opens the folder to the file layer; the phone uses the system folder picker. Moves never overwrite a
 * file: a name that is taken gets " (2)" and so on. The last tidy-up can be undone while the app stays open.
 */
import RNFS from 'react-native-fs';
import type { FolderEntry, Move } from './folderPlan';

interface Host { pickFolder?: () => Promise<string | null>; grantFolder?: (d: string) => Promise<{ ok: boolean }> }
const host = (): Host | undefined => (globalThis as { atlasHost?: Host }).atlasHost;

export interface PickedFolder { dir: string; label: string }

export async function pickAnyFolder(): Promise<PickedFolder | null> {
  const h = host();
  if (h?.pickFolder) {
    const picked = await h.pickFolder();
    if (!picked) return null;
    const reply = await h.grantFolder?.(picked);
    if (h.grantFolder && !reply?.ok) throw new Error('Windows did not let Atlantis open that folder. Pick another one.');
    const { virtualFolder } = require('../coding/workFolder') as typeof import('../coding/workFolder');
    return { dir: virtualFolder(picked), label: picked };
  }
  const { pickDirectory, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
  let picked: { uri?: string };
  try { picked = await pickDirectory(); } catch (e: any) {
    if (isErrorWithCode?.(e) && e.code === errorCodes.OPERATION_CANCELED) return null;
    throw e;
  }
  if (!picked?.uri) return null;
  const { uriToPath } = require('../learning/documents') as typeof import('../learning/documents');
  const dir = uriToPath(picked.uri);
  if (!dir) throw new Error('Atlantis cannot open this folder directly. Pick a folder in the phone\'s main storage.');
  return { dir, label: dir.replace(/^\/storage\/emulated\/0\//, '') };
}

export async function listEntries(dir: string): Promise<FolderEntry[]> {
  const items = await RNFS.readDir(dir);
  return items.filter((e) => !e.name.startsWith('.')).map((e) => ({ name: e.name, size: Number(e.size) || 0, isDir: e.isDirectory() }));
}

async function freeName(path: string): Promise<string> {
  if (!(await RNFS.exists(path))) return path;
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 2; i < 1000; i++) {
    const next = `${path.slice(0, slash + 1)}${base} (${i})${ext}`;
    if (!(await RNFS.exists(next))) return next;
  }
  throw new Error(`Too many files named ${name}.`);
}

let lastRun: { dir: string; done: Array<{ from: string; to: string }> } | null = null;
export const canUndo = (): boolean => !!lastRun?.done.length;

/** Moves the files. Returns how many moved and the names that could not be moved. */
export async function applyMoves(dir: string, moves: Move[]): Promise<{ moved: number; failed: string[] }> {
  const root = dir.replace(/\/+$/, '');
  const done: Array<{ from: string; to: string }> = [];
  const failed: string[] = [];
  for (const m of moves) {
    try {
      const from = `${root}/${m.from}`;
      const target = `${root}/${m.to}`;
      await RNFS.mkdir(target.slice(0, target.lastIndexOf('/')));
      const to = await freeName(target);
      await RNFS.moveFile(from, to);
      done.push({ from, to });
    } catch { failed.push(m.from); }
  }
  lastRun = { dir: root, done };
  return { moved: done.length, failed };
}

/** Puts every file from the last tidy-up back where it was. */
export async function undoLastMoves(): Promise<number> {
  if (!lastRun) return 0;
  let n = 0;
  for (const m of [...lastRun.done].reverse()) {
    try { await RNFS.moveFile(m.to, await freeName(m.from)); n += 1; } catch { /* a file moved or removed since stays where it is */ }
  }
  lastRun = null;
  return n;
}

/** Makes a project from the folder's readable documents, so any model can answer questions about them. Returns the project id. */
export async function folderToProject(dir: string, label: string, onProgress?: (m: string) => void): Promise<{ projectId: string; summary: string }> {
  const docs = require('../learning/documents') as typeof import('../learning/documents');
  const files = await docs.listReadableFiles(dir);
  if (!files.length) throw new Error('There are no documents Atlantis can read in that folder (PDF, Word, text and similar).');
  const { useProjectStore } = require('../stores/projectStore') as typeof import('../stores/projectStore');
  const name = label.split(/[\\/]/).filter(Boolean).pop() || 'Folder';
  const project = useProjectStore.getState().createProject({ name: `Folder: ${name}`.slice(0, 60), description: `Documents from ${label}.`, systemPrompt: 'Answer from the documents in this project, and name the file each fact comes from. Say when the documents do not answer the question.' } as never);
  const result = await docs.addFilesToProject({ projectId: project.id, files: files.slice(0, 300), onProgress });
  return { projectId: project.id, summary: docs.summarize(result) + (files.length > 300 ? ` ${files.length - 300} more were left out.` : '') };
}
