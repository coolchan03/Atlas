/**
 * Atlas learning mode: a research cycle that runs entirely on the phone with the loaded model(s).
 *
 *  1. Question bank  - the Learner turns the task into a bank of study questions.
 *                      The Judge approves each one or rejects it (off-topic, vague, unsafe, duplicate).
 *                      The Learner may fight a rejection once (argue or rewrite); the Judge rules again.
 *  2. Study          - the Learner works through the approved questions, researching the project's
 *                      documents (and optionally the offline library / web), and writes a simple report.
 *                      Every N reports the Judge checks that each report makes logical sense and follows
 *                      from its sources. Failed reports go back for one redo with the Judge's feedback.
 *  3. Manager        - every M judge turns the Manager reviews the Learner AND the Judge against the
 *                      original task: are they on track? It can drop off-task questions, add missing ones,
 *                      steer the Learner, correct the Judge, and keep the agent's lesson list short.
 *
 * Nothing is fine-tuned: model weights never change. What the agent keeps (keep mode) is its lesson list
 * (added to its instructions) and the judge-approved answers (saved into the project's knowledge base).
 * In session mode nothing changes until you tap "Keep what it learned".
 */
import { useAppStore } from '../stores/appStore';
import { isNoAgent, learningAgent, setLessons } from './agents';
import { useLearningStore, newItem, LearnConfig } from './store';
import { ensureTextModel } from '../atlasTools/models';
import { learningKnowledgeDb } from './knowledgeDb';
import { planStep, resolveQuestion } from './cycleRules';
import { conflictReason, isStandaloneClaim } from './claimText';
import { holdBackgroundWork, holdScreenOnly, refreshPower } from '../atlasTools/runtimePower';
import { KNOWLEDGE_SHARE, budgetFor, buildWorkingContext } from './workingContext';
import { applicationPrompt, applicationQuestions, keyFor } from './applicationQuestions';
import { approvedCards, cardNotes, loadCards } from './knowledgeCards';
import { progressSections, type ProgressSection } from './progressSummary';
import { EXAM_MODES, runExam, type Answerer, type ExamMetrics, type SecondOpinion } from './exams';
import { L, ask, ctl, exams, mastery, modelContextTokens, safely, sleep, status, stepBudget, underPressure } from './engineShared';
import { research } from './engineResearch';
import { buildBank, degradedTold, saveNote, writeReport } from './engineLearner';
import { judgeReports } from './engineJudge';
import { notesBoost, practiceDue } from './enginePractice';
import { managerReview } from './engineManager';
export { isLearning } from './engineShared';
export { onLearningStatus } from './engineShared';
export { exams } from './engineShared';

/** The four separate parts of progress for one agent, from the stored claims, practice records and exam history (see progressSummary.ts). */
export function learningProgress(agentId: string): ProgressSection[] {
  return progressSections({
    claims: safely(() => { const c = learningKnowledgeDb.getReliabilitySnapshot().counts; return { verified: c.verified, candidate: c.candidate, disputed: c.disputed }; }, { verified: 0, candidate: 0, disputed: 0 }),
    openConflicts: safely(() => learningKnowledgeDb.openContradictions(100).length, 0),
    practice: safely(() => mastery.summary(agentId), { tracked: 0, due: 0, mastered: 0, averageStrength: 0 }),
    exams: safely(() => exams.history(40), []),
  });
}

/** What a step can hold right now, for the screen: the model's context, the room for stored knowledge, and whether the phone is saving power. */
export function learningLoad(): { contextTokens: number; knowledgeTokens: number; pressure: boolean } {
  const contextTokens = modelContextTokens();
  return { contextTokens, knowledgeTokens: budgetFor(contextTokens, KNOWLEDGE_SHARE, underPressure()), pressure: underPressure() };
}

// ------------------------------------------------------------------ exams
export const EXAM_SYSTEM = 'You answer exam questions. Answer directly with the specific facts, numbers and terms the question asks for, in 2 to 4 plain sentences. If the question lists choices, answer with the full text of the correct choice, not just its letter. Never refuse: if you are unsure, give your best answer and say you are unsure.';

/** The Judge's second opinion on an answer the word matching did not pass: are the key facts there, in other words? */
export const judgeSecondOpinion: SecondOpinion = async (item, answer) => {
  const facts = item.expected.facts.map((alts) => `- ${alts[0]}`).join('\n');
  const reply = await ask('You compare an answer with the facts it should contain. The answer may use different words. Reply with one word only: YES if every fact is there, PARTLY if some are, NO if none are or the answer says something contrary.', `QUESTION: ${item.question}\n\nFACTS THE ANSWER SHOULD CONTAIN:\n${facts}\n\nANSWER (between the lines):\n---\n${answer}\n---`, 'judge');
  const word = /^\W*(yes|partly|no)\b/i.exec(reply.replace(/<think>[\s\S]*?<\/think>/gi, ''))?.[1]?.toLowerCase(); // the first word is the verdict
  return word === 'yes' || word === 'partly' || word === 'no' ? word : null;
};

/** Answers an exam question in one mode: the model alone, with searched sources, or with sources and the notes stored so far. */
export function examAnswerer(cfg: LearnConfig, subjectId?: string): Answerer {
  return async (item, mode) => {
    if (mode === 'baseline') return { text: await ask(EXAM_SYSTEM, `QUESTION: ${item.question}`, 'learner'), sourceCount: 0 };
    const { text: sources, list } = await research(cfg, item.question);
    // Only reviewed and approved knowledge (from both the claims ledger and the reviewed findings), and only cards that have a source on file.
    const known = mode === 'memory' ? approvedCards(await loadCards(cfg.topic, subjectId && !isNoAgent(subjectId) ? subjectId : undefined)) : [];
    // Only the approved notes that bear on this question, within a small budget, from this subject's topic; dropped after the answer.
    const working = buildWorkingContext({ question: item.question, topic: cfg.topic, notes: cardNotes(known, true), budgetTokens: stepBudget(KNOWLEDGE_SHARE) });
    const notes = working.usedNotes;
    const material = [sources && `SOURCES:\n${sources}`, working.text && `STORED NOTES:\n${working.text}`].filter(Boolean).join('\n\n');
    const text = await ask(`${EXAM_SYSTEM} Use only the material given and cite sources like [1].`, `${material || 'No material found.'}\n\nQUESTION: ${item.question}`, 'learner');
    return { text, sourceCount: list.length, passages: list.map((source) => String((source as { passage?: string }).passage ?? '')), memoryCount: mode === 'memory' ? notes.length : undefined };
  };
}

/**
 * The Judge writes application questions from what the subject has learned (verified claims first) and saves them as exam items with
 * their hidden answer keys. Returns how many were added and how many were dropped as too familiar or repeated.
 */
export async function judgeWritesQuestions(subjectId: string, onStatus: (message: string) => void): Promise<{ added: number; familiar: number; repeats: number }> {
  const cfg = useLearningStore.getState().getConfig(subjectId);
  const topic = cfg.topic.trim();
  if (!topic) throw new Error('Give this subject a topic first.');
  const known = learningKnowledgeDb.knownClaims(topic, 40, subjectId)
    .sort((a, b) => Number(b.status === 'verified') - Number(a.status === 'verified')).slice(0, 8).map((k) => k.text);
  if (known.length < 2) throw new Error('Nothing has been learned yet to write questions from. Let the learner study first.');
  if (ctl.running) throw new Error('Learning is running. Stop it first, then ask the Judge for questions.');
  ctl.running = true; // one model call at a time: learning, an exam or this cannot start while it runs
  ctl.stopRequested = false;
  ctl.baseModel = useAppStore.getState().activeModelId || '';
  ctl.roleModels = { learner: cfg.learnerModelId || ctl.baseModel, judge: cfg.judgeModelId || ctl.baseModel, manager: cfg.managerModelId || ctl.baseModel };
  holdScreenOnly('learning-exam', true);
  try {
    onStatus('The Judge is writing application questions…');
    const p = applicationPrompt(topic, known);
    const reply = await ask(p.system, p.user, 'judge');
    const { kept, familiar, repeats } = applicationQuestions(reply, known, exams.items(subjectId).map((i) => i.question));
    kept.forEach((q) => exams.addItem({ subjectId, topic: q.topic ?? topic, question: q.question, expected: keyFor(q) }));
    return { added: kept.length, familiar, repeats };
  } finally { holdScreenOnly('learning-exam', false); ctl.running = false; status('Idle'); }
}

/** Runs a subject's exam in all three modes, saves each result, and returns them. Not while learning is running. */
export async function runExamNow(subjectId: string, onStatus: (message: string) => void, only?: string[]): Promise<ExamMetrics[]> {
  if (ctl.running) throw new Error('Learning is running. Stop it first, then run the exam.');
  const items = exams.items(subjectId).filter((i) => !only || only.includes(i.id));
  if (!items.length) throw new Error(only ? 'No question is due for a retest.' : 'Add at least one exam question first.');
  const cfg = L().getConfig(subjectId);
  ctl.running = true;
  ctl.stopRequested = false;
  ctl.baseModel = useAppStore.getState().activeModelId || '';
  ctl.roleModels = { learner: cfg.learnerModelId || ctl.baseModel, judge: cfg.judgeModelId || ctl.baseModel, manager: cfg.managerModelId || ctl.baseModel };
  holdScreenOnly('learning-exam', true); // the phone must not sleep during the exam
  try {
    const results: ExamMetrics[] = [];
    for (const mode of EXAM_MODES) {
      onStatus(`Exam: ${mode}…`);
      const metrics = await runExam({ items, mode, answer: examAnswerer(cfg, subjectId), previousFailures: exams.lastFailures(mode), judge: judgeSecondOpinion, model: ctl.roleModels.learner, judgeModel: ctl.roleModels.judge });
      const memoryMB = (await require('../services/hardware').hardwareService.getProcessMemory?.().catch(() => null))?.footprintMB;
      const counts = safely(() => learningKnowledgeDb.getReliabilitySnapshot().counts, null);
      exams.saveResult(mode, { ...metrics, retest: only ? true : undefined, memoryMB, claimsStored: counts ? Object.values(counts).reduce((a: number, b: number) => a + b, 0) : undefined });
      results.push(metrics);
    }
    return results;
  } finally { holdScreenOnly('learning-exam', false); ctl.running = false; status('Idle'); }
}

// ------------------------------------------------------------------ loop
let awakeTimer: ReturnType<typeof setInterval> | null = null;
export async function startLearning(agentId: string): Promise<void> {
  notesBoost.clear();
  degradedTold.clear(); // a new run tells again if the documents still cannot be searched properly
  if (ctl.running) return;
  ctl.running = true;
  // The phone must not sleep while it learns, even after leaving this screen (unless turned off on the Teach screen). The setting is
  // read again every few seconds, which also puts the screen-on flag back if Android dropped it.
  const apply = () => {
    holdBackgroundWork('learning', true); // keeps learning going even if the screen does go off
    holdScreenOnly('learning', L().getConfig(agentId).keepAwake !== false);
  };
  apply();
  awakeTimer = setInterval(() => { apply(); refreshPower(); }, 15000);
  ctl.stopRequested = false;
  ctl.baseModel = useAppStore.getState().activeModelId || '';
  const interrupted = L().get(agentId).checkpoint;
  L().log({
    agentId, kind: 'info', title: interrupted ? 'Learning resumed after an interruption' : 'Learning started',
    body: interrupted ? `It stopped unexpectedly while doing: ${interrupted.step}. Reports, questions and knowledge saved so far are kept.` : '',
  });
  // One-way, additive archive. Old judge-passed reports do NOT become verified.
  try { for (const r of L().get(agentId).reportLog ?? []) learningKnowledgeDb.archiveReport(agentId, r); }
  catch (e) { L().log({ agentId, kind: 'error', title: 'Report archive unavailable', body: String(e) }); }
  // Conflicts stored by the older, noisier check (the same rule in different years, loosely alike sentences) are re-checked first:
  // otherwise each one still turns into a "Two claims disagree" study question ahead of everything else.
  const cleared = safely(() => learningKnowledgeDb.dismissStaleContradictions((a, b) => isStandaloneClaim(a) && isStandaloneClaim(b) && !!conflictReason(a, b)), []);
  if (cleared.length) {
    const gone = (q: string) => cleared.some((c) => q.includes(`A: "${c.a}"`) && q.includes(`B: "${c.b}"`));
    L().patch(agentId, { bank: L().get(agentId).bank.filter((it) => !(it.kind === 'resolve' && (it.status === 'pending' || it.status === 'approved') && gone(it.q))) });
    L().log({ agentId, kind: 'info', title: `Cleared ${cleared.length} conflict${cleared.length === 1 ? '' : 's'} that were not real`, body: 'They were claims for different years, or only loosely alike. Real conflicts, with the same wording and a different figure, are kept.' });
  }
  let problems = 0;
  const startedRound = L().get(agentId).round;
  let workedThisRun = false;
  try {
    while (!ctl.stopRequested) {
      const agent = learningAgent(agentId);
      const cfg = L().getConfig(agentId);
      ctl.roleModels = { learner: cfg.learnerModelId || ctl.baseModel, judge: cfg.judgeModelId || ctl.baseModel, manager: cfg.managerModelId || ctl.baseModel };
      if (!agent) throw new Error('Agent not found');
      if (!cfg.topic.trim()) throw new Error('Set a task first');
      try {
        const st = L().get(agentId);
        const step = planStep({
          bank: st.bank, pendingItemIds: st.pendingReports.map((p) => p.itemId),
          unaskedConflicts: safely(() => learningKnowledgeDb.openContradictions(5, true), []), due: safely(() => mastery.due(agentId), []),
        });
        L().patch(agentId, { checkpoint: { step: step.type, at: Date.now() } });
        if (step.type === 'resolve') {
          // Two claims disagree: make a study question about it, ahead of everything else.
          const q = newItem(resolveQuestion(step.conflict), st.round, 'approved');
          L().patch(agentId, { bank: [{ ...q, kind: 'resolve' as const }, ...st.bank] });
          safely(() => learningKnowledgeDb.markContradictionAsked(step.conflict.id), undefined);
          L().log({ agentId, kind: 'info', title: 'Two claims disagree', body: step.conflict.reason });
          continue;
        }
        if (step.type === 'practice') { await practiceDue(agent, cfg, step.concepts); continue; }
        const next = step.type === 'study' ? step.item : undefined;
        if (!next) {
          if (st.pendingReports.length) { await judgeReports(agent, cfg); continue; }
          const rounds = st.round;
          if (rounds > 0 && (rounds > startedRound || workedThisRun) && (cfg.mode === 'session' || !cfg.continuous)) {
            L().log({ agentId, kind: 'info', title: 'Question bank finished', body: cfg.mode === 'session' ? 'Practice session done. Tap "Keep what it learned" to give the lessons and answers to the agent, or start again for another round.' : 'All questions are done. Start again for a new round.' });
            if (st.judgesSinceManager > 0 || st.pendingFindings.length) await managerReview(agent, cfg);
            ctl.stopRequested = true;
            break;
          }
          await buildBank(agent, cfg);
          continue;
        }
        await writeReport(agent, cfg, next);
        workedThisRun = true;
        if (ctl.stopRequested) break;
        const st2 = L().get(agentId);
        const noMoreQuestions = !st2.bank.some((b) => b.status === 'approved' && !st2.pendingReports.some((p) => p.itemId === b.id));
        const askedNow = next.kind === 'asked';
        if (st2.reportsSinceJudge >= Math.max(1, cfg.reportsPerJudge) || noMoreQuestions || askedNow) {
          await judgeReports(learningAgent(agentId)!, cfg);
          if ((askedNow || L().get(agentId).judgesSinceManager >= Math.max(1, cfg.judgesPerManager)) && !ctl.stopRequested) {
            await managerReview(learningAgent(agentId)!, cfg);
          }
        }
        problems = 0;
      } catch (e: any) {
        if (String(e?.message) === 'stopped') break;
        L().log({ agentId, kind: 'error', title: 'Problem', body: String(e?.message || e) });
        if (/No model|could not be loaded|Set a task|not found/.test(String(e?.message)) || ++problems >= 4) break;
        status('Pausing after a problem…');
        await sleep(5000);
      }
    }
  } finally {
    ctl.running = false;
    if (awakeTimer) { clearInterval(awakeTimer); awakeTimer = null; }
    holdBackgroundWork('learning', false);
    holdScreenOnly('learning', false);
    ctl.stopRequested = false;
    L().patch(agentId, { checkpoint: undefined });
    L().log({ agentId, kind: 'info', title: 'Learning stopped', body: '' });
    // Put back the user's model only if learning itself swapped to a role model.
    const loaded = useAppStore.getState().loadedTextModelId;
    if (ctl.baseModel && loaded !== ctl.baseModel && [ctl.roleModels.learner, ctl.roleModels.judge, ctl.roleModels.manager].includes(loaded || '')) ensureTextModel(ctl.baseModel).catch(() => undefined);
    status('Stopped');
  }
}

/** Mark the current bank as finished so the next start makes a fresh round (and wakes a stopped loop). */
export function newRound(agentId: string): void {
  const st = L().get(agentId);
  L().patch(agentId, { bank: st.bank.map((b) => (b.status === 'approved' || b.status === 'pending' ? { ...b, status: 'dropped' as const, reason: 'New round started' } : b)), pendingReports: [] });
}

export function stopLearning(): void {
  if (!ctl.running) return;
  ctl.stopRequested = true;
  status('Stopping after this step…');
}

/** Run the manager now. */
export async function auditNow(agentId: string): Promise<void> {
  const agent = learningAgent(agentId);
  const cfg = L().getConfig(agentId);
  if (!agent || ctl.running) return;
  ctl.running = true;
  ctl.baseModel = useAppStore.getState().activeModelId || '';
  ctl.roleModels = { learner: cfg.learnerModelId || ctl.baseModel, judge: cfg.judgeModelId || ctl.baseModel, manager: cfg.managerModelId || ctl.baseModel };
  try { await managerReview(agent, cfg); } catch (e: any) { L().log({ agentId, kind: 'error', title: 'Problem', body: String(e?.message || e) }); } finally { ctl.running = false; status('Idle'); }
}

/** What a practice session proposes to keep: its lessons (one per line, repeats gone) and the answers the Judge checked. Nothing here is saved yet. */
export interface SessionProposal { lessons: string[]; answers: Array<{ index: number; q: string; answer: string }> }

export function sessionProposal(agentId: string): SessionProposal {
  const st = L().get(agentId);
  const lessons = [...new Set((st.sessionLessons ?? '').split('\n').map((l) => l.trim()).filter(Boolean))];
  const answers = (st.notes ?? []).slice(0, 60).map((n, index) => ({ index, q: n.q, answer: n.answer }));
  return { lessons, answers };
}

/**
 * Session mode: keep what the PERSON approved from the session. A practice session proposes lessons and Judge-checked answers; the Judge is
 * often the same small model that wrote them, so none of it becomes trusted memory on its own. The person reviews the proposal
 * (sessionProposal) and passes what they approve: those lessons join the agent's lessons, and those answers are saved to the project's
 * knowledge base, where later sessions and conversations find them. What was not approved stays proposed; nothing is dropped silently.
 * With no approval passed, nothing is kept and the proposal is left for review.
 */
export async function keepSession(agentId: string, approved?: { lessons?: string[]; answers?: number[] }): Promise<string> {
  const agent = learningAgent(agentId);
  const cfg = L().getConfig(agentId);
  if (!agent) return 'Agent not found';
  const proposal = sessionProposal(agentId);
  if (!proposal.lessons.length && !proposal.answers.length) return 'This session has proposed nothing to keep yet.';
  if (!approved || (!approved.lessons?.length && !approved.answers?.length)) {
    return `The proposed lessons and answers are preserved for review (${proposal.lessons.length} lessons, ${proposal.answers.length} answers). Choose what to keep.`;
  }
  const chosenLessons = proposal.lessons.filter((l) => approved.lessons?.includes(l)); // only what the session actually proposed
  const chosenAnswers = proposal.answers.filter((a) => approved.answers?.includes(a.index));
  let lessonsKept = 0;
  if (chosenLessons.length) {
    const merged = [...new Set([...(agent.lessons ?? '').split('\n').map((l) => l.trim()).filter(Boolean), ...chosenLessons])].slice(-16);
    setLessons(agentId, merged.join('\n'));
    lessonsKept = chosenLessons.length;
  }
  // An answer can only be kept in a project's knowledge base. Without a project it stays proposed rather than being thrown away.
  let answersKept = 0;
  const keptIndexes = new Set<number>();
  if (cfg.projectId) {
    for (const a of chosenAnswers) { await saveNote(agent, { ...cfg, mode: 'keep' }, { q: a.q, answer: a.answer }); keptIndexes.add(a.index); answersKept++; }
  }
  const after = L().get(agentId);
  const keptLessonSet = new Set(chosenLessons);
  L().patch(agentId, {
    sessionLessons: (after.sessionLessons ?? '').split('\n').filter((l) => !keptLessonSet.has(l.trim())).join('\n'),
    notes: (after.notes ?? []).filter((_, i) => !keptIndexes.has(i)),
  });
  const waiting = chosenAnswers.length - answersKept;
  return `Kept ${lessonsKept} lesson${lessonsKept === 1 ? '' : 's'}${cfg.projectId ? ' and '.concat(String(answersKept), ' answer', String(answersKept === 1 ? '' : 's'), ' (saved to the project\'s knowledge base)') : ''}.${waiting > 0 ? ' '.concat(String(waiting), ' approved answer', String(waiting === 1 ? ' needs' : 's need'), ' a project to be saved in, so ', String(waiting === 1 ? 'it was' : 'they were'), ' left proposed.') : ''}`;
}

/** Throws away what a session proposed, when the person decides none of it is worth keeping. */
export function discardSession(agentId: string): void {
  L().patch(agentId, { sessionLessons: '', notes: [] });
}
