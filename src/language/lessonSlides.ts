/**
 * PowerPoint for a language lesson: the lesson text becomes a slide deck through the same reply-to-slides path as a chat reply, so
 * a lesson and a chat answer export the same way. No AI and no network. Pure apart from the slide builder it calls.
 */
import { slidesFromReply } from '../presentations/replySlides';
import type { PresentationSlide } from '../services/presentationTemplates';
import type { Exercise, Item } from './lessons';

export function lessonSlides(lessonTitle: string, lessonMarkdown: string): { name: string; slides: PresentationSlide[] } {
  const deck = slidesFromReply(`# ${lessonTitle}\n\n${lessonMarkdown}`, lessonTitle || 'Lesson');
  return { name: deck.name, slides: deck.slides };
}

/** The distinct words a lesson drills, in the order they first appear. */
export function lessonItems(exercises: Exercise[]): Item[] {
  const seen = new Set<string>();
  const items: Item[] = [];
  for (const ex of exercises) {
    for (const item of 'pairs' in ex ? ex.pairs : 'item' in ex ? [ex.item] : []) {
      const key = `${item.t}|${item.en}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }
  return items;
}

/** Lesson markdown for the deck: one bullet per word as "target: English". */
export function lessonDeckMarkdown(exercises: Exercise[]): string {
  const words = lessonItems(exercises).map((item) => `- ${item.t}: ${item.en}`).join('\n');
  return `## Words\n\n${words}`;
}
