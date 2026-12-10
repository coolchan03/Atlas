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
