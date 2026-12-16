/** Practice: answers due concepts from stored notes only and grades them against what was stored. */
import { Agent } from '../stores/agentStore';
import { newItem, LearnConfig } from './store';
import { learningKnowledgeDb } from './knowledgeDb';
import { type DueConcept } from './masteryStore';
import { recallScore } from './claimText';
import { KNOWLEDGE_SHARE, buildWorkingContext } from './workingContext';
import { cardNotes, loadCards } from './knowledgeCards';
import { batchStruggled, diagnoseMiss, isStruggling, nextNotesBoost, restudyQuestion, restudyQuestionFor, REST_DAYS } from './struggle';
import { L, ask, ctl, mastery, memory, safely, status, stepBudget } from './engineShared';

/** The share of the context a practice step gives stored notes after a batch that mostly failed (widened by `boost`, never past half the context). */
export const boostedShare = (boost: number): number => Math.min(0.5, KNOWLEDGE_SHARE * boost);

/**
 * Practice: concepts due for review are answered again from what is stored, and graded by comparing the answer with the
 * stored claims, never by a model. It measures whether the knowledge can be found and used, and schedules the next review.
 */
export const notesBoost = new Map<string, number>(); // per subject: widened after a practice batch mostly failed, back to 1 after a clean one (struggle.ts)

export async function practiceDue(agent: Agent, cfg: LearnConfig, due: DueConcept[]): Promise<void> {
  let recalled = 0;
  const outcomes: Array<'correct' | 'partial' | 'wrong'> = [];
  for (const c of due) {
    if (ctl.stopRequested) return;
    // Missed again and again: stop testing it, rest it for a few days and study it again in simple terms instead.
    if (isStruggling(c)) {
      safely(() => mastery.rest(c.id, REST_DAYS), undefined);
      const restudy = restudyQuestion(c.question);
      if (!L().get(agent.id).bank.some((b) => b.q === restudy)) L().addItems(agent.id, [newItem(restudy, L().get(agent.id).round, 'approved')]);
      L().log({ agentId: agent.id, kind: 'info', title: 'Stopped testing a question it keeps missing', body: `"${c.question.slice(0, 120)}" was missed ${c.attempts} times. It is rested for ${REST_DAYS} days and studied again in simple terms instead.` });
      continue;
    }
    status(`Practicing from memory: ${c.question.slice(0, 60)}…`);
    const stored = safely(() => learningKnowledgeDb.claimsForQuestion(c.question, agent.id), []);
    // Only the stored notes that bear on this question, from the claims and the reviewed findings, within a small budget (see workingContext.ts).
    const cards = await loadCards(c.topic, agent.id).catch(() => []);
    const notes = buildWorkingContext({ question: c.question, topic: c.topic, notes: cardNotes(cards), budgetTokens: stepBudget(boostedShare(notesBoost.get(agent.id) ?? 1)) }).text.split('\n').filter(Boolean);
    let outcome: 'correct' | 'partial' | 'wrong' = 'partial'; // nothing stored to test against: leave it for later
    if (stored.length) {
      const answer = notes.length ? await ask('You answer only from the notes you are given. If they do not answer the question, say so.', `NOTES:\n${notes.join('\n')}\n\nQUESTION: ${c.question}\nAnswer in 2 to 4 plain sentences.`, 'learner') : '';
      const score = recallScore(answer, stored);
      outcome = score >= 0.7 ? 'correct' : score >= 0.4 ? 'partial' : 'wrong';
      if (outcome === 'wrong') {
        // Why it was missed, in words, and a study question aimed at that and explained a different way each time (not the same generic one again).
        const why = diagnoseMiss(answer, stored);
        const focused = restudyQuestionFor(c.question, why, c.attempts + 1);
        if (!L().get(agent.id).bank.some((b) => b.q === focused)) L().addItems(agent.id, [newItem(focused, L().get(agent.id).round, 'approved')]);
        L().log({ agentId: agent.id, kind: 'info', title: 'Why an answer was missed', body: `"${c.question.slice(0, 100)}": ${why.map((d) => d.detail).join('; ')}. It is studied again with that in mind.` });
        safely(() => memory.recordExperience({ subjectId: agent.id, topic: cfg.topic, attempt: `Recall: ${c.question}`, outcome: 'wrong', correction: `${stored.join(' ')} (Mistake: ${why[0].detail}.)` }), undefined);
      }
    }
    if (outcome === 'correct') recalled += 1;
    outcomes.push(outcome);
    safely(() => mastery.record(agent.id, c, outcome), undefined);
  }
  const before = notesBoost.get(agent.id) ?? 1;
  const after = nextNotesBoost(before, outcomes);
  notesBoost.set(agent.id, after);
  // Said only when the budget really grows (it is capped on a phone with plenty of memory).
  if (batchStruggled(outcomes) && stepBudget(boostedShare(after)) > stepBudget(boostedShare(before))) L().log({ agentId: agent.id, kind: 'info', title: 'Most practice answers were wrong', body: 'The learner is given more of the stored notes for the next practice.' });
  L().log({ agentId: agent.id, kind: 'info', title: `Practice: ${recalled} of ${due.length} recalled`, body: 'Graded by comparing each answer with what was stored, not by the model.' });
}
