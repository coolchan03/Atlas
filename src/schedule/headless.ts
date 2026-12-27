import { AppState, NativeModules, Platform } from 'react-native';
import { useAppStore, useAuthStore, useChatStore, useRemoteServerStore } from '../stores';
import { useSchedule } from './store';
import { runDueTasks } from './runner';
import { useLowPower } from '../atlasTools/lowPowerState';
import { runAutomaticBackup, useAutomaticBackup } from '../atlasTools/automaticBackup';
import type { ConditionState } from './conditions';
import { withLocalBackground } from '../services/backgroundWork';
import { backgroundSupport, type BackgroundSupport, type ExecutionPlatform } from '../execution/background';
import { createDurableJob, runJobStepOnce, updateDurableJob } from '../execution';
import { localUniqueId } from '../utils/uniqueId';

type Kind = 'tasks' | 'backup';
type Bridge = { configure(kind: Kind, on: boolean): Promise<boolean>; enabled(kind: Kind): Promise<boolean>; valid(token: string, kind: Kind): Promise<boolean>; complete(token: string): Promise<boolean> };
const bridge = (): Bridge | undefined => Platform.OS === 'android' ? NativeModules.AtlasBackgroundScheduler : undefined;
export const backgroundSchedulerAvailable = () => !!bridge()?.configure;

export async function configureBackgroundWork(kind: Kind, on: boolean): Promise<void> {
  const native = bridge();
  if (!native) throw new Error('Background scheduling is unavailable on this device.');
  await native.configure(kind, on);
}

export const backgroundWorkEnabled = async (kind: Kind): Promise<boolean> => !!(await bridge()?.enabled(kind));

/** What this device can do with the app closed (audit A04): Android work scheduling where allowed, Windows host only while running, none on web. */
export function headlessBackgroundSupport(schedulerEnabled = false): BackgroundSupport {
  const platform: ExecutionPlatform = Platform.OS === 'android' ? 'android' : Platform.OS === 'windows' ? 'windows' : Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'other';
  if (platform === 'android') {
    return backgroundSupport({ platform, androidScheduler: backgroundSchedulerAvailable(), androidSchedulerEnabled: schedulerEnabled });
  }
  return backgroundSupport({ platform, windowsHostWorker: platform === 'windows', webTabOpen: platform === 'web' });
}

/** One plain sentence about closed-app scheduled work on this device, for the Schedule screen. */
export function headlessBackgroundNote(schedulerEnabled = false): string {
  const support = headlessBackgroundSupport(schedulerEnabled);
  const limits = support.limits.length ? ` ${support.limits.join(' ')}` : '';
  return `${support.reason}${limits}`;
}

type Input = { token: string; tasks: boolean; backup: boolean; battery: number; charging: boolean; hot: boolean };

async function hydrate(store: { hasHydrated: () => boolean; rehydrate: () => Promise<void> | void }) {
  if (!store.hasHydrated()) await store.rehydrate();
  if (!store.hasHydrated()) throw new Error('Storage unavailable.');
}

async function trackStep(input: { jobId: string; id: string; title: string; run: () => Promise<void> }): Promise<void> {
  const { jobId, id, title, run } = input;
  try {
    await runJobStepOnce(jobId, { id, title, tool: 'schedule' }, async () => { await run(); return { value: undefined, summary: title }; });
  } catch {
    await updateDurableJob(jobId, { error: `${title} did not finish.` }).catch(() => undefined);
  }
}

/** Runs the due scheduled tasks once with the local model only, recording the ledger step and plain skip notes. */
async function runScheduledTasks(input: Input, jobId: string, allowed: (kind: Kind) => Promise<boolean>): Promise<void> {
  await Promise.all([hydrate(useSchedule.persist), hydrate(useAppStore.persist), hydrate(useChatStore.persist), hydrate(useRemoteServerStore.persist), hydrate(useLowPower.persist)]);
  // Closed-app jobs are local-only, and never use a remote provider or an unhydrated preference.
  const guard = async () => !(useRemoteServerStore.getState().activeRemoteTextModelId) && await allowed('tasks');
  if (!await guard()) {
    await updateDurableJob(jobId, { note: 'Skipped: another app window is open, the app is locked, or a remote model is selected.' }).catch(() => undefined);
    return;
  }
  const state: ConditionState = { battery: Number.isFinite(input.battery) && input.battery >= 0 && input.battery <= 100 ? input.battery : null, charging: input.charging === true, threshold: useLowPower.getState().threshold, hot: input.hot === true };
  if (state.hot) {
    await updateDurableJob(jobId, { note: 'Skipped: the device is too hot.' }).catch(() => undefined);
    return;
  }
  await trackStep({ jobId, id: 'tasks', title: 'Scheduled tasks (local model only)', run: async () => {
    await withLocalBackground(() => runDueTasks(Date.now(), { guard, conditionState: state, headless: true, maxRuns: 1 }));
  } });
}

/** Invoked by WorkManager with no mounted React screen. No model or backup work before hydration and opt-in checks. */
export async function runHeadlessSchedule(input: Input): Promise<void> {
  const native = bridge();
  if (!native || !input || typeof input.token !== 'string') return;
  const allowed = async (kind: Kind) => {
    if (AppState.currentState === 'active' || useAuthStore.getState().isEnabled) return false;
    return native.valid(input.token, kind);
  };
  let jobId: string | undefined;
  let failed = false;
  try {
    await hydrate(useAuthStore.persist);
    // PIN-protected apps deliberately remain closed until the user unlocks them.
    if (useAuthStore.getState().isEnabled || AppState.currentState === 'active') return;
    jobId = localUniqueId('schedule-headless');
    const support = headlessBackgroundSupport(await backgroundWorkEnabled('tasks').catch(() => false));
    await createDurableJob({ id: jobId, kind: 'schedule', title: 'Scheduled work with the app closed', background: support.reason, meta: { tasks: input.tasks, backup: input.backup } }).catch(() => undefined);
    await updateDurableJob(jobId, { status: 'running', activity: 'Checking scheduled work' }).catch(() => undefined);
    if (input.backup && await allowed('backup')) {
      await trackStep({ jobId, id: 'backup', title: 'Automatic backup', run: async () => {
        await hydrate(useAutomaticBackup.persist);
        await runAutomaticBackup(false, () => allowed('backup'));
      } });
    }
    if (input.tasks && await allowed('tasks')) await runScheduledTasks(input, jobId, allowed);
    if (!input.backup && !input.tasks) await updateDurableJob(jobId, { note: 'No scheduled work was requested.' }).catch(() => undefined);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (jobId) {
      await updateDurableJob(jobId, { status: failed ? 'failed' : 'done', activity: undefined, ...(failed ? { error: 'Scheduled work stopped with an error.' } : {}) }).catch(() => undefined);
    }
    await native.complete(input.token).catch(() => undefined);
  }
}
