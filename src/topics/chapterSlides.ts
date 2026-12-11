/**
 * The chapter outline of a course's textbooks as a slide deck, saved as a PDF. One slide per chapter with its title, subject,
 * first sentence and page range. The text comes from the course's project documents, the same way the course builder finds chapters.
 */
import { writePdf } from '../services/pdf/pdfExport';
import { chapterOutline } from './chapterOutline';
import { findChapters, type Chapter } from './chapters';
import { projectText } from './service';

/** The outline as markdown with one "##" heading per slide, so the PDF writer lays out one slide per page. */
export function chapterSlidesMarkdown(chapters: Chapter[], courseTitle = 'Chapter outline'): string {
  const slides = chapterOutline(chapters).map(({ slide }) => {
    const subtitle = slide.subtitle ? `\n\n${slide.subtitle}` : '';
    const bullets = slide.bullets.map((b) => `- ${b}`).join('\n');
    const body = bullets ? `\n\n${bullets}` : '';
    return `## ${slide.title}${subtitle}${body}`;
  });
  return `# ${courseTitle}\n\n${slides.join('\n\n---\n\n')}\n`;
}

/** Writes the chapter slides for a project's textbooks and returns the PDF path. Throws when no chapters can be found. */
export async function exportChapterSlides(projectId: string, courseTitle: string): Promise<string> {
  const chapters = findChapters(await projectText(projectId));
  if (chapters.length === 0) throw new Error("No chapters were found in this course's textbooks.");
  return writePdf(`${courseTitle} chapters`, chapterSlidesMarkdown(chapters, courseTitle), 'slides');
}
