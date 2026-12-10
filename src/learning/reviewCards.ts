/**
 * Review cards from a reading. Each sentence becomes a cloze card (its longest word is blanked), and grading a
 * card goes through MasteryStore, so the existing spacing rules decide when it comes back.
 */
import type { MasteryStore, Outcome } from './masteryStore';

export interface ReviewCard { question: string; answer: string; topic: string }

/** One cloze card per sentence of at least six words. Pure. */
export function cardsFromReading(text: string, topic: string, max = 20): ReviewCard[] {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 6);
  const cards: ReviewCard[] = [];
  for (const sentence of sentences) {
    if (cards.length >= max) break;
    const words = sentence.match(/[\p{L}\p{N}]{4,}/gu) ?? [];
    if (!words.length) continue;
    const answer = words.reduce((longest, word) => (word.length > longest.length ? word : longest));
    cards.push({ question: sentence.replace(answer, '_____'), answer, topic });
  }
  return cards;
}

/** Records the grade for the card. The next review time comes from MasteryStore. */
export function gradeCard(store: MasteryStore, grade: { subjectId: string; card: ReviewCard; outcome: Outcome }): void {
  store.record(grade.subjectId, grade.card, grade.outcome);
}
