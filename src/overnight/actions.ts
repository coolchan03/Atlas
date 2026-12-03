import { cancelWriteNow, missingAll, writeNow } from '../topics/prepare';
import { useTopics } from '../topics/store';
import { pauseLongRun, resumeLongRun } from '../longrun/service';
import { useLongRuns } from '../longrun/store';
import type { OvernightActions, OvernightStep } from './overnight';

/** The lesson-making, briefing and Long run functions the app already uses, driven one step at a time. */
export const overnightActions: OvernightActions = {
  async briefing() {
    const { makeBriefing, todaysBrief } = require('../atlasTools/dailyBrief');
    if (todaysBrief()) return;
    const { listVoices } = require('../atlasVoice/tts');
    const voices: unknown[] = await listVoices('en').catch(() => []);
    await makeBriefing(() => undefined, voices.length);
  },
  async course(step) {
    const course = useTopics.getState().courses.find((c) => c.id === step.courseId);
    if (!course) throw new Error('This course no longer exists.');
    return writeNow(step.courseId, step.keys, step.label);
  },
  longRun(step) {
    resumeLongRun(step.jobId);
    return waitForLongRun(step.jobId);
  },
  stopStep(step: OvernightStep) {
    if (step.kind === 'course') cancelWriteNow();
    if (step.kind === 'longrun') pauseLongRun(step.jobId);
  },
};

/** Resolves when a Long run stops running: finished, cancelled, paused (for example by a stop) or removed. */
function waitForLongRun(jobId: string): Promise<'done' | 'paused' | 'cancelled'> {
  return new Promise((resolve) => {
    const settle = (): boolean => {
      const job = useLongRuns.getState().jobs.find((j) => j.id === jobId);
      if (!job) { resolve('cancelled'); return true; }
      if (job.status === 'running') return false;
      resolve(job.status === 'done' ? 'done' : job.status === 'cancelled' ? 'cancelled' : 'paused');
      return true;
    };
    if (settle()) return;
    const unsubscribe = useLongRuns.subscribe(() => { if (settle()) unsubscribe(); });
  });
}

/** The steps for a plan: the briefing if wanted, every course that still has levels to write, and each paused Long run. */
export function planSteps(options: { briefing: boolean; courseIds: string[]; longRunIds: string[] }): OvernightStep[] {
  const steps: OvernightStep[] = [];
  if (options.briefing) steps.push({ id: 'briefing', kind: 'briefing', label: "Today's briefing" });
  for (const courseId of options.courseIds) {
    const course = useTopics.getState().courses.find((c) => c.id === courseId);
    if (!course) continue;
    const keys = missingAll(course);
    if (keys.length) steps.push({ id: `course-${courseId}`, kind: 'course', label: `Levels of ${course.title} (${keys.length})`, courseId, keys });
  }
  for (const jobId of options.longRunIds) {
    const job = useLongRuns.getState().jobs.find((j) => j.id === jobId);
    // The label is saved with the plan, so it does not carry the job's instruction text (the job's own storage is encrypted).
    if (job) steps.push({ id: `longrun-${jobId}`, kind: 'longrun', label: 'Long run', jobId });
  }
  return steps;
}
