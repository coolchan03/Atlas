/** AG-010: Android work-job state is durable outside the inference service, with honest restart and stop limits. */
import * as fs from 'fs';
import * as path from 'path';
import { NativeModules, Platform } from 'react-native';
import {
  ANDROID_WORK_LIMITS, androidWorkLimits, jobsAfterRestart, mirrorLongRunToAndroid, notifyLongRunProgress, readAndroidWorkJob, restartDecision,
  saveAndroidWorkJob, updateAndroidWorkNotification, workJobRecordFrom,
} from '../../../src/platform/androidWorkJob';

const NOW = 1_800_000_000_000;
const baseJob = {
  id: 'lr-1',
  instruction: 'Read the lease\nand list the dates',
  status: 'running',
  activity: 'Reading lease.pdf',
  units: [{ id: 'u0' }, { id: 'u1' }, { id: 'u2' }],
  results: { u0: { summary: 'done' } },
};

describe('Android durable work job bridge (AG-010)', () => {
  const originalOS = Platform.OS;
  const device = NativeModules as { AtlasDevice?: Record<string, jest.Mock> };
  let previousDevice: unknown;

  beforeEach(() => {
    previousDevice = device.AtlasDevice;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterEach(() => {
    if (previousDevice === undefined) delete device.AtlasDevice;
    else device.AtlasDevice = previousDevice as Record<string, jest.Mock>;
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('maps a long run to a durable snapshot with step progress and a safe title', () => {
    const record = workJobRecordFrom(baseJob, NOW);
    expect(record).toMatchObject({
      jobId: 'lr-1', title: 'Read the lease and list the dates', status: 'running', progress: 'Reading lease.pdf',
      step: 1, totalSteps: 3, updatedAt: NOW,
    });
    expect(record.note).toMatch(/interrupted/i);
    expect(workJobRecordFrom({ ...baseJob, privateRun: true }, NOW).title).toBe('Private long run');
    expect(workJobRecordFrom({ ...baseJob, activity: undefined }, NOW).progress).toBe('1 of 3 documents done');
    expect(workJobRecordFrom({ ...baseJob, status: 'done', results: { u0: {}, u1: {}, u2: { error: 'read failed' } } }, NOW))
      .toMatchObject({ status: 'completed', note: 'Finished with 1 failed document.' });
    expect(workJobRecordFrom({ ...baseJob, status: 'cancelled' }, NOW).status).toBe('stopped');
    expect(workJobRecordFrom({ ...baseJob, status: 'paused' }, NOW).status).toBe('paused');
  });

  it('requires review before resuming a job whose inference stopped, and only resumes paused jobs directly', () => {
    expect(restartDecision({ status: 'paused' })).toBe('resume-from-saved-state');
    expect(restartDecision({ status: 'running' })).toBe('needs-review');
    expect(restartDecision({ status: 'interrupted' })).toBe('needs-review');
    expect(restartDecision({ status: 'completed' })).toBe('none');
    expect(restartDecision({ status: 'stopped' })).toBe('none');
    expect(restartDecision({ status: 'failed' })).toBe('none');
    const entries = jobsAfterRestart([
      { ...workJobRecordFrom(baseJob, NOW), jobId: 'a' },
      { ...workJobRecordFrom({ ...baseJob, status: 'done' }, NOW), jobId: 'b' },
      { ...workJobRecordFrom({ ...baseJob, status: 'paused' }, NOW), jobId: 'c' },
    ]);
    expect(entries).toEqual([
      { jobId: 'a', decision: 'needs-review' },
      { jobId: 'c', decision: 'resume-from-saved-state' },
    ]);
  });

  it('states Android limits plainly and never promises automatic resume', () => {
    const limits = androidWorkLimits().join(' ');
    expect(limits).toMatch(/process/i);
    expect(limits).toMatch(/reboot/i);
    expect(limits).toMatch(/Doze/i);
    expect(limits).toMatch(/Force stop/i);
    expect(limits).toMatch(/Swiping Atlas away/i);
    expect(limits).toMatch(/never schedules, retries or resumes/i);
    expect(ANDROID_WORK_LIMITS.notification).toMatch(/hides the Stop button/i);
    expect(ANDROID_WORK_LIMITS.forceStop).toMatch(/prevents automatic restart/i);
  });

  it('saves and reads through the native bridge and reports storage failures honestly', async () => {
    const saveWorkJob = jest.fn().mockResolvedValue(true);
    const readWorkJob = jest.fn().mockResolvedValue(JSON.stringify({ ...workJobRecordFrom(baseJob, NOW), status: 'paused' }));
    const updateAiWorkProgress = jest.fn().mockResolvedValue(true);
    device.AtlasDevice = { saveWorkJob, readWorkJob, updateAiWorkProgress };

    const saved = await saveAndroidWorkJob(baseJob, NOW);
    expect(saved).toEqual({ saved: true });
    expect(saveWorkJob).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(saveWorkJob.mock.calls[0][0]);
    expect(payload).toMatchObject({ jobId: 'lr-1', status: 'running', step: 1, totalSteps: 3 });
    expect(JSON.stringify(payload)).not.toMatch(/lease\.pdf.*content/);

    const loaded = await readAndroidWorkJob('lr-1');
    expect(loaded).toMatchObject({ jobId: 'lr-1', status: 'paused', step: 1, totalSteps: 3 });
    expect(readWorkJob).toHaveBeenCalledWith('lr-1');

    expect(await updateAndroidWorkNotification({ jobId: 'lr-1', progress: '2 of 3 done', step: 2, totalSteps: 3 })).toBe(true);
    expect(updateAiWorkProgress).toHaveBeenCalledWith('lr-1', '2 of 3 done', 2, 3);

    saveWorkJob.mockResolvedValueOnce(false);
    const refused = await saveAndroidWorkJob(baseJob, NOW);
    expect(refused.saved).toBe(false);
    expect(refused.reason).toMatch(/could not save/);
    saveWorkJob.mockRejectedValueOnce(new Error('bridge down'));
    const thrown = await saveAndroidWorkJob(baseJob, NOW);
    expect(thrown.saved).toBe(false);
    expect(thrown.reason).toMatch(/could not save/);
    readWorkJob.mockResolvedValueOnce('not json');
    expect(await readAndroidWorkJob()).toBeNull();

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const unavailable = await saveAndroidWorkJob(baseJob, NOW);
    expect(unavailable.saved).toBe(false);
    expect(unavailable.reason).toMatch(/not available on this build/);
    expect(await readAndroidWorkJob()).toBeNull();
    expect(await updateAndroidWorkNotification({ jobId: 'lr-1', progress: 'x', step: 1, totalSteps: 2 })).toBe(false);
  });

  it('mirrors a long run and updates the notice only while the job is running on Android', async () => {
    const saveWorkJob = jest.fn().mockResolvedValue(true);
    const updateAiWorkProgress = jest.fn().mockResolvedValue(true);
    device.AtlasDevice = { saveWorkJob, updateAiWorkProgress };
    mirrorLongRunToAndroid(baseJob);
    notifyLongRunProgress(baseJob);
    await Promise.resolve();
    expect(saveWorkJob).toHaveBeenCalledTimes(1);
    expect(updateAiWorkProgress).toHaveBeenCalledWith('lr-1', 'Reading lease.pdf', 1, 3);
    notifyLongRunProgress({ ...baseJob, status: 'paused' });
    mirrorLongRunToAndroid({ ...baseJob, status: 'done' });
    await Promise.resolve();
    expect(updateAiWorkProgress).toHaveBeenCalledTimes(1);
    expect(saveWorkJob).toHaveBeenCalledTimes(2);
  });

  it('keeps inference lifetime, durable state, notification Stop and no-auto-restart in the Kotlin service', () => {
    const root = path.resolve(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main');
    const service = fs.readFileSync(path.join(root, 'java/ai/offgridmobile/atlasdevice/AtlasAiWorkService.kt'), 'utf8');
    const store = fs.readFileSync(path.join(root, 'java/ai/offgridmobile/atlasdevice/AtlasWorkJobs.kt'), 'utf8');
    const module = fs.readFileSync(path.join(root, 'java/ai/offgridmobile/atlasdevice/AtlasDeviceModule.kt'), 'utf8');
    const manifest = fs.readFileSync(path.join(root, 'AndroidManifest.xml'), 'utf8');

    expect(service).toMatch(/AtlasWorkJobs/);
    expect(service).toMatch(/START_NOT_STICKY/);
    expect(service).not.toMatch(/\bSTART_STICKY\b/);
    expect(service).toMatch(/addAction\([^)]*"Stop"/);
    expect(service).toMatch(/ACTION_STOP/);
    expect(service).toMatch(/onTaskRemoved/);
    expect(service).toMatch(/areNotificationsEnabled/);
    expect(service).toMatch(/markActiveJob\("interrupted"/);
    expect(service).not.toMatch(/WorkManager|resumeLongRun|autoResume/);
    expect(store).toMatch(/SharedPreferences/);
    expect(store).toMatch(/"interrupted"/);
    expect(store).toMatch(/"paused"/);
    expect(module).toMatch(/fun saveWorkJob\(/);
    expect(module).toMatch(/fun readWorkJob\(/);
    expect(module).toMatch(/fun updateAiWorkProgress\(/);
    expect(module).toMatch(/fun permissionState\(/);
    expect(manifest).toMatch(/android:name="\.atlasdevice\.AtlasAiWorkService"[\s\S]*?android:stopWithTask="true"/);
    expect(manifest).not.toMatch(/BIND_ACCESSIBILITY_SERVICE|AccessibilityService/);
  });
});
