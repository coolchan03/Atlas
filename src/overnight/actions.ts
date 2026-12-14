import { cancelWriteNow, missingAll, writeNow } from '../topics/prepare';
import { useTopics } from '../topics/store';
import { pauseLongRun, resumeLongRun } from '../longrun/service';
import { useLongRuns } from '../longrun/store';
import type { OvernightActions, OvernightStep } from './overnight';
import { limitNote, type PlanItem } from './plan';
import { parseClock } from '../schedule/due';
import { makeVacationWords } from '../vacation/generate';
import { proposeCompactions } from './compactionProposal';
import { pauseBook, runBook, useBookRuns } from '../book/bookRun';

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
  summaries(step) {
    return summariseProject(step.projectId);
  },
  book(step) {
    return runBook(step.runId) as Promise<'done' | 'paused' | 'failed'>;
  },
  vacation(step) {
    return makeVacationWords(step.language);
  },
  async miniapp(step) {
    const { buildMiniApp } = require('../miniapp/miniApp') as typeof import('../miniapp/miniApp');
    const note = await buildMiniApp(step.name, step.brief);
    if (/^(Say what|The model did not)/.test(note)) throw new Error(note);
    (require('../miniapp/miniAppResults') as typeof import('../miniapp/miniAppResults')).recordBuild(step.name, note);
    return note;
  },
  async code(step) {
    const { runOvernightCoding } = require('../coding/overnightCoding') as typeof import('../coding/overnightCoding');
    return runOvernightCoding(step.task);
  },
  compact() {
    return Promise.resolve(proposeCompactions());
  },
  stopStep(step: OvernightStep) {
    if (step.kind === 'course') cancelWriteNow();
    if (step.kind === 'longrun') pauseLongRun(step.jobId);
    if (step.kind === 'book') pauseBook(step.runId);
    if (step.kind === 'summaries' && summaryJob) pauseLongRun(summaryJob);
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

/** The steps for an ordered plan. Each item becomes one step, keeping its limit and start time; a course with nothing left to write is left out. */
export function planSteps(items: PlanItem[]): OvernightStep[] {
  return items.flatMap((item) => {
    const step = stepFor(item);
    return step ? [step] : [];
  });
}

function stepFor(item: PlanItem): OvernightStep | null {
  switch (item.kind) {
    case 'briefing': {
      const notBefore = item.notBefore ? parseClock(item.notBefore) ?? undefined : undefined;
      return { id: 'briefing', kind: 'briefing', label: "Today's briefing", notBefore };
    }
    case 'course': {
      const course = useTopics.getState().courses.find((c) => c.id === item.courseId);
      if (!course) return null;
      const keys = missingAll(course);
      if (!keys.length) return null;
      return { id: `course-${item.courseId}`, kind: 'course', label: `Levels of ${course.title} (${Math.min(keys.length, item.limit?.count ?? keys.length)} of ${keys.length})`, courseId: item.courseId, keys, limit: item.limit };
    }
    case 'longrun': {
      // The label is saved with the plan, so it does not carry the job's instruction text (the job's own storage is encrypted).
      const job = useLongRuns.getState().jobs.find((j) => j.id === item.jobId);
      if (!job) return null;
      return { id: `longrun-${item.jobId}`, kind: 'longrun', label: `Long run${limitNote(item.limit)}`, jobId: item.jobId, limit: item.limit };
    }
    case 'summaries':
      return { id: `summaries-${item.projectId}`, kind: 'summaries', label: `Document summaries${limitNote(item.limit)}`, projectId: item.projectId, limit: item.limit };
    case 'book': {
      const run = useBookRuns.getState().runs.find((r) => r.id === item.runId);
      if (!run || run.status === 'done') return null;
      return { id: `book-${item.runId}`, kind: 'book', label: `Book: ${run.title}${limitNote(item.limit)}`, runId: item.runId, limit: item.limit };
    }
    case 'vacation':
      return { id: `vacation-${item.language}`, kind: 'vacation', label: `Trip words: ${item.language}`, language: item.language };
    case 'code':
      return { id: `code-${item.task.slice(0, 40)}`, kind: 'code', label: `Coding: ${item.task.slice(0, 60)}`, task: item.task };
    case 'miniapp':
      return { id: `miniapp-${item.name}`, kind: 'miniapp', label: `Mini-app: ${item.name}`, name: item.name, brief: item.brief };
    case 'compact':
      return { id: 'compact-chats', kind: 'compact', label: 'Suggest chats to compact' };
  }
}

/** The Long run started for the summaries step, so a stop can pause it. */
let summaryJob: string | undefined;

/** Summarises every document of a project as one Long run, and waits for it. */
export async function summariseProject(projectId: string): Promise<'done' | 'paused' | 'cancelled'> {
  const { projectDocuments, startLongRun } = require('../longrun/service') as typeof import('../longrun/service');
  const docs = await projectDocuments(projectId);
  if (!docs.length) throw new Error('This project has no documents to summarise.');
  const { jobId } = await startLongRun('Summarise each document: its main points, key dates and figures, and anything a reader must act on.', docs);
  summaryJob = jobId;
  try { return await waitForLongRun(jobId); } finally { summaryJob = undefined; }
}

/** Saves the briefing audio and the study guide of each chosen course, one after another, through the share sheet. */
export async function saveCommutePack(courseIds: string[]): Promise<void> {
  const { todaysBrief } = require('../atlasTools/dailyBrief') as typeof import('../atlasTools/dailyBrief');
  const { saveBriefingAudio } = require('../atlasTools/briefAudio') as typeof import('../atlasTools/briefAudio');
  const { shareItem } = require('../utils/shareItem') as typeof import('../utils/shareItem');
  const { saveStudyGuide } = require('../topics/courseFiles') as typeof import('../topics/courseFiles');
  const brief = todaysBrief();
  if (brief) {
    const audio = await saveBriefingAudio(brief);
    await shareItem({ title: "Today's briefing", file: audio.path });
  }
  for (const id of courseIds) {
    const course = useTopics.getState().courses.find((c) => c.id === id);
    if (course) await saveStudyGuide(course);
  }
}
