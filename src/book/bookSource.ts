/**
 * Finds the manuscript of a project book, whether it came from the old book runner or from
 * project documents written before the runner existed. The text is cleaned of model reasoning
 * wrappers before any export or editorial review sees it.
 */
import { freezeManuscript, type Manuscript } from './manuscript';
import { stripThinkingRemnants } from './bookTextClean';
import { parseChapters, type StageId } from './stages';
import { markdownToParagraphs, type BookModel } from '../writing/bookExport';
import type { BookRun } from './bookRun';

const TEXT_STAGES: StageId[] = ['revision2', 'revision1', 'draft4', 'draft3', 'draft2', 'rough'];

export function manuscriptFromBookModel(model: BookModel): Manuscript {
  const chapters = model.chapters
    .map((chapter, index) => ({
      title: stripThinkingRemnants(chapter.title).trim() || `Chapter ${index + 1}`,
      paragraphs: markdownToParagraphs(chapter.markdown),
    }))
    .filter((chapter) => chapter.paragraphs.length > 0);
  if (!chapters.length) throw new Error('This book has no chapter text to export or review yet.');
  return freezeManuscript({ title: stripThinkingRemnants(model.title).trim() || 'Untitled book', chapters });
}

/** The newest usable text of a saved book run, or null when the run has no chapter text yet. */
export function manuscriptFromRun(run: BookRun): Manuscript | null {
  const texts = (run.texts ?? {}) as Partial<Record<StageId, string[]>>;
  const titles = (run.chapters ?? []).map((title) => stripThinkingRemnants(String(title ?? '')).trim());
  const outline = (texts.outline ?? [])[0] ?? '';
  const chapterTitles = titles.length ? titles : parseChapters(outline);
  if (!chapterTitles.length) return null;
  const chapters: Array<{ title: string; text: string }> = [];
  // Use the latest stage that actually has text for each chapter, so a partly finished run exports what exists.
  chapterTitles.forEach((title, index) => {
    const stage = TEXT_STAGES.find((id) => stripThinkingRemnants((texts[id] ?? [])[index] ?? '').trim());
    const text = stage ? stripThinkingRemnants((texts[stage] ?? [])[index] ?? '').trim() : '';
    if (text) chapters.push({ title: title || `Chapter ${index + 1}`, text });
  });
  if (!chapters.length) return null;
  return freezeManuscript({ title: stripThinkingRemnants(run.title).trim() || 'Untitled book', chapters });
}

const CHAPTER_LINE = /^\s*(#{1,3}\s+\S.*|chapter\s+([0-9]+|[ivxlc]+|[a-z-]+)\b.{0,80}|prologue|epilogue)\s*$/i;
const ENDS_SENTENCE = /[.!?…:"'”’)\]]$/;

/** Text from a Word or PDF file often has no blank lines: a new paragraph starts after a line that ends a sentence. */
function withParagraphBreaks(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.filter((line) => !line.trim()).length > lines.length / 20) return lines.join('\n');
  return lines.reduce((out, line, i) => (i === 0 ? line : `${out}${ENDS_SENTENCE.test(lines[i - 1].trim()) || CHAPTER_LINE.test(line) ? '\n\n' : '\n'}${line}`), '');
}

/** One file split at its chapter headings. Words before the first heading open the book. */
function chaptersInText(text: string, title: string): Array<{ title: string; markdown: string }> {
  const chapters: Array<{ title: string; lines: string[] }> = [{ title, lines: [] }];
  for (const line of withParagraphBreaks(text).split('\n')) {
    if (CHAPTER_LINE.test(line)) chapters.push({ title: line.replace(/^\s*#+\s*/, '').trim(), lines: [] });
    else chapters[chapters.length - 1].lines.push(line);
  }
  return chapters.map((c) => ({ title: c.title, markdown: c.lines.join('\n') })).filter((c) => c.markdown.trim());
}

/** A book the person already wrote: one file with chapter headings, or one file for each chapter in name order. */
export function manuscriptFromFiles(files: Array<{ name: string; text: string }>): Manuscript {
  const bare = (name: string): string => name.replace(/\.[^.]+$/, '').trim();
  const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const title = bare(ordered[0]?.name ?? '') || 'My book';
  const chapters = ordered.length > 1 ? ordered.map((f) => ({ title: bare(f.name), markdown: withParagraphBreaks(f.text) })) : chaptersInText(ordered[0]?.text ?? '', title);
  return manuscriptFromBookModel({ title, chapters } as BookModel);
}

/**
 * Loads the text to export or review: a saved run's manuscript first, otherwise the project's
 * published/reviewed document or its selected project documents.
 */
export async function loadBookManuscript(projectId: string, runId?: string): Promise<Manuscript> {
  if (runId) {
    const { useBookRuns } = require('./bookRun') as typeof import('./bookRun');
    const run = useBookRuns.getState().runs.find((item) => item.id === runId);
    if (!run) throw new Error('That saved book run was not found. Open the book again or choose the existing-book export.');
    const fromRun = manuscriptFromRun(run);
    if (!fromRun) throw new Error('This book run has no chapter text to export or review yet. Let it write at least one chapter first.');
    return fromRun;
  }
  const { projectBookModel } = require('../writing/bookExportActions') as typeof import('../writing/bookExportActions');
  const model = await projectBookModel(projectId);
  return manuscriptFromBookModel(model);
}
