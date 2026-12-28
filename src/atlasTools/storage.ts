import { logIgnored } from '../utils/logIgnored';
import RNFS from 'react-native-fs';
import { NativeModules } from 'react-native';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { selectRemovable, type RemovableSelection, type StorageAdapter } from '../services/storage/removableTarget';

/**
 * Where big downloads go: the phone, or an SD card. Android gives every app its own folder on
 * the SD card that needs no permission (it is removed if the app is uninstalled).
 */
export interface Volume { path: string; removable: boolean; state: string; free: number; total: number }

interface StoragePrefs { useSd: boolean; sdPath: string; set: (p: Partial<Omit<StoragePrefs, 'set'>>) => void }
export const useStoragePrefs = create<StoragePrefs>()(
  persist((set) => ({ useSd: false, sdPath: '', set: (p) => set(p) }), {
    name: 'atlas-storage-prefs',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ useSd: s.useSd, sdPath: s.sdPath }),
  }),
);

const Device: any = NativeModules.AtlasDevice;
const Tts: any = NativeModules.AtlasTts;

let cachedVolumes: Volume[] = [];
export async function listVolumes(): Promise<Volume[]> {
  try { cachedVolumes = (await Device?.storageVolumes?.()) || []; return cachedVolumes; } catch { return []; }
}

/** Current removable-card identity from the last volume scan, used to stop writes after a card swap. */
export function removableSdSelection(): RemovableSelection {
  const adapter: StorageAdapter = {
    current: () => {
      const v = cachedVolumes.find((x) => x.removable && x.state === 'mounted');
      return v ? { volumeId: v.path, mountPath: v.path } : null;
    },
    write: async (id, path, data) => { await RNFS.writeFile(`${id.mountPath}/${path}`, data, 'utf8'); },
    read: async (id, path) => {
      const full = `${id.mountPath}/${path}`;
      return (await RNFS.exists(full)) ? RNFS.readFile(full, 'utf8') : null;
    },
  };
  return selectRemovable(adapter);
}

/** The SD card (if one is inserted and readable). */
export async function sdCard(): Promise<Volume | undefined> {
  const v = await listVolumes();
  return v.find((x) => x.removable && x.state === 'mounted');
}

/** Folder for big files (library, maps, voices): the SD card when chosen and present, else the phone. */
let sdOk: { path: string; ok: boolean; at: number } | null = null;
/** Re-checked in the background: is the chosen SD folder there right now? */
function sdPresent(path: string): boolean {
  if (!sdOk || sdOk.path !== path || Date.now() - sdOk.at > 15000) {
    RNFS.exists(path).then((ok) => { sdOk = { path, ok, at: Date.now() }; }).catch(() => undefined);
    if (!sdOk || sdOk.path !== path) return true; // first call: assume yes, corrected moments later
  }
  return sdOk.ok;
}
/** @public Reached by name through require() (tests, other modules): the export is used. */
export function bigFilesBase(): string {
  const p = useStoragePrefs.getState();
  return p.useSd && p.sdPath && sdPresent(p.sdPath) ? p.sdPath : RNFS.ExternalDirectoryPath;
}

/** Both places, so files saved earlier on the other one are still found. @public */
export function allBases(): string[] {
  const p = useStoragePrefs.getState();
  return [...new Set([RNFS.ExternalDirectoryPath, ...(p.sdPath ? [p.sdPath] : [])])];
}

/** Tell the native side (voices) where to save. Called at start-up and when the setting changes. */
export function applyStoragePrefs(): void {
  const p = useStoragePrefs.getState();
  const set = (base: string) => { try { Tts?.setVoicesBase?.(base).catch(() => undefined); } catch (skippedError) { /* old build */ logIgnored('storage.ts line 60')(skippedError); } };
  if (!(p.useSd && p.sdPath)) { set(''); return; }
  RNFS.exists(p.sdPath).then((ok) => { sdOk = { path: p.sdPath, ok, at: Date.now() }; set(ok ? p.sdPath : ''); }).catch(() => set(''));
}

export async function chooseSd(on: boolean): Promise<{ ok: boolean; message?: string }> {
  if (!on) { useStoragePrefs.getState().set({ useSd: false }); applyStoragePrefs(); return { ok: true }; }
  const sd = await sdCard();
  if (!sd) return { ok: false, message: 'No SD card found. Insert one (formatted as portable storage) and try again.' };
  useStoragePrefs.getState().set({ useSd: true, sdPath: sd.path });
  applyStoragePrefs();
  return { ok: true };
}

export const fmtBytes = (n: number) => (!Number.isFinite(n) || n < 0 ? 'unknown' : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
