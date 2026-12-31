import { AppState, NativeModules, Platform } from 'react-native';
import logger from '../utils/logger';

/**
 * The ONE owner of "keep the screen on" and "keep working when the screen goes off". Two phone settings, held by reasons:
 * - the screen-on flag, held by `holdScreenAwake` (AI work: also starts the foreground notice) and `holdScreenOnly` (a screen that
 *   just needs the display awake: recording, a long export, a call);
 * - the foreground AI-work notice that lets Atlas keep running with the display off, held by `holdScreenAwake` and `holdBackgroundWork`.
 * A feature letting go of its reason never takes the other features' holds away, which is what used to turn the screen off in the
 * middle of the AI learning (two native modules were setting and clearing the same window flag).
 */
const screenReasons = new Set<string>();
const workReasons = new Set<string>();
let nativeWork = false;
let nativeScreen = false;
let nativeLabel: string | null = null;
let syncChain: Promise<void> = Promise.resolve();

/**
 * Long jobs are chains of short steps (a model turn, a search, the next turn). Clearing the screen flag between two of them
 * lets a phone whose timeout has passed go dark at once, so the flag stays for a short while after the last holder lets go.
 */
export const SCREEN_GRACE_MS = 20_000;
let graceMs = SCREEN_GRACE_MS;
let offTimer: ReturnType<typeof setTimeout> | null = null;
export function __setScreenGraceForTests(ms: number): void { graceMs = ms; }
const screenWanted = (): boolean => screenReasons.size > 0 || offTimer !== null;

function changeScreen(change: () => void): void {
  const held = screenReasons.size > 0;
  change();
  if (screenReasons.size) {
    if (offTimer) { clearTimeout(offTimer); offTimer = null; }
  } else if (held && graceMs > 0 && !offTimer) {
    offTimer = setTimeout(() => { offTimer = null; scheduleNativeSync(); }, graceMs);
    (offTimer as { unref?: () => void }).unref?.();
  }
}

const labelFor = (): string => {
  const has = (r: string) => workReasons.has(r);
  if (has('image-generation')) return 'Generating an image locally';
  if (has('text-model-load')) return 'Loading a local AI model';
  if (has('learning')) return 'Learning in the background';
  if (has('feature-review')) return 'Running the overnight review';
  return 'Generating a local AI response';
};

async function syncNativeState(): Promise<void> {
  if (!Platform || Platform.OS !== 'android') return;
  const work = workReasons.size > 0;
  const screen = screenWanted();
  const label = labelFor();
  const device = NativeModules?.AtlasDevice;
  // The screen flag and the notice are separate: a phone that refuses the notice (no notification permission, a background
  // start) must still keep its screen on.
  if (screen !== nativeScreen) {
    try { await device?.setKeepScreenOn?.(screen); nativeScreen = screen; } catch (error) {
      logger.warn('[RuntimePower] Keeping the screen on failed:', error);
    }
  }
  try {
    if (work && (!nativeWork || label !== nativeLabel)) await device?.setAiWorkActive?.(true, label);
    if (!work && nativeWork) await device?.setAiWorkActive?.(false, null);
    nativeWork = work; nativeLabel = work ? label : null;
  } catch (error) {
    logger.warn('[RuntimePower] Native AI work state update failed:', error);
  }
}

function scheduleNativeSync(): void {
  watchForReturn();
  syncChain = syncChain.then(syncNativeState, syncNativeState);
}

// Coming back to the app: the phone or browser may have dropped the screen hold while it was away.
let watching = false;
function watchForReturn(): void {
  if (watching) return;
  watching = true;
  AppState?.addEventListener?.('change', (next) => { if (next === 'active' && screenWanted()) refreshPower(); });
}

/** Puts the phone's state back now, even if nothing changed (Android can drop the flag when the screen is recreated). */
export function refreshPower(): void {
  nativeScreen = !screenWanted(); // force the next sync to send the screen state again
  scheduleNativeSync();
}

/** AI work that needs the display on and the foreground notice (generation, loading a model). */
export function holdScreenAwake(reason: string): void {
  changeScreen(() => screenReasons.add(reason)); workReasons.add(reason);
  scheduleNativeSync();
}
export function releaseScreenAwake(reason: string): void {
  changeScreen(() => screenReasons.delete(reason)); workReasons.delete(reason);
  scheduleNativeSync();
}

/** Only the display kept on (no notice): for a screen that is being watched or recorded. */
export function holdScreenOnly(reason: string, on: boolean): void {
  changeScreen(() => { if (on) screenReasons.add(reason); else screenReasons.delete(reason); });
  scheduleNativeSync();
}

/** Only the foreground notice, so Atlas keeps working when the display goes off (the display itself is left to the person's setting). */
export function holdBackgroundWork(reason: string, on: boolean): void {
  if (on) workReasons.add(reason); else workReasons.delete(reason);
  scheduleNativeSync();
}

export function screenAwakeReasons(): string[] {
  return [...new Set([...screenReasons, ...workReasons])];
}

let awakeRuns = 0;
/** Holds the screen for as long as a multi-step job runs: several model turns, searches and saves in a row. */
export async function withScreenAwake<T>(name: string, work: () => Promise<T>): Promise<T> {
  const reason = `run:${name}:${(awakeRuns += 1)}`;
  holdScreenAwake(reason);
  try { return await work(); } finally { releaseScreenAwake(reason); }
}
