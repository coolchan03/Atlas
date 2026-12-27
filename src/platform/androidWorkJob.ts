/**
 * Android durable work-job bridge (audit AG-010). Inference lifetime and durable job state are separate:
 * the long-run store owns checkpoints, while Android stores job identity, status and progress in
 * SharedPreferences (AtlasWorkJobs) outside the foreground service. The notification shows task name, progress
 * and Stop. The service never restarts inference or resumes uncertain steps after process death, reboot, swiping
 * Atlas away, Doze, battery restrictions or force stop. This module never claims those device tests passed.
 */
import { NativeModules, Platform } from 'react-native';

export type AndroidWorkStatus = 'running' | 'paused' | 'interrupted' | 'completed' | 'stopped' | 'failed';

export interface AndroidWorkJobRecord {
  jobId: string;
  title: string;
  status: AndroidWorkStatus;
  progress: string;
  step: number;
  totalSteps: number;
  updatedAt: number;
  note: string;
}

/** A long-run job, read structurally so this module does not depend on the long-run engine. */
export interface AndroidWorkJobInput {
  id: string;
  instruction?: string;
  status?: string;
  activity?: string;
  privateRun?: boolean;
  updatedAt?: number;
  units?: Array<{ id: string }>;
  results?: Record<string, { error?: unknown; summary?: unknown }>;
}

export const ANDROID_WORK_LIMITS = Object.freeze({
  foregroundInference: 'The foreground notice keeps active on-device inference running while the screen is off or Atlas is in the background.',
  processDeath: 'Android can stop the app process. Active inference ends; the saved job is marked interrupted and resumes only from durable checkpoints.',
  swipeAway: 'Swiping Atlas away from recent apps stops the inference notice and marks the job interrupted.',
  reboot: 'A reboot stops inference and clears the notice. Saved long-run jobs stay in storage until Atlas opens again.',
  doze: 'Doze and battery saver can delay or pause background work. Work resumes only when Android allows it and the saved state is intact.',
  forceStop: 'Force stop ends all work and prevents automatic restart. Atlas does not restart it for you.',
  notification: 'Turning notifications off hides the Stop button and progress notice. The system can still show Atlas in its foreground-service task manager.',
  resume: 'Resuming uses the saved job checkpoints. Steps with unknown external results need review before they run again.',
  noAutoResume: 'The Android service never schedules, retries or resumes an external action by itself.',
});

const LIMIT_VALUES: readonly string[] = Object.values(ANDROID_WORK_LIMITS);

export function androidWorkLimits(): readonly string[] {
  return LIMIT_VALUES;
}

function clip(text: string | undefined, limit: number): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

function workStatus(status: string | undefined): AndroidWorkStatus {
  if (status === 'interrupted') return 'interrupted';
  if (status === 'running' || status === 'paused' || status === 'done' || status === 'cancelled' || status === 'failed') {
    if (status === 'done') return 'completed';
    if (status === 'cancelled') return 'stopped';
    return status;
  }
  return 'paused';
}

/** Build the durable Android job snapshot from a long-run job. Pure. */
export function workJobRecordFrom(job: AndroidWorkJobInput, now: number = Date.now()): AndroidWorkJobRecord {
  const units = job.units ?? [];
  const totalSteps = units.length;
  const done = units.filter((unit) => !!job.results?.[unit.id]).length;
  const errors = units.filter((unit) => !!job.results?.[unit.id]?.error).length;
  const status = workStatus(job.status);
  const progress = clip(job.activity, 160) || (totalSteps > 0 ? `${done} of ${totalSteps} documents done` : '');
  let note = '';
  if (status === 'running') note = 'Active inference. If Android stops the service, the job is marked interrupted and needs review before resuming.';
  else if (status === 'paused') note = 'Paused. Resume from the saved long-run checkpoints.';
  else if (status === 'interrupted') note = 'Inference stopped. Check the saved job before resuming.';
  else if (status === 'completed') note = errors > 0 ? `Finished with ${errors} failed document${errors === 1 ? '' : 's'}.` : 'Finished. Results are in the saved long-run report.';
  else if (status === 'stopped') note = 'Stopped. Saved results stay until you remove the run.';
  else note = 'Failed. Open the saved run to check the error and retry.';
  const updatedAt = typeof job.updatedAt === 'number' && Number.isFinite(job.updatedAt) && job.updatedAt > 0 ? job.updatedAt : now;
  return {
    jobId: String(job.id ?? '').trim(),
    title: job.privateRun ? 'Private long run' : (clip(job.instruction, 80) || 'Long run'),
    status,
    progress,
    step: done,
    totalSteps,
    updatedAt,
    note,
  };
}

interface DeviceWorkBridge {
  saveWorkJob?: (json: string) => Promise<boolean>;
  readWorkJob?: (jobId?: string | null) => Promise<string | null>;
  updateAiWorkProgress?: (jobId: string | null, progress: string, step: number, totalSteps: number) => Promise<boolean>;
  setAiWorkActive?: (enabled: boolean, label: string | null) => Promise<boolean>;
}

function bridge(): DeviceWorkBridge | undefined {
  if (Platform.OS !== 'android') return undefined;
  return (NativeModules as { AtlasDevice?: DeviceWorkBridge }).AtlasDevice;
}

export interface WorkJobPersistResult {
  saved: boolean;
  reason?: string;
}

/** Mirror a long-run snapshot to Android storage when running on Android; a no-op elsewhere. Never throws. */
export function mirrorLongRunToAndroid(job: AndroidWorkJobInput): void {
  if (Platform.OS === 'android') void saveAndroidWorkJob(job);
}

/** Update the active foreground notice for a running job; progress-only and inactive jobs are ignored. Never throws. */
export function notifyLongRunProgress(job: AndroidWorkJobInput): void {
  if (Platform.OS !== 'android') return;
  const record = workJobRecordFrom(job);
  if (record.status !== 'running') return;
  void updateAndroidWorkNotification({ jobId: record.jobId, progress: record.progress, step: record.step, totalSteps: record.totalSteps });
}

/** Persist a job snapshot to Android storage outside the inference service. Never throws. */
export async function saveAndroidWorkJob(job: AndroidWorkJobInput, now?: number): Promise<WorkJobPersistResult> {
  const record = workJobRecordFrom(job, now);
  if (!record.jobId) return { saved: false, reason: 'The job has no id.' };
  const device = bridge();
  if (!device || typeof device.saveWorkJob !== 'function') {
    return { saved: false, reason: 'Android work-job storage is not available on this build.' };
  }
  try {
    const saved = await device.saveWorkJob(JSON.stringify(record));
    return saved ? { saved: true } : { saved: false, reason: 'Android could not save the job state.' };
  } catch {
    return { saved: false, reason: 'Android could not save the job state.' };
  }
}

/** Read one saved job snapshot, or the newest running job when no id is given. */
export async function readAndroidWorkJob(jobId?: string): Promise<AndroidWorkJobRecord | null> {
  const device = bridge();
  if (!device || typeof device.readWorkJob !== 'function') return null;
  try {
    const raw = await device.readWorkJob(jobId ?? null);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AndroidWorkJobRecord>;
    if (!parsed || typeof parsed.jobId !== 'string' || !parsed.jobId) return null;
    return {
      jobId: parsed.jobId,
      title: typeof parsed.title === 'string' ? parsed.title : 'Long run',
      status: workStatus(parsed.status),
      progress: typeof parsed.progress === 'string' ? parsed.progress : '',
      step: Number(parsed.step) || 0,
      totalSteps: Number(parsed.totalSteps) || 0,
      updatedAt: Number(parsed.updatedAt) || 0,
      note: typeof parsed.note === 'string' ? parsed.note : '',
    };
  } catch {
    return null;
  }
}

/** Update the visible notification only while inference is active. The durable record is the source of truth. */
export async function updateAndroidWorkNotification(update: {
  jobId: string; progress: string; step: number; totalSteps: number;
}): Promise<boolean> {
  const device = bridge();
  if (!device || typeof device.updateAiWorkProgress !== 'function') return false;
  try {
    return await device.updateAiWorkProgress(update.jobId, update.progress, Math.max(0, update.step), Math.max(0, update.totalSteps));
  } catch {
    return false;
  }
}

export type RestartDecision = 'resume-from-saved-state' | 'needs-review' | 'none';

/**
 * What a restart may do with a saved Android job (audit AG-008/AG-010). A job that was running or interrupted
 * when inference stopped may have an unknown external step, so it needs review before resuming. Only a person's
 * paused job resumes directly from its saved checkpoints. Pure.
 */
export function restartDecision(record: Pick<AndroidWorkJobRecord, 'status'>): RestartDecision {
  if (record.status === 'paused') return 'resume-from-saved-state';
  if (record.status === 'running' || record.status === 'interrupted') return 'needs-review';
  return 'none';
}

/** Saved jobs that need a person's review or explicit resume after Atlas opens again. Pure. */
export function jobsAfterRestart(records: readonly AndroidWorkJobRecord[]): Array<{ jobId: string; decision: RestartDecision }> {
  return records
    .map((record) => ({ jobId: record.jobId, decision: restartDecision(record) }))
    .filter((entry) => entry.decision !== 'none');
}
