/**
 * Where the display folds, as the Android native module AtlasWindowInfo reports it (Jetpack WindowManager). Every other
 * platform, and an Android build without the module, reports no folds, so the shell falls back to width alone.
 * The store is a thin projection of the native reports; nothing here decides layout (that is planShell).
 */
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import type { FoldFeature } from './shell';

interface WindowInfoState { folds: FoldFeature[]; setFolds: (folds: FoldFeature[]) => void }

export const useWindowInfo = create<WindowInfoState>((set) => ({
  folds: [],
  setFolds: (folds) => set({ folds }),
}));

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Checks what the native side sent; anything malformed is dropped so a bad report can never break layout. */
export function parseFolds(payload: unknown): FoldFeature[] {
  const list = (payload as { folds?: unknown })?.folds;
  if (!Array.isArray(list)) return [];
  return list.flatMap((f: any): FoldFeature[] => {
    if (!f || typeof f !== 'object' || !f.bounds) return [];
    const state = f.state === 'halfOpened' ? 'halfOpened' : 'flat';
    const orientation = f.orientation === 'horizontal' ? 'horizontal' : 'vertical';
    return [{ state, orientation, isSeparating: !!f.isSeparating,
      bounds: { left: num(f.bounds.left), top: num(f.bounds.top), width: num(f.bounds.width), height: num(f.bounds.height) } }];
  });
}

let started = false;

/** Starts listening once per run. Safe to call from every mount. */
export function startWindowInfo(): void {
  if (started) return;
  started = true;
  const mod = (NativeModules as Record<string, any>).AtlasWindowInfo;
  if (Platform.OS !== 'android' || !mod) return;
  const emitter = new NativeEventEmitter(mod);
  emitter.addListener('atlasWindowLayout', (payload) => useWindowInfo.getState().setFolds(parseFolds(payload)));
  mod.getCurrent?.().then((payload: unknown) => useWindowInfo.getState().setFolds(parseFolds(payload))).catch(() => {});
}

/** For tests. */
export const resetWindowInfo = (): void => { started = false; useWindowInfo.setState({ folds: [] }); };
