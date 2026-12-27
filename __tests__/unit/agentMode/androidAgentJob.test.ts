/** S2-02: Android Agent Mode recovery, environment notices, foreground notice and Stop/Resume rules. */
import * as fs from 'fs';
import * as path from 'path';
import { AppState, NativeModules, Platform } from 'react-native';
import { pauseLongRun, resumeLongRun } from '../../../src/longrun/service';
import { useLongRuns } from '../../../src/longrun/store';
import type { LongJob } from '../../../src/longrun/types';
import { useLowPower } from '../../../src/atlasTools/lowPowerState';
import { useThermal } from '../../../src/atlasTools/thermalState';
import { agentActivity } from '../../../src/services/agentActivity';
import {
  androidAgentEnvironmentNotices, androidAgentForegroundPlan, androidAgentJobFrom, listAndroidAgentJobs,
  planAndroidAgentResume, probeAndroidAgentEnvironment, resumeAndroidAgentJob, stopAndroidAgentJob,
  type AndroidAgentEnvironment,
} from '../../../src/agentMode/androidAgentJob';

jest.mock('../../../src/longrun/service', () => ({ pauseLongRun: jest.fn(), resumeLongRun: jest.fn() }));

const pauseMock = pauseLongRun as jest.Mock;
const resumeMock = resumeLongRun as jest.Mock;

const makeJob = (over: Partial<LongJob> = {}): LongJob => ({
  id: 'lr-1', instruction: 'Read lease.pdf and list the dates', status: 'paused',
  units: [
    { id: 'u0', name: 'lease.pdf', path: '/tmp/u0', chars: 10 },
    { id: 'u1', name: 'annex.pdf', path: '/tmp/u1', chars: 20 },
  ],
  results: { u0: { summary: 'A lease' } }, posted: [], conversationId: 'c1', progressMessageId: 'm1', startedAt: 100,
  ...over,
});

const makeEnv = (over: Partial<AndroidAgentEnvironment> = {}): AndroidAgentEnvironment => ({
  online: true, notifications: 'ready', appState: 'active', batterySaver: false, deviceIdle: false,
  screenOn: true, charging: false, battery: 80, lowPowerMode: false, hot: false, ...over,
});

describe('Android Agent Mode jobs and resume rules', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useLongRuns.setState({ jobs: [] });
    agentActivity.stop(0);
  });

  it('maps saved long runs to progress, checkpoints and honest notes', () => {
    const view = androidAgentJobFrom(makeJob(), null);
    expect(view).toMatchObject({
      id: 'lr-1', title: 'Read lease.pdf and list the dates', status: 'paused', done: 1, total: 2,
      progressText: '1 of 2 documents done', needsReview: false, foreground: false,
    });
    expect(view.checkpoints).toEqual([{ id: 'u0', label: 'lease.pdf', status: 'done' }]);
    expect(androidAgentJobFrom(makeJob({ privateRun: true })).title).toBe('Private long run');
    expect(androidAgentJobFrom(makeJob({ results: { u0: { error: 'cannot read' } } })).checkpoints[0].status).toBe('failed');
    expect(androidAgentJobFrom(makeJob({ activity: 'Reading annex.pdf' })).progressText).toBe('Reading annex.pdf');
  });

  it('asks for review when Android closed the app or interrupted a saved job, and shows a notice only for a running job', () => {
    const closed = androidAgentJobFrom(makeJob({ note: 'Paused when the app was closed. Tap Resume to carry on.' }));
    expect(closed.needsReview).toBe(true);
    expect(closed.reviewReason).toMatch(/will not repeat an external action/i);
    const interrupted = androidAgentJobFrom(makeJob(), { status: 'interrupted' });
    expect(interrupted.needsReview).toBe(true);
    expect(androidAgentJobFrom(makeJob({ status: 'running' })).foreground).toBe(true);
    expect(androidAgentJobFrom(makeJob({ status: 'paused' })).foreground).toBe(false);
    expect(androidAgentJobFrom(makeJob({ status: 'paused', savedDraft: true })).needsReview).toBe(false);
    const record = { jobId: 'lr-1', title: 'Read lease', status: 'paused' as const, progress: '1 of 2', step: 1, totalSteps: 2, updatedAt: 1, note: '' };
    expect(listAndroidAgentJobs([makeJob()], record)[0].status).toBe('paused');
  });

  it('lists plain environment notices for offline, notifications off, Doze/Battery Saver, screen off, background and heat', () => {
    expect(androidAgentEnvironmentNotices(makeEnv())).toEqual([]);
    const notices = androidAgentEnvironmentNotices(makeEnv({
      online: false, notifications: 'off', batterySaver: true, deviceIdle: true, screenOn: false,
      appState: 'background', hot: true, lowPowerMode: true,
    }));
    const all = notices.join(' ');
    expect(notices).toHaveLength(7);
    expect(all).toMatch(/airplane mode/i);
    expect(all).toMatch(/cannot show its Stop button/i);
    expect(all).toMatch(/Doze or Battery Saver/i);
    expect(all).toMatch(/screen is off/i);
    expect(all).toMatch(/in the background/i);
    expect(all).toMatch(/phone is hot/i);
    expect(all).toMatch(/low-power mode is on/i);
    expect(androidAgentEnvironmentNotices(makeEnv({ notifications: 'unavailable' })).join(' ')).toMatch(/cannot read the notification setting/i);
  });

  it('resumes a person-paused job directly and holds an interrupted job until the review box is checked', () => {
    const paused = planAndroidAgentResume({ job: makeJob(), environment: makeEnv() });
    expect(paused).toMatchObject({ action: 'resume', canResume: true, requiresReview: false });
    expect(paused.reason).toMatch(/Finished steps are kept and not run again/);

    const closedJob = makeJob({ note: 'Paused when the app was closed. Tap Resume to carry on.' });
    const blocked = planAndroidAgentResume({ job: closedJob, environment: makeEnv() });
    expect(blocked).toMatchObject({ action: 'needs-review', canResume: false, requiresReview: true });
    expect(planAndroidAgentResume({ job: closedJob, environment: makeEnv(), reviewed: true }))
      .toMatchObject({ action: 'resume', canResume: true });
    const interrupted = planAndroidAgentResume({ job: makeJob(), record: { status: 'running' }, environment: makeEnv() });
    expect(interrupted).toMatchObject({ action: 'needs-review', canResume: false, requiresReview: true });
  });

  it('waits for the network for a hosted run, allows on-device work offline, and starts a saved draft', () => {
    const remote = planAndroidAgentResume({ job: makeJob({ routeRemote: true }), environment: makeEnv({ online: false }) });
    expect(remote).toMatchObject({ action: 'wait-for-network', canResume: false });
    expect(remote.reason).toMatch(/Connect to the internet/);
    expect(remote.notices.join(' ')).toMatch(/offline or in airplane mode/);
    const local = planAndroidAgentResume({ job: makeJob(), environment: makeEnv({ online: false }) });
    expect(local).toMatchObject({ action: 'resume', canResume: true });
    expect(planAndroidAgentResume({ job: makeJob({ savedDraft: true }), environment: makeEnv() }))
      .toMatchObject({ action: 'start-draft', canResume: true });
    expect(planAndroidAgentResume({ job: makeJob({ status: 'running' }), environment: makeEnv() }))
      .toMatchObject({ action: 'already-running', canResume: false });
    expect(planAndroidAgentResume({ job: makeJob({ status: 'done' }), environment: makeEnv() }))
      .toMatchObject({ action: 'unavailable', canResume: false });
    expect(planAndroidAgentResume({ job: makeJob({ status: 'cancelled' }), environment: makeEnv() }))
      .toMatchObject({ action: 'unavailable', canResume: false });
  });

  it('waits for power only for a job that asked to pause on power pressure', () => {
    const pressureJob = makeJob({ pauseOnPowerPressure: true });
    expect(planAndroidAgentResume({ job: pressureJob, environment: makeEnv({ hot: true }) }))
      .toMatchObject({ action: 'wait-for-power', canResume: false });
    expect(planAndroidAgentResume({ job: pressureJob, environment: makeEnv({ lowPowerMode: true }) }))
      .toMatchObject({ action: 'wait-for-power', canResume: false });
    expect(planAndroidAgentResume({ job: makeJob(), environment: makeEnv({ hot: true }) }))
      .toMatchObject({ action: 'resume', canResume: true });
  });

  it('plans the foreground notice only for a real running job and says when Stop is not on the notice', () => {
    const view = androidAgentJobFrom(makeJob({ status: 'running', activity: 'Reading annex.pdf' }), null);
    const ready = androidAgentForegroundPlan(view, makeEnv());
    expect(ready).toMatchObject({ shouldNotify: true, title: 'Read lease.pdf and list the dates', stopFromNotification: true });
    expect(ready.body).toContain('Reading annex.pdf');
    expect(ready.body).toContain('1 of 2 documents done');
    const off = androidAgentForegroundPlan(view, makeEnv({ notifications: 'off' }));
    expect(off.stopFromNotification).toBe(false);
    expect(off.detail).toMatch(/use Stop on this screen/i);
    expect(androidAgentForegroundPlan(androidAgentJobFrom(makeJob()), makeEnv())).toMatchObject({
      shouldNotify: false, detail: 'No foreground notice is shown when no job is running.',
    });
  });

  it('stops browser and code calls at once and pauses a running job after its current document', () => {
    const running = makeJob({ status: 'running' });
    const result = stopAndroidAgentJob(running, 1000);
    expect(result).toMatchObject({ ok: true });
    expect(result.message).toMatch(/Stopping after the current document/);
    expect(pauseMock).toHaveBeenCalledWith('lr-1');
    expect(agentActivity.isStopped(1001)).toBe(true);
    agentActivity.stop(0);
    const paused = stopAndroidAgentJob(makeJob({ status: 'paused' }), 1000);
    expect(paused.message).toMatch(/No job is running/);
    expect(pauseMock).toHaveBeenCalledTimes(1);
    expect(stopAndroidAgentJob(undefined, 1000)).toMatchObject({ ok: false });
  });

  it('refuses to resume an interrupted job before review, then resumes from saved checkpoints', async () => {
    useLongRuns.setState({ jobs: [makeJob({ note: 'Paused when the app was closed. Tap Resume to carry on.' })] });
    const blocked = await resumeAndroidAgentJob('lr-1', { environment: makeEnv() });
    expect(blocked.ok).toBe(false);
    expect(blocked.message).toMatch(/Check the saved checkpoints|checked the unfinished step/i);
    expect(resumeMock).not.toHaveBeenCalled();
    const resumed = await resumeAndroidAgentJob('lr-1', { reviewed: true, environment: makeEnv() });
    expect(resumed).toMatchObject({ ok: true });
    expect(resumed.message).toMatch(/Resuming from the saved checkpoints/);
    expect(resumeMock).toHaveBeenCalledWith('lr-1');
  });

  it('refuses to resume when the job is missing or a hosted job is offline', async () => {
    expect(await resumeAndroidAgentJob('missing', { environment: makeEnv() })).toMatchObject({ ok: false });
    useLongRuns.setState({ jobs: [makeJob({ routeRemote: true })] });
    const offline = await resumeAndroidAgentJob('lr-1', { environment: makeEnv({ online: false }) });
    expect(offline).toMatchObject({ ok: false });
    expect(offline.message).toMatch(/hosted model/);
    expect(resumeMock).not.toHaveBeenCalled();
  });
});

describe('Android environment probe', () => {
  const originalOS = Platform.OS;
  const originalState = AppState.currentState;
  const device = NativeModules as { AtlasDevice?: Record<string, jest.Mock> };
  let previousDevice: unknown;

  beforeEach(() => {
    previousDevice = device.AtlasDevice;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    useLowPower.setState({ enabled: false, active: false, charging: true, battery: 77 });
    useThermal.setState({ hot: false, level: null, hotStreak: 0 });
  });

  afterEach(() => {
    if (previousDevice === undefined) delete device.AtlasDevice;
    else device.AtlasDevice = previousDevice as Record<string, jest.Mock>;
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    Object.defineProperty(AppState, 'currentState', { value: originalState, configurable: true });
    useLowPower.setState({ enabled: false, active: false, charging: false, battery: null });
    useThermal.setState({ hot: false, level: null, hotStreak: 0 });
  });

  it('reads the native Android probe and notification state without guessing unknown fields', async () => {
    Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(JSON.stringify({ online: false, batterySaver: true, deviceIdle: true, screenOn: false, notifications: false })),
    };
    const env = await probeAndroidAgentEnvironment();
    expect(env).toMatchObject({
      online: false, notifications: 'off', batterySaver: true, deviceIdle: true, screenOn: false,
      appState: 'background', charging: true, battery: 77,
    });
    const calls = (device.AtlasDevice as Record<string, jest.Mock>).agentEnvironment;
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it('keeps unavailable fields null when the native probe is missing or fails', async () => {
    device.AtlasDevice = { notificationsEnabled: jest.fn().mockRejectedValue(new Error('denied')) };
    const noProbe = await probeAndroidAgentEnvironment();
    expect(noProbe).toMatchObject({ online: null, notifications: 'unavailable', batterySaver: null, deviceIdle: null, screenOn: null });
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(false),
      agentEnvironment: jest.fn().mockRejectedValue(new Error('bridge down')),
    };
    const failed = await probeAndroidAgentEnvironment();
    expect(failed).toMatchObject({ online: null, notifications: 'off', batterySaver: null });
    expect(device.AtlasDevice).toBeDefined();
  });

  it('takes low-power mode and heat from the app stores and reports a non-Android build honestly', async () => {
    useLowPower.setState({ enabled: true, active: true, charging: false, battery: 12 });
    useThermal.setState({ hot: true, level: 4, hotStreak: 1 });
    device.AtlasDevice = undefined;
    const android = await probeAndroidAgentEnvironment();
    expect(android).toMatchObject({ lowPowerMode: true, hot: true, charging: false, battery: 12, online: null });
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const web = await probeAndroidAgentEnvironment();
    expect(web).toMatchObject({ online: null, notifications: 'unavailable', lowPowerMode: true });
  });

  it('ships the read-only native environment probe in AtlasDeviceModule', () => {
    const file = path.resolve(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main', 'java', 'ai', 'offgridmobile', 'atlasdevice', 'AtlasDeviceModule.kt');
    const source = fs.readFileSync(file, 'utf8');
    expect(source).toMatch(/fun agentEnvironment\(promise: Promise\)/);
    expect(source).toMatch(/isPowerSaveMode/);
    expect(source).toMatch(/isDeviceIdleMode/);
    expect(source).not.toMatch(/AccessibilityService|performGlobalAction/);
  });
});
