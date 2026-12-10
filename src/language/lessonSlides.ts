/**
 * PowerPoint for a language lesson: the lesson text becomes a slide deck through the same reply-to-slides path as a chat reply, so
 * a lesson and a chat answer export the same way. No AI and no network. Pure apart from the slide builder it calls.
 */
import { slidesFromReply } from '../presentations/replySlides';
import type { PresentationSlide } from '../services/presentationTemplates';

export function lessonSlides(lessonTitle: string, lessonMarkdown: string): { name: string; slides: PresentationSlide[] } {
  const deck = slidesFromReply(`# ${lessonTitle}\n\n${lessonMarkdown}`, lessonTitle || 'Lesson');
  return { name: deck.name, slides: deck.slides };
}
