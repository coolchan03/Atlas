/**
 * The points for a language lesson's deck: each distinct word or phrase the lesson drilled, as "target = English". Pure, so the
 * deck is the same builder the CPA topics use.
 */
import type { TopicInput } from '../presentations/topicDeck';
import type { Exercise, Item } from './lessons';

export function lessonTopicInput(title: string, exercises: Exercise[] = []): TopicInput {
  const items: Item[] = exercises.flatMap((ex) => ('pairs' in ex ? ex.pairs : 'item' in ex ? [ex.item] : []));
  const seen = new Set<string>();
  const points = items
    .filter((it) => it.en && it.t)
    .filter((it) => { const key = `${it.en}|${it.t}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .map((it) => ({ text: `${it.t} = ${it.en}` }));
  return { title, points };
}

/** Where a lesson's review cards are kept, so practising the lesson again adds only new words to the same deck. */
export const lessonCardsSubject = (title: string): string => `language-lesson:${title.trim().toLowerCase()}`;

/** The lesson's review cards: one per word or phrase, English on the front and the language on the back. */
export function lessonCards(input: TopicInput): Array<{ question: string; answer: string; topic: string }> {
  return input.points.map((p) => {
    const at = p.text.lastIndexOf(' = ');
    const target = p.text.slice(0, at).trim();
    const english = p.text.slice(at + 3).trim();
    return { question: `How do you say "${english}"?`, answer: target, topic: input.title };
  }).filter((c) => c.answer && !c.question.includes('""'));
}
