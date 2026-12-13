/**
 * The folder the Windows coding agent works in. The person picks it once; shell commands from a coding chat run there unless the
 * call names another folder. Only the Windows app can pick a folder (the desktop shell shows the folder dialog), so on Android
 * and the web the setting is hidden and nothing here is used.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface WorkFolderState {
  folder: string;
  setFolder: (folder: string) => void;
  clear: () => void;
}

export const useWorkFolder = create<WorkFolderState>()(persist((set) => ({
  folder: '',
  setFolder: (folder) => set({ folder: folder.trim() }),
  clear: () => set({ folder: '' }),
}), { name: 'atlas-work-folder', storage: createJSONStorage(() => AsyncStorage) }));

interface FolderHost { pickFolder?: () => Promise<string | null> }
const host = (): FolderHost | undefined => (globalThis as { atlasHost?: FolderHost }).atlasHost;

/** True in the Windows app, where a folder can be picked. */
export const workFolderAvailable = (): boolean => typeof host()?.pickFolder === 'function';

/** Shows the folder dialog and saves the choice. Returns the folder, or null when the person cancelled. */
export async function chooseWorkFolder(): Promise<string | null> {
  const pick = host()?.pickFolder;
  if (!pick) throw new Error('Choosing a folder only works in the Windows app.');
  const picked = await pick();
  if (picked) useWorkFolder.getState().setFolder(picked);
  return picked;
}

/** The folder a shell command runs in: the one the call names, else the saved work folder, else nothing (the shell uses the home folder). */
export const folderForCommand = (named?: string): string | undefined => named?.trim() || useWorkFolder.getState().folder || undefined;
