import { cancelWriteNow, missingAll, writeNow } from '../topics/prepare';
import { useTopics } from '../topics/store';
import { pauseLongRun, resumeLongRun } from '../longrun/service';
import { useLongRuns } from '../longrun/store';
import type { OvernightActions, OvernightStep } from './overnight';
import { limitNote, type PlanItem } from './plan';
import { useProjectStore } from '../stores/projectStore';
import { parseClock } from '../schedule/due';
import { makeVacationWords } from '../vacation/generate';
import { proposeCompactions } from './compactionProposal';
import { pauseBook, runBook, useBookRuns } from '../book/bookRun';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';

/** Removes reasoning tags a model may leave in its answer. */
export function stripThinkTags(text: string): string {
  return String(text ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
}

/** Best posting windows per platform, given to the model so it does not invent times. */
export const SOCIAL_POSTING_GUIDE: ReadonlyArray<{ platform: string; days: string; times: string }> = [
  { platform: 'Instagram', days: 'Tuesday to Thursday, and Saturday', times: '11:00-13:00 and 19:00-21:00; Saturday 10:00-12:00' },
  { platform: 'Facebook', days: 'Tuesday to Thursday, and Sunday', times: '09:00-11:00; Wednesday 13:00-15:00; Sunday 19:00-21:00' },
  { platform: 'LinkedIn', days: 'Tuesday to Thursday', times: '08:00-10:00 and 12:00-13:00' },
  { platform: 'X', days: 'Monday to Friday', times: '08:00-10:00, 12:00-13:00 and 17:00-18:00' },
  { platform: 'TikTok', days: 'Tuesday to Thursday, Friday and Sunday', times: '18:00-21:00; Friday 10:00-12:00' },
  { platform: 'Pinterest', days: 'Friday to Sunday', times: '20:00-23:00; Saturday 08:00-12:00' },
  { platform: 'YouTube Shorts', days: 'Tuesday to Thursday and Saturday', times: '14:00-16:00 and 19:00-21:00; Saturday 10:00-12:00' },
  { platform: 'Threads', days: 'Tuesday to Thursday', times: '08:00-11:00 and 19:00-21:00' },
];

/** Loads the selected local text model once, with short retries, before an overnight or scheduled model task. */
export async function prepareOvernightModel(opts: { attempts?: number; delayMs?: number } = {}): Promise<void> {
  const app = useAppStore.getState();
  try {
    const remote = require('../stores/remoteServerStore').useRemoteServerStore.getState();
    if (remote.activeServerId && remote.activeRemoteTextModelId) return;
  } catch { /* no remote server store */ }
  // No local model is selected or downloaded (for example a test with a mocked model call): nothing to preload.
  const target = app.activeModelId ?? app.lastTextModelId ?? app.downloadedModels[0]?.id;
  if (!target || !app.downloadedModels.length) return;
  const attempts = Math.max(1, opts.attempts ?? 3);
  const delayMs = Math.max(0, opts.delayMs ?? 1200);
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const { ensureTextModel } = require('../atlasTools/models') as typeof import('../atlasTools/models');
      await ensureTextModel(null);
      return;
    } catch (e) {
      last = e;
      if (attempt < attempts - 1 && delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  try {
    const { forceLoadTextModel } = require('../atlasTools/models') as typeof import('../atlasTools/models');
    await forceLoadTextModel();
    return;
  } catch (e) { last = e; }
  const message = last instanceof Error && last.message ? last.message : String(last ?? 'unknown error');
  throw new Error(`The text model could not be loaded after ${attempts} attempt${attempts === 1 ? '' : 's'}: ${message}. Open Models, load a text model, then resume the plan.`);
}

function currentModelId(): string {
  const app = useAppStore.getState();
  return app.activeModelId ?? app.loadedTextModelId ?? app.downloadedModels[0]?.id ?? '';
}

/** Keeps an answer as a normal chat without leaving the person's open chat changed. */
function keepAnswerAsChat(title: string, prompt: string, answer: string): string {
  const chat = useChatStore.getState();
  const previous = chat.activeConversationId;
  const id = chat.createConversation(currentModelId(), title.slice(0, 120));
  chat.addMessage(id, { role: 'user', content: prompt });
  chat.addMessage(id, { role: 'assistant', content: answer });
  if (previous && previous !== id) chat.setActiveConversation(previous);
  return id;
}

async function askForText(system: string, user: string): Promise<string> {
  const { askModel } = require('../study/engine') as typeof import('../study/engine');
  const answer = stripThinkTags(String(await askModel(system, user)));
  if (!answer) throw new Error('The model gave an empty answer.');
  return answer;
}

/** The next Monday on or after today, as YYYY-MM-DD, so a schedule starts on a useful day. */
export function scheduleStartDate(now = new Date()): string {
  const day = now.getDay();
  const add = (8 - day) % 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
  const mm = String(start.getMonth() + 1).padStart(2, '0');
  const dd = String(start.getDate()).padStart(2, '0');
  return `${start.getFullYear()}-${mm}-${dd}`;
}

/** Builds the instructions for a dated, multi-week social media schedule. */
export function socialScheduleRequest(step: Extract<OvernightStep, { kind: 'social' }>, today = new Date()): string {
  const weeks = Math.max(1, Math.min(12, Math.round(step.weeks ?? 4)));
  const start = step.startDate && /^\d{4}-\d{2}-\d{2}$/.test(step.startDate) ? step.startDate : scheduleStartDate(today);
  const platforms = step.platforms?.trim() || 'Instagram, Facebook, LinkedIn, X, TikTok, Pinterest, YouTube Shorts, Threads';
  const guide = SOCIAL_POSTING_GUIDE.map((g) => `- ${g.platform}: ${g.days}; best times ${g.times}`).join('\n');
  return [
    `Create a practical ${weeks}-week social media posting schedule starting ${start} (use real dates and weekdays).`,
    `Purpose: ${step.brief}`,
    `Platforms: ${platforms}`,
    `Use this researched posting-time guide and do not invent different best times:\n${guide}`,
    'For every week, give a markdown table with columns: Date, Day, Platform, Best time, Content pillar, Post idea, Caption hook, Call to action, Hashtags.',
    'Plan 3 to 5 posts per week, spread across the chosen platforms. Mix education, proof or behind-the-scenes, community or engagement, and an offer. Keep each caption hook specific and under 120 characters. Do not invent testimonials, statistics, prices or local events; mark placeholders clearly.',
    'End with a short checklist for batching, scheduling, replying to comments, and reviewing results.',
  ].join('\n\n');
}

/** The lesson-making, briefing and Long run functions the app already uses, driven one step at a time. */
export const overnightActions: OvernightActions = {
  prepare: () => prepareOvernightModel(),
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
  async prompt(step) {
    const system = 'You are Shelly, doing an overnight task for the user on their phone. Do the task directly in plain text. Do not include your reasoning or thinking tags.';
    const request = `Task: ${step.name}\n\n${step.instructions}`;
    const answer = await askForText(system, request);
    const title = `${step.name} - ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    keepAnswerAsChat(title, step.instructions, answer);
    return `Done. The answer is saved in the chat "${title}".`;
  },
  async chat(step) {
    const conversation = useChatStore.getState().conversations.find((c) => c.id === step.conversationId);
    if (!conversation) throw new Error('The chat to continue no longer exists.');
    if (!step.instruction.trim()) throw new Error('Say what the AI should add to the chat.');
    const recent = conversation.messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-16)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content ?? '').replace(/\s+/g, ' ').slice(0, 1200)}`)
      .join('\n');
    const system = 'You are Shelly continuing an existing chat. Use the conversation so far as context. Follow the latest instruction directly in plain text. Do not include reasoning or thinking tags.';
    const answer = await askForText(system, `Chat title: ${conversation.title}\n\nConversation so far:\n${recent || '(no messages yet)'}\n\nNext instruction: ${step.instruction}`);
    const chat = useChatStore.getState();
    chat.addMessage(step.conversationId, { role: 'user', content: step.instruction.trim() });
    chat.addMessage(step.conversationId, { role: 'assistant', content: answer });
    return `Continued "${conversation.title}" in the chat.`;
  },
  async social(step) {
    const system = 'You are a practical social media marketing planner. Use the supplied posting-time guide, make the calendar specific, honest and ready to schedule. Output markdown only. Do not include reasoning or thinking tags.';
    const text = await askForText(system, socialScheduleRequest(step));
    const document = `# ${step.name}\n\n${text}`;
    let projectId = step.projectId;
    if (projectId) {
      const exists = useProjectStore.getState().projects.some((p) => p.id === projectId);
      if (!exists) projectId = undefined;
    }
    if (projectId) {
      const { ragService } = require('../services/rag') as typeof import('../services/rag');
      await ragService.saveProjectNote({ projectId, name: step.name, text: document, mode: 'replace' });
      return `Social schedule saved in the project document "${step.name}".`;
    }
    const title = `${step.name} - ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    keepAnswerAsChat(title, `Create a social media schedule: ${step.brief}`, document);
    return `Social schedule saved in the chat "${title}".`;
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
  return items.flatMap((item, index) => {
    const step = stepFor(item, index);
    return step ? [step] : [];
  });
}

// eslint-disable-next-line complexity -- one builder for each plan step kind.
function stepFor(item: PlanItem, index: number): OvernightStep | null {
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
    case 'prompt':
      return { id: `prompt-${index}-${item.name}`, kind: 'prompt', label: `AI task: ${item.name}`, name: item.name, instructions: item.instructions };
    case 'chat': {
      const chat = useChatStore.getState().conversations.find((c) => c.id === item.conversationId);
      return { id: `chat-${index}-${item.conversationId}`, kind: 'chat', label: `Continue chat: ${chat?.title ?? 'chat no longer exists'}`, conversationId: item.conversationId, instruction: item.instruction };
    }
    case 'social':
      return {
        id: `social-${index}-${item.name}`, kind: 'social', label: `Social media schedule: ${item.name}`, name: item.name, brief: item.brief,
        ...(item.platforms ? { platforms: item.platforms } : {}), ...(item.weeks ? { weeks: item.weeks } : {}),
        ...(item.startDate ? { startDate: item.startDate } : {}), ...(item.project ? { projectId: item.project } : {}),
      };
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
