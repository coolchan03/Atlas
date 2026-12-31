/**
 * Where the files Atlantis makes are kept: inside the app, or in the phone's Documents/Atlas folder. One or the other.
 * The choice is made once and then stays, so turning a permission on or off never splits the files between two places.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNFS from 'react-native-fs';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { logIgnored } from '../utils/logIgnored';

export type FileHome = 'app' | 'folder';
/** What the phone allows right now, and where its shared storage starts. */
export interface FolderAccess { granted: boolean; root: () => Promise<string> }

export const useFileHome = create<{ place: FileHome | null }>()(
  persist((): { place: FileHome | null } => ({ place: null }), { name: 'atlas-file-home', storage: createJSONStorage(() => AsyncStorage) }),
);

export const appFilesDir = (): string => `${RNFS.ExternalDirectoryPath}/Workspace`;
export const sharedFilesDir = (root: string): string => `${root}/Documents/Atlas`;

async function freeName(path: string): Promise<string> {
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

async function moveFileSafely(from: string, to: string): Promise<void> {
  let target = to;
  if (await RNFS.exists(to)) {
    // The same file already there needs no second copy. A different one keeps both.
    if ((await RNFS.hash(from, 'sha1')) === (await RNFS.hash(to, 'sha1'))) { await RNFS.unlink(from); return; }
    target = await freeName(to);
  }
  await RNFS.copyFile(from, target);
  if (Number((await RNFS.stat(target)).size) !== Number((await RNFS.stat(from)).size)) throw new Error('The copy is not complete.');
  await RNFS.unlink(from);
}

export interface MoveCount { moved: number; failed: number }

/** Moves everything under `from` into `to`. A file is only removed from the old place once its copy is complete. */
export async function moveTree(from: string, to: string, count: MoveCount = { moved: 0, failed: 0 }): Promise<MoveCount> {
  if (!(await RNFS.exists(from))) return count;
  await RNFS.mkdir(to);
  for (const item of await RNFS.readDir(from)) {
    if (item.isDirectory()) {
      await moveTree(item.path, `${to}/${item.name}`, count);
      continue;
    }
    try {
      await moveFileSafely(item.path, `${to}/${item.name}`);
      count.moved += 1;
    } catch (error) {
      count.failed += 1;
      logIgnored('fileHome move')(error);
    }
  }
  if (!(await RNFS.readDir(from)).length) await RNFS.unlink(from);
  return count;
}

async function savedPlace(granted: boolean): Promise<FileHome> {
  if (!useFileHome.persist.hasHydrated()) await useFileHome.persist.rehydrate();
  const { place } = useFileHome.getState();
  if (place) return place;
  // First run with this rule: keep doing what this phone already did.
  const first: FileHome = granted ? 'folder' : 'app';
  useFileHome.setState({ place: first });
  return first;
}

let gathered = false;

/** The folder files go to now. */
export async function filesDir(access: FolderAccess): Promise<string> {
  const place = await savedPlace(access.granted);
  if (place === 'folder' && access.granted) {
    const dir = sharedFilesDir(await access.root());
    await RNFS.mkdir(dir);
    // Anything saved in the app while access was off comes back to the one folder.
    if (!gathered) { gathered = true; await moveTree(appFilesDir(), dir).catch(logIgnored('fileHome gather')); }
    return dir;
  }
  await RNFS.mkdir(appFilesDir());
  return appFilesDir();
}

/** Keeps the files somewhere else from now on, and takes the ones already made along. Says what happened. */
export async function changeFileHome(place: FileHome, access: FolderAccess): Promise<string> {
  if (!access.granted) return 'Turn on All files access first. Atlantis needs it to use Documents/Atlas.';
  const shared = sharedFilesDir(await access.root());
  const [from, to] = place === 'folder' ? [appFilesDir(), shared] : [shared, appFilesDir()];
  useFileHome.setState({ place });
  gathered = true;
  const { moved, failed } = await moveTree(from, to);
  const where = place === 'folder' ? 'Documents/Atlas' : 'inside Atlantis';
  const files = moved === 1 ? '1 file' : `${moved} files`;
  return `Files are now kept ${place === 'folder' ? `in ${where}` : where}. Moved ${files}.${failed ? ` ${failed} could not be moved and stayed where they were.` : ''}`;
}

/** A path saved before the files moved, pointed at where the file is now. */
export async function currentPath(path: string, access: FolderAccess): Promise<string> {
  const app = appFilesDir();
  const shared = sharedFilesDir(await access.root());
  const [old, now] = useFileHome.getState().place === 'folder' ? [app, shared] : [shared, app];
  if (!path.startsWith(`${old}/`) || (await RNFS.exists(path))) return path;
  const moved = `${now}${path.slice(old.length)}`;
  return (await RNFS.exists(moved)) ? moved : path;
}
