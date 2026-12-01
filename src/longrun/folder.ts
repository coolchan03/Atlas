/**
 * Choosing the folder a run reads from. The person picks a folder (or types a path, or takes the Atlas folder); every file Atlas can read
 * in it, in folders inside it too, becomes one document of the run. Nothing is read here but the names and sizes: each file is opened when
 * its turn comes, so a folder of hundreds of files costs nothing to start. Reuses the Learning screen's folder listing.
 */
import RNFS from 'react-native-fs';
import { listReadableFiles, uriToPath } from '../learning/documents';

/** The most files one run takes from a folder; the rest are named in a note so nothing is dropped silently. */
export const MAX_FILES = 1000;

export interface FolderFile { path: string; name: string; size: number }
export interface FolderListing { dir: string; files: FolderFile[]; /** How many readable files were left out by the limit. */ leftOut: number }

/** The readable files under `dir`, named by their path inside it ("Cases/Smith.pdf") and in path order. Throws a plain sentence when the folder cannot be read. */
export async function listFolder(dir: string): Promise<FolderListing> {
  const root = dir.replace(/\/+$/, '');
  if (!(await RNFS.exists(root))) throw new Error('That folder was not found on this phone.');
  let found: FolderFile[];
  try { found = await listReadableFiles(root); } catch { throw new Error('That folder cannot be read. Pick it with Choose a folder, or move the files into the Atlas folder.'); }
  if (!found.length) throw new Error('There are no documents Atlas can read in that folder (PDF, Word, text and similar).');
  const named = found.map((f) => ({ ...f, name: f.path.startsWith(`${root}/`) ? f.path.slice(root.length + 1) : f.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { dir: root, files: named.slice(0, MAX_FILES), leftOut: Math.max(0, named.length - MAX_FILES) };
}

/** Opens the system folder picker. Null when it was closed. */
export async function pickFolder(): Promise<FolderListing | null> {
  const { pickDirectory, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
  let picked: { uri?: string };
  try { picked = await pickDirectory(); } catch (e: any) {
    if (isErrorWithCode?.(e) && e.code === errorCodes.OPERATION_CANCELED) return null;
    throw e;
  }
  if (!picked?.uri) return null;
  const dir = uriToPath(picked.uri);
  if (!dir) throw new Error('Cannot read this folder directly. Move the files into the Atlas folder instead, then use Atlas folder.');
  return listFolder(dir);
}

/** The Atlas folder on this phone (the one the app shows in Files). */
export async function atlasFolder(): Promise<FolderListing> {
  const { workspaceDir } = require('../atlasTools/deviceTools');
  return listFolder(await workspaceDir());
}
