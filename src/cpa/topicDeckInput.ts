/**
 * The points for a CPA topic's deck: the chapters of the exam's board course whose titles match the topic (the same match the
 * coverage check uses). Each chapter is a point with its source ("Ch. 4, FAR-text"). With no matching chapter the topic is its
 * own single point, so the deck is still made. Pure.
 */
import { mentions } from './coverage';
import type { CpaTopic } from './store';
import type { ChapterRef } from '../topics/multiBook';
import type { TopicInput } from '../presentations/topicDeck';

const bookName = (doc: string) => doc.replace(/\.[A-Za-z0-9]{2,4}$/, '');

export function cpaTopicInput(topic: Pick<CpaTopic, 'name'>, chapters: ChapterRef[] = []): TopicInput {
  const matched = chapters.filter((c) => c.title.trim() && mentions(topic.name, c.title));
  if (!matched.length) return { title: topic.name, points: [{ text: topic.name }] };
  return {
    title: topic.name,
    points: matched.map((c) => ({ text: c.title, source: `Ch. ${c.number}, ${bookName(c.doc)}` })),
  };
}
