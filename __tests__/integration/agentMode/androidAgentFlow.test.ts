/** S2-02 integration: Android environment probe, saved job recovery and Stop/Resume across modules. */
import { AppState, NativeModules, Platform } from 'react-native';
import { pauseLongRun, resumeLongRun } from '../../../src/longrun/service';
import { useLongRuns } from '../../../src/longrun/store';
import type { LongJob } from '../../../src/longrun/types';
import { agentActivity } from '../../../src/services/agentActivity';
import { readAndroidWorkJob, saveAndroidWorkJob, workJobRecordFrom } from '../../../src/platform/androidWorkJob';
import {
  androidAgentEnvironmentNotices, androidAgentForegroundPlan, androidAgentJobFrom, listAndroidAgentJobs,
  planAndroidAgentResume, probeAndroidAgentEnvironment, resumeAndroidAgentJob, stopAndroidAgentJob,
} from '../../../src/agentMode/androidAgentJob';

jest.mock('../../../src/longrun/service', () => ({ pauseLongRun: jest.fn(), resumeLongRun: jest.fn() }));

const pauseMock = pauseLongRun as jest.Mock;
const resumeMock = resumeLongRun as jest.Mock;

const job = (over: Partial<LongJob> = {}): LongJob => ({
  id: 'lr-flow', instruction: 'Summarize every policy document', status: 'paused',
  units: [
    { id: 'u0', name: 'policy-a.pdf', path: '/tmp/policy-a', chars: 10 },
    { id: 'u1', name: 'policy-b.pdf', path: '/tmp/policy-b', chars: 10 },
  ],
  results: { u0: { summary: 'Policy A covers travel.' } }, posted: [], conversationId: 'chat-1', progressMessageId: 'msg-1', startedAt: 100,
  ...over,
});

describe('Android Agent Mode recovery flow', () => {
  const originalOS = Platform.OS;
  const originalState = AppState.currentState;
  const device = NativeModules as { AtlasDevice?: Record<string, jest.Mock> | undefined };
  let previousDevice: unknown;

  beforeEach(() => {
    jest.clearAllMocks();
    previousDevice = device.AtlasDevice;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    useLongRuns.setState({ jobs: [] });
    agentActivity.stop(0);
  });

  afterEach(() => {
    if (previousDevice === undefined) delete device.AtlasDevice;
    else device.AtlasDevice = previousDevice as Record<string, jest.Mock>;
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    Object.defineProperty(AppState, 'currentState', { value: originalState, configurable: true });
  });

  it('requires review after Android closes the app, then resumes from saved checkpoints once confirmed', async () => {
    const saved = job({ note: 'Paused when the app was closed. Tap Resume to carry on.' });
    useLongRuns.setState({ jobs: [saved] });
    const record = { ...workJobRecordFrom({ ...saved, status: 'running' }, 500), note: 'Inference stopped.' };
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(JSON.stringify({ online: true, batterySaver: true, deviceIdle: false, screenOn: false })),
      readWorkJob: jest.fn().mockResolvedValue(JSON.stringify(record)),
    };
    Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });

    const environment = await probeAndroidAgentEnvironment();
    expect(environment).toMatchObject({ online: true, batterySaver: true, screenOn: false, appState: 'background' });
    const notices = androidAgentEnvironmentNotices(environment).join(' ');
    expect(notices).toMatch(/Doze or Battery Saver/);
    expect(notices).toMatch(/screen is off/);
    expect(notices).toMatch(/in the background/);

    const loaded = await readAndroidWorkJob('lr-flow');
    expect(loaded).toMatchObject({ jobId: 'lr-flow', status: 'running' });
    const view = androidAgentJobFrom(saved, loaded);
    expect(view).toMatchObject({ done: 1, total: 2, needsReview: true, foreground: false });
    expect(androidAgentForegroundPlan(view, environment).shouldNotify).toBe(false);

    const blocked = await resumeAndroidAgentJob('lr-flow', { environment });
    expect(blocked).toMatchObject({ ok: false });
    expect(blocked.message).toMatch(/external action/i);
    expect(resumeMock).not.toHaveBeenCalled();
    expect(planAndroidAgentResume({ job: saved, environment, reviewed: true }).canResume).toBe(true);

    const resumed = await resumeAndroidAgentJob('lr-flow', { reviewed: true, environment });
    expect(resumed).toMatchObject({ ok: true });
    expect(resumeMock).toHaveBeenCalledWith('lr-flow');
  });

  it('shows a foreground notice only while running, stops the notice and browser calls when notifications are off', async () => {
    const running = job({ status: 'running', activity: 'Reading policy-b.pdf' });
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(false),
      agentEnvironment: jest.fn().mockResolvedValue(JSON.stringify({ online: false, batterySaver: false, deviceIdle: false, screenOn: true })),
      readWorkJob: jest.fn().mockResolvedValue(null),
    };
    const environment = await probeAndroidAgentEnvironment();
    expect(environment.online).toBe(false);
    expect(environment.notifications).toBe('off');
    const view = androidAgentJobFrom(running, null);
    const notice = androidAgentForegroundPlan(view, environment);
    expect(notice).toMatchObject({ shouldNotify: true, stopFromNotification: false });
    expect(notice.body).toContain('Reading policy-b.pdf');
    expect(notice.detail).toMatch(/use Stop on this screen/i);
    expect(androidAgentEnvironmentNotices(environment).join(' ')).toMatch(/airplane mode/i);
    expect(androidAgentEnvironmentNotices(environment).join(' ')).toMatch(/cannot show its Stop button/i);

    const stopped = stopAndroidAgentJob(running, 5000);
    expect(stopped).toMatchObject({ ok: true });
    expect(pauseMock).toHaveBeenCalledWith('lr-flow');
    expect(agentActivity.isStopped(5001)).toBe(true);
  });

  it('waits for the network for a hosted run and resumes on-device work offline', async () => {
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(JSON.stringify({ online: false, batterySaver: false, deviceIdle: false, screenOn: true })),
      readWorkJob: jest.fn().mockResolvedValue(null),
    };
    const environment = await probeAndroidAgentEnvironment();
    useLongRuns.setState({ jobs: [job({ id: 'remote', routeRemote: true }), job({ id: 'local' })] });
    const hosted = await resumeAndroidAgentJob('remote', { environment });
    expect(hosted.ok).toBe(false);
    expect(hosted.message).toMatch(/hosted model/);
    const local = await resumeAndroidAgentJob('local', { environment });
    expect(local.ok).toBe(true);
    expect(resumeMock).toHaveBeenCalledTimes(1);
    expect(resumeMock).toHaveBeenCalledWith('local');
    expect(pauseMock).not.toHaveBeenCalled();
  });

  it('keeps a native Android record without a local job visible but refuses to run anything from it', async () => {
    const record = { ...workJobRecordFrom(job({ id: 'lr-gone', status: 'running' }), 900), status: 'interrupted' as const, note: 'Inference stopped.' };
    device.AtlasDevice = {
      notificationsEnabled: jest.fn().mockResolvedValue(true),
      agentEnvironment: jest.fn().mockResolvedValue(JSON.stringify({ online: true, batterySaver: false, deviceIdle: false, screenOn: true })),
      readWorkJob: jest.fn().mockResolvedValue(JSON.stringify(record)),
    };
    const loaded = await readAndroidWorkJob();
    expect(loaded).toMatchObject({ jobId: 'lr-gone', status: 'interrupted' });
    expect(listAndroidAgentJobs([], loaded)).toEqual([]);
    const attempt = await resumeAndroidAgentJob('lr-gone', { environment: await probeAndroidAgentEnvironment(), reviewed: true });
    expect(attempt).toMatchObject({ ok: false });
    expect(attempt.message).toMatch(/not saved on this phone/);
    expect(resumeMock).not.toHaveBeenCalled();
  });

  it('mirrors a job to Android storage with step progress and a bounded title', async () => {
    const saveWorkJob = jest.fn().mockResolvedValue(true);
    device.AtlasDevice = { saveWorkJob };
    const saved = await saveAndroidWorkJob(job({ status: 'running', activity: 'Reading policy-b.pdf' }), 1234);
    expect(saved).toEqual({ saved: true });
    const payload = JSON.parse(saveWorkJob.mock.calls[0][0]);
    expect(payload).toMatchObject({
      jobId: 'lr-flow', title: 'Summarize every policy document', status: 'running',
      progress: 'Reading policy-b.pdf', step: 1, totalSteps: 2, updatedAt: 1234,
    });
    expect(payload.note).toMatch(/needs review before resuming/i);
    expect(JSON.stringify(payload)).not.toContain('Policy A covers travel');
  });
});
