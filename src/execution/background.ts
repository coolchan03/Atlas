/**
 * What each platform can do for a task when the app is in the background or closed (audit A04).
 * This module is pure so the rules are tested without a device; `currentBackgroundSupport` reads the device.
 */
import { NativeModules, Platform } from 'react-native';
import type { JobKind } from './types';

export type ExecutionPlatform = 'android' | 'windows' | 'web' | 'ios' | 'other';

export interface BackgroundEnv {
  platform: ExecutionPlatform;
  /** Android: the native WorkManager bridge (AtlasBackgroundScheduler) exists. */
  androidScheduler?: boolean;
  /** Android: the person turned on background tasks for this app. */
  androidSchedulerEnabled?: boolean;
  /** Windows: the desktop host process is running (the window may be hidden to the tray). */
  windowsHostWorker?: boolean;
  /** Web/PWA: the browser tab stays open. */
  webTabOpen?: boolean;
}

export interface BackgroundSupport {
  platform: ExecutionPlatform;
  /** True when work can go on after the app window is fully closed. */
  canContinueClosed: boolean;
  /** True when work can go on while the app is open but not in front. */
  canContinueUnfocused: boolean;
  /** Job kinds that may run with no screen open. */
  closedKinds: JobKind[];
  reason: string;
  limits: string[];
}

/** Plain description of what can run in the background on a platform. Pure. */
export function backgroundSupport(env: BackgroundEnv): BackgroundSupport {
  if (env.platform === 'android') return androidSupport(env);
  if (env.platform === 'windows') return windowsSupport(env);
  if (env.platform === 'web') return webSupport(env);
  return { platform: env.platform, canContinueClosed: false, canContinueUnfocused: false, closedKinds: [], reason: 'No background worker exists on this platform. Tasks run only while the app is open.', limits: ['No work runs after the app closes.'] };
}

function androidSupport(env: BackgroundEnv): BackgroundSupport {
  const scheduled = !!env.androidScheduler && !!env.androidSchedulerEnabled;
  if (!scheduled) {
    return {
      platform: 'android', canContinueClosed: false, canContinueUnfocused: true, closedKinds: [],
      reason: 'Long work (chat goals, long runs, teams, coding) runs only while Atlantis is open. Scheduled tasks can run with the app closed after you turn on background scheduling for this app and permission allows it.',
      limits: ['Closed-app scheduled work uses the local model only.', 'Private or PIN-locked app data stays closed until you unlock the app.'],
    };
  }
  return {
    platform: 'android', canContinueClosed: true, canContinueUnfocused: true, closedKinds: ['schedule'],
    reason: 'Scheduled tasks can continue when the app is closed through Android work scheduling, when battery and heat conditions allow. Chat goals, long runs, teams and coding jobs continue only while the app is open.',
    limits: ['Only short scheduled tasks run without the app open, one at a time, using the local model.', 'Android may delay or skip a task when the device is hot, low on battery, or in restricted battery mode.'],
  };
}

function windowsSupport(env: BackgroundEnv): BackgroundSupport {
  if (env.windowsHostWorker) {
    return {
      platform: 'windows', canContinueClosed: false, canContinueUnfocused: true, closedKinds: [],
      reason: 'The Windows host runs tasks in the background while the Atlantis process is running, including when the window is hidden. When the app exits, running jobs pause and continue after you reopen the app.',
      limits: ['No work runs after the desktop app exits.', 'Remote models need network access; closed-app scheduled work is not available.'],
    };
  }
  return {
    platform: 'windows', canContinueClosed: false, canContinueUnfocused: false, closedKinds: [],
    reason: 'Work runs only while the Atlantis desktop app is open.',
    limits: ['No work runs after the app exits.'],
  };
}

function webSupport(env: BackgroundEnv): BackgroundSupport {
  return {
    platform: 'web', canContinueClosed: false, canContinueUnfocused: !!env.webTabOpen, closedKinds: [],
    reason: 'The web app runs tasks only while its browser tab stays open. Nothing runs after the tab closes.',
    limits: ['Closing or suspending the tab stops the task; reopen the app to resume saved jobs.', 'No shell, screen control or local model is available on the web.'],
  };
}

/** Reads the running device and returns its background rules. */
export function currentBackgroundSupport(): BackgroundSupport {
  const platform: ExecutionPlatform = Platform.OS === 'android' ? 'android' : Platform.OS === 'windows' ? 'windows' : Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'other';
  const scheduler = NativeModules.AtlasBackgroundScheduler as { enabled?: (kind: string) => Promise<boolean> } | undefined;
  const env: BackgroundEnv = { platform, androidScheduler: typeof scheduler?.enabled === 'function', windowsHostWorker: platform === 'windows' };
  if (platform === 'android') {
    // Native enabled() is async; callers that need the exact opt-in state ask the scheduler directly.
    env.androidSchedulerEnabled = false;
  }
  return backgroundSupport(env);
}

/** One line a job can show about whether it can continue in the background. */
export function backgroundNote(env: BackgroundEnv): string {
  const support = backgroundSupport(env);
  return support.canContinueClosed ? `Can continue in background: ${support.reason}` : `Cannot continue after the app closes: ${support.reason}`;
}

/** Background note for the device the app is running on now. */
export function currentBackgroundNote(): string {
  const platform: ExecutionPlatform = Platform.OS === 'android' ? 'android' : Platform.OS === 'windows' ? 'windows' : Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'other';
  return backgroundNote({ platform, androidScheduler: typeof NativeModules.AtlasBackgroundScheduler?.enabled === 'function', windowsHostWorker: platform === 'windows' });
}
