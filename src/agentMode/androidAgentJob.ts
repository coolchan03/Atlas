/**
 * Android Agent Mode background state, recovery and Stop/Resume controls (S2-02).
 * Android can stop the app process at any time. A job's saved checkpoints stay; a job whose inference stopped needs
 * a person's review before it runs again, and no external action is repeated by itself. The foreground notice is
 * shown only while a real job is running. Everything here is honest about what Android can delay or stop.
 */
import { AppState, NativeModules, Platform } from 'react-native';
import { pauseLongRun, resumeLongRun } from '../longrun/service';
import { useLongRuns } from '../longrun/store';
import type { LongJob } from '../longrun/types';
import { lowPowerActive, useLowPower } from '../atlasTools/lowPowerState';
import { thermalHot } from '../atlasTools/thermalState';
import { agentActivity } from '../services/agentActivity';
import { readAndroidWorkJob, restartDecision, type AndroidWorkJobRecord } from '../platform/androidWorkJob';

export type AndroidNotificationState = 'ready' | 'off' | 'unavailable';

/** Live Android conditions that decide what the screen may promise. Unknown values stay null, never guessed. */
export interface AndroidAgentEnvironment {
  /** True online, false offline or airplane mode, null when the build cannot read the connection. */
  online: boolean | null;
  notifications: AndroidNotificationState;
  appState: 'active' | 'background' | 'inactive' | 'unknown';
  batterySaver: boolean | null;
  /** Android Doze device-idle mode. */
  deviceIdle: boolean | null;
  screenOn: boolean | null;
  charging: boolean | null;
  battery: number | null;
  /** Atlantis low-power mode is active (low battery or heat guard). */
  lowPowerMode: boolean;
  hot: boolean;
}

export const UNKNOWN_ANDROID_ENVIRONMENT: AndroidAgentEnvironment = {
  online: null, notifications: 'unavailable', appState: 'unknown', batterySaver: null,
  deviceIdle: null, screenOn: null, charging: null, battery: null, lowPowerMode: false, hot: false,
};

interface AgentEnvironmentBridge {
  agentEnvironment?: () => Promise<string>;
  notificationsEnabled?: () => Promise<boolean>;
}

function bridge(): AgentEnvironmentBridge | undefined {
  if (Platform.OS !== 'android') return undefined;
  return (NativeModules as { AtlasDevice?: AgentEnvironmentBridge }).AtlasDevice;
}

function asBool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function appStateWord(state: string | null | undefined): AndroidAgentEnvironment['appState'] {
  if (state === 'active' || state === 'background' || state === 'inactive') return state;
  return 'unknown';
}

/** Reads the Android connection, power, Doze, screen and notification state. Fields the build cannot read stay null. */
export async function probeAndroidAgentEnvironment(): Promise<AndroidAgentEnvironment> {
  const low = useLowPower.getState();
  const base: AndroidAgentEnvironment = {
    ...UNKNOWN_ANDROID_ENVIRONMENT,
    appState: appStateWord(AppState.currentState),
    charging: typeof low.charging === 'boolean' ? low.charging : null,
    battery: typeof low.battery === 'number' && Number.isFinite(low.battery) ? low.battery : null,
    lowPowerMode: lowPowerActive(),
    hot: thermalHot(),
  };
  const device = bridge();
  let notifications: AndroidNotificationState = 'unavailable';
  try {
    if (typeof device?.notificationsEnabled === 'function') notifications = (await device.notificationsEnabled()) ? 'ready' : 'off';
  } catch { notifications = 'unavailable'; }
  base.notifications = notifications;
  if (typeof device?.agentEnvironment !== 'function') return base;
  try {
    const parsed = JSON.parse(await device.agentEnvironment()) as Record<string, unknown>;
    return {
      ...base,
      online: asBool(parsed.online),
      batterySaver: asBool(parsed.batterySaver),
      deviceIdle: asBool(parsed.deviceIdle),
      screenOn: asBool(parsed.screenOn),
      notifications: typeof parsed.notifications === 'boolean' ? (parsed.notifications ? 'ready' : 'off') : notifications,
    };
  } catch {
    return base;
  }
}

function clip(text: string | undefined, limit: number): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

function jobTitle(job: Pick<LongJob, 'privateRun' | 'instruction'>): string {
  if (job.privateRun) return 'Private long run';
  return clip(job.instruction, 80) || 'Long run';
}

export interface AndroidAgentCheckpoint {
  id: string;
  label: string;
  status: 'done' | 'failed';
}

export interface AndroidAgentJobView {
  id: string;
  title: string;
  status: LongJob['status'];
  savedDraft: boolean;
  done: number;
  total: number;
  progressText: string;
  note: string;
  checkpoints: AndroidAgentCheckpoint[];
  /** True when Android may have stopped inference at an unfinished step, so a person must review before resuming. */
  needsReview: boolean;
  reviewReason?: string;
  remote: boolean;
  /** True only for a real, active job: the one case that may show the foreground notice. */
  foreground: boolean;
}

function checkpointsFor(job: LongJob): AndroidAgentCheckpoint[] {
  const fromUnits = job.units
    .filter((unit) => !!job.results[unit.id])
    .map((unit) => ({ id: unit.id, label: unit.name || 'Document', status: job.results[unit.id]?.error ? 'failed' as const : 'done' as const }));
  const milestones = (job.context?.milestones ?? []).map((mark, index) => ({
    id: `milestone-${index}`, label: mark.label,
    status: mark.kind === 'unit-failed' ? 'failed' as const : 'done' as const,
  }));
  const list = fromUnits.length ? fromUnits : milestones;
  return list.slice(-3);
}

/** Maps one saved long-run job to the Android recovery view. Pure. */
export function androidAgentJobFrom(job: LongJob, record?: Pick<AndroidWorkJobRecord, 'status'> | null): AndroidAgentJobView {
  const done = job.units.filter((unit) => !!job.results[unit.id]).length;
  const total = job.units.length;
  const closedByAndroid = /paused when the app was closed/i.test(job.note ?? '');
  const stoppedByAndroid = !!record && restartDecision(record) === 'needs-review';
  const needsReview = !job.savedDraft && job.status === 'paused' && (closedByAndroid || stoppedByAndroid);
  const progressText = clip(job.activity, 160) || (total > 0 ? `${done} of ${total} documents done` : 'Preparing the plan');
  const fallbackNote =
    job.status === 'running' ? 'Active on-device work. If Android stops it, the job is marked interrupted and needs review before resuming.'
      : job.status === 'paused' ? 'Paused. Finished steps stay saved.'
        : job.status === 'done' ? 'Finished. Results are in the saved long-run report.'
          : 'Stopped. Saved results stay until you remove the run.';
  return {
    id: job.id,
    title: jobTitle(job),
    status: job.status,
    savedDraft: !!job.savedDraft,
    done,
    total,
    progressText,
    note: job.note || fallbackNote,
    checkpoints: checkpointsFor(job),
    needsReview,
    ...(needsReview ? { reviewReason: 'Android may have stopped work at the unfinished step. Check the saved checkpoints before resuming. Atlantis will not repeat an external action by itself.' } : {}),
    remote: !!job.routeRemote,
    foreground: job.status === 'running' && !job.savedDraft,
  };
}

/** Plain notices for the conditions that change what Android can promise right now. Pure. */
export function androidAgentEnvironmentNotices(environment: AndroidAgentEnvironment): string[] {
  const notices: string[] = [];
  if (environment.online === false) {
    notices.push('The phone is offline or in airplane mode. Web steps and hosted models cannot run until you reconnect. On-device work can continue.');
  }
  if (environment.notifications === 'off') {
    notices.push('Notifications are off, so the Android notice cannot show its Stop button. Use Stop on this screen. Android may still list Atlantis in its task manager.');
  } else if (environment.notifications === 'unavailable') {
    notices.push('Atlantis cannot read the notification setting on this build. Keep this screen open to stop a run.');
  }
  if (environment.deviceIdle === true || environment.batterySaver === true) {
    notices.push('Doze or Battery Saver is on. Android can delay or pause background work; the run continues only when Android allows it.');
  }
  if (environment.screenOn === false) {
    notices.push('The screen is off. Active on-device inference uses the foreground notice; Android may still stop it to save power.');
  }
  if (environment.appState === 'background' || environment.appState === 'inactive') {
    notices.push('Atlantis is in the background. Android can pause or stop the foreground notice; saved checkpoints stay.');
  }
  if (environment.hot) notices.push('The phone is hot. Runs that pause on power pressure stop at the next document.');
  if (environment.lowPowerMode) notices.push('Atlantis low-power mode is on. Runs that pause on power pressure stop at the next document.');
  return notices;
}

export type AndroidAgentResumeAction =
  | 'resume' | 'start-draft' | 'needs-review' | 'wait-for-network' | 'wait-for-power' | 'unavailable' | 'already-running';

export interface AndroidAgentResumePlan {
  action: AndroidAgentResumeAction;
  canResume: boolean;
  /** Plain reason shown next to the button. */
  reason: string;
  requiresReview: boolean;
  notices: string[];
}

/** Decides whether a saved job may resume now, with honest reasons when it may not. Pure. */
export function planAndroidAgentResume(input: {
  job: LongJob;
  record?: Pick<AndroidWorkJobRecord, 'status'> | null;
  environment: AndroidAgentEnvironment;
  reviewed?: boolean;
}): AndroidAgentResumePlan {
  const { job, record, environment, reviewed = false } = input;
  const notices = androidAgentEnvironmentNotices(environment);
  const view = androidAgentJobFrom(job, record);
  if (job.status === 'running') {
    return { action: 'already-running', canResume: false, reason: 'This job is already running. Use Stop to pause it after the current document.', requiresReview: false, notices };
  }
  if (job.status === 'done' || job.status === 'cancelled') {
    return { action: 'unavailable', canResume: false, reason: 'This job has finished and cannot be resumed.', requiresReview: false, notices };
  }
  const needsReview = view.needsReview;
  if (needsReview && !reviewed) {
    return {
      action: 'needs-review', canResume: false, requiresReview: true,
      reason: view.reviewReason ?? 'Review the saved checkpoints before resuming.',
      notices,
    };
  }
  if (job.routeRemote && environment.online === false) {
    return {
      action: 'wait-for-network', canResume: false, requiresReview: needsReview,
      reason: 'This run uses a hosted model. Connect to the internet, then resume. Saved checkpoints are kept.', notices,
    };
  }
  if (job.pauseOnPowerPressure && (environment.hot || environment.lowPowerMode)) {
    return {
      action: 'wait-for-power', canResume: false, requiresReview: needsReview,
      reason: environment.hot
        ? 'The phone is hot. Let it cool down, then resume.'
        : 'Atlantis low-power mode is on. Connect power or turn the mode off, then resume.', notices,
    };
  }
  if (job.savedDraft) {
    return { action: 'start-draft', canResume: true, reason: 'Starts the saved draft from its first document. Nothing has run yet.', requiresReview: false, notices };
  }
  return {
    action: 'resume', canResume: true, requiresReview: needsReview,
    reason: 'Resume from the saved checkpoints. Finished steps are kept and not run again.', notices,
  };
}

export interface AndroidAgentForegroundPlan {
  shouldNotify: boolean;
  title: string;
  body: string;
  stopFromNotification: boolean;
  detail: string;
}

/** What the Android foreground notice should say, and whether its Stop button is reachable. Pure. */
export function androidAgentForegroundPlan(job: AndroidAgentJobView, environment: AndroidAgentEnvironment): AndroidAgentForegroundPlan {
  if (!job.foreground) {
    return { shouldNotify: false, title: '', body: '', stopFromNotification: false, detail: 'No foreground notice is shown when no job is running.' };
  }
  const body = job.total > 0 ? `${job.progressText} (${job.done} of ${job.total} documents done)` : job.progressText;
  const stopFromNotification = environment.notifications === 'ready';
  const detail = stopFromNotification
    ? 'Android shows the progress notice with Stop while active work runs. Swipe away or process death stops it; saved checkpoints stay.'
    : environment.notifications === 'off'
      ? 'Notifications are off. The notice cannot show Stop; use Stop on this screen. Android may still list Atlantis in its task manager.'
      : 'Notification state is unknown. Use Stop on this screen. Android does not restart a job by itself.';
  return { shouldNotify: true, title: job.title, body, stopFromNotification, detail };
}

export interface AndroidAgentActionResult {
  ok: boolean;
  message: string;
}

/** Stops browser and code calls at once and asks a running job to stop after its current document. Never claims a kill. */
export function stopAndroidAgentJob(job: LongJob | undefined, now = Date.now()): AndroidAgentActionResult {
  agentActivity.stop(now);
  if (!job) return { ok: false, message: 'This job is not in the saved list on this phone. Browser and code calls are stopped.' };
  if (job.status !== 'running') {
    return { ok: true, message: 'No job is running. Browser and code calls are stopped; saved checkpoints stay.' };
  }
  pauseLongRun(job.id);
  return { ok: true, message: 'Stopping after the current document. Finished steps stay saved.' };
}

/** Resumes only from saved checkpoints, after review when Android may have stopped an unfinished step. */
export async function resumeAndroidAgentJob(id: string, input: {
  reviewed?: boolean;
  environment: AndroidAgentEnvironment;
}): Promise<AndroidAgentActionResult> {
  const job = useLongRuns.getState().jobs.find((item) => item.id === id);
  if (!job) return { ok: false, message: 'This job is not saved on this phone.' };
  let record: AndroidWorkJobRecord | null = null;
  try { record = await readAndroidWorkJob(id); } catch { record = null; }
  const plan = planAndroidAgentResume({
    job, record: record?.jobId === id ? record : null,
    environment: input.environment, reviewed: !!input.reviewed,
  });
  if (!plan.canResume) return { ok: false, message: plan.reason };
  resumeLongRun(id);
  return { ok: true, message: plan.action === 'start-draft' ? 'Starting the saved draft.' : 'Resuming from the saved checkpoints. Finished steps are kept.' };
}

/** List views for the saved jobs, newest first. Pure. */
export function listAndroidAgentJobs(jobs: readonly LongJob[], record?: AndroidWorkJobRecord | null): AndroidAgentJobView[] {
  return jobs.map((job) => androidAgentJobFrom(job, record?.jobId === job.id ? record : null));
}
