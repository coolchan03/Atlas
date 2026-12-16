/** Exams: the judge writes application questions, and each exam runs in three answer modes. */
import { useAppStore } from '../stores/appStore';
import { isNoAgent } from './agents';
import { useLearningStore, LearnConfig } from './store';
import { learningKnowledgeDb } from './knowledgeDb';
import { holdScreenOnly } from '../atlasTools/runtimePower';
import { KNOWLEDGE_SHARE, buildWorkingContext } from './workingContext';
import { applicationPrompt, applicationQuestions, keyFor } from './applicationQuestions';
import { approvedCards, cardNotes, loadCards } from './knowledgeCards';
import { EXAM_MODES, runExam, type Answerer, type ExamMetrics, type SecondOpinion } from './exams';
import { L, PLAYBOOK_SHARE, ask, ctl, exams, playbook, safely, status, stepBudget } from './engineShared';
import { playbookBlock, selectBullets } from './playbook';
import { research } from './engineResearch';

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
    // Memory mode also gets the playbook, read only, so the exam measures whether the kept lessons help against sources alone.
    const lessons = mode === 'memory' ? safely(() => playbookBlock(selectBullets(playbook.list(cfg.topic, { subjectId }), item.question, { budgetTokens: stepBudget(PLAYBOOK_SHARE) })), '') : '';
    const material = [sources && `SOURCES:\n${sources}`, working.text && `STORED NOTES:\n${working.text}`, lessons.trim()].filter(Boolean).join('\n\n');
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
      const counts = safely(() => learningKnowledgeDb.getReliabilitySnapshot(subjectId).counts, null);
      exams.saveResult(mode, { ...metrics, retest: only ? true : undefined, memoryMB, claimsStored: counts ? Object.values(counts).reduce((a: number, b: number) => a + b, 0) : undefined });
      results.push(metrics);
    }
    return results;
  } finally { holdScreenOnly('learning-exam', false); ctl.running = false; status('Idle'); }
}
