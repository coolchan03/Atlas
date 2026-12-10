/**
 * Slide outlines as plain text: a title slide and one content slide per point, for a language lesson,
 * and one section slide per chapter. Every slide carries a source line, so the user can see where
 * the words came from. Pure: the structure is plain JSON the user can export.
 */
import type { Item } from '../language/lessons';
import { chapterOutline } from '../topics/chapterOutline';
import type { Chapter } from '../topics/chapters';

export interface TextSlide { title: string; bullets: string[]; source: string }
export interface LessonPoint { heading: string; bullets: string[] }

/** A title slide, then one content slide per point, in order. */
export function lessonSlides(lesson: { title: string; points: LessonPoint[]; source: string }): TextSlide[] {
  const { title, points, source } = lesson;
  return [
    { title, bullets: [], source },
    ...points.map((p) => ({ title: p.heading, bullets: p.bullets, source })),
  ];
}

/** A language lesson: each word or phrase is a point, with its translation and any romanisation. */
export function languageLessonSlides(lesson: { title: string; items: Item[]; source: string }): TextSlide[] {
  return lessonSlides({
    title: lesson.title,
    source: lesson.source,
    points: lesson.items.map((item) => ({
      heading: item.en,
      bullets: [item.t, item.r].filter((line): line is string => Boolean(line)),
    })),
  });
}

/** One section slide per chapter, built from chapterOutline, with the book and chapter number as the source. */
export function chapterSlides(chapters: Chapter[], bookTitle: string): TextSlide[] {
  return chapterOutline(chapters).map((entry) => ({
    title: entry.slide.title,
    bullets: entry.slide.bullets,
    source: `${bookTitle}, chapter ${entry.chapter}`,
  }));
}
