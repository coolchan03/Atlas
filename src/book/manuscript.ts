/**
 * A frozen manuscript version and its readable structure. Every chapter and paragraph gets a stable id, and the text
 * is cut into overlapping chunks for a model with a small context. A coverage map proves that every paragraph was read.
 * Pure, so chunking and coverage need no device or model.
 */
import { sha256 } from 'js-sha256';
import { stripThinkingRemnants } from './bookTextClean';

export interface ManuscriptChapterInput { title: string; text?: string; paragraphs?: string[] }
export interface ManuscriptChapter { title: string; paragraphs: string[] }
export interface ManuscriptParagraph {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  paragraphIndex: number;
  text: string;
}
export interface Manuscript {
  versionId: string;
  title: string;
  chapters: ManuscriptChapter[];
  paragraphs: ManuscriptParagraph[];
}

export interface ManuscriptChunk {
  id: string;
  chapterIndex: number;
  paragraphIds: string[];
  text: string;
}

export interface BookTimelineFact { id: string; chapter: number; fact: string }
export interface BookBrief {
  genre: 'fiction' | 'nonfiction' | 'memoir';
  outline?: string;
  storyBible?: string;
  timeline?: BookTimelineFact[];
  characterKnowledge?: Record<string, string>;
  locations?: string[];
  promises?: string[];
  unresolvedThreads?: string[];
  styleSamples?: string[];
  lockedParagraphIds?: string[];
  lockedPassages?: string[];
  refrain?: string[];
  rights?: string;
  dedication?: string;
  acknowledgments?: string;
  author?: string;
  isbn?: string;
}

const splitParagraphs = (chapter: ManuscriptChapterInput): string[] => {
  const raw = chapter.paragraphs?.length ? chapter.paragraphs : String(chapter.text ?? '').split(/\n\s*\n/);
  return raw.map((p) => stripThinkingRemnants(p).trim()).filter(Boolean);
};

/** Freezes the text into a version with stable chapter and paragraph ids. The id changes when the text changes. */
export function freezeManuscript(input: { title: string; chapters: ManuscriptChapterInput[]; versionLabel?: string }): Manuscript {
  if (!input.chapters.length) throw new Error('The manuscript needs at least one chapter.');
  const chapters: ManuscriptChapter[] = input.chapters.map((chapter, index) => {
    const paragraphs = splitParagraphs(chapter);
    if (!paragraphs.length) throw new Error(`Chapter ${index + 1} has no text.`);
    const title = stripThinkingRemnants(String(chapter.title || '')).trim() || `Chapter ${index + 1}`;
    return { title, paragraphs };
  });
  const paragraphs: ManuscriptParagraph[] = [];
  chapters.forEach((chapter, chapterIndex) => {
    chapter.paragraphs.forEach((text, paragraphIndex) => {
      paragraphs.push({
        id: `ch${chapterIndex + 1}-p${paragraphIndex + 1}`,
        chapterIndex, chapterTitle: chapter.title, paragraphIndex, text,
      });
    });
  });
  const title = stripThinkingRemnants(String(input.title ?? '')).trim() || 'Untitled book';
  const digest = sha256(JSON.stringify({ title, chapters })).slice(0, 16);
  return { versionId: input.versionLabel ? `${input.versionLabel}-${digest}` : `ms-${digest}`, title, chapters, paragraphs };
}

/** Rebuilds a frozen manuscript from updated chapter paragraphs, keeping chapter and paragraph ids stable. */
export function manuscriptFromChapters(title: string, chapters: ManuscriptChapterInput[], versionLabel?: string): Manuscript {
  return freezeManuscript({ title, chapters, versionLabel });
}

/** All manuscript text in reading order. */
export function manuscriptText(manuscript: Manuscript): string {
  return manuscript.chapters.map((chapter) => `## ${chapter.title}\n\n${chapter.paragraphs.join('\n\n')}`).join('\n\n');
}

/** A map from paragraph id to its paragraph. */
export function paragraphMap(manuscript: Manuscript): Map<string, ManuscriptParagraph> {
  return new Map(manuscript.paragraphs.map((paragraph) => [paragraph.id, paragraph]));
}

/**
 * Cuts every chapter into chunks of about chunkSizeChars with a one-paragraph overlap between neighbors.
 * Every paragraph appears in at least one chunk, and no chunk crosses a chapter boundary.
 */
export function chunkManuscript(manuscript: Manuscript, chunkSizeChars = 2400): ManuscriptChunk[] {
  const size = Math.max(400, chunkSizeChars);
  const chunks: ManuscriptChunk[] = [];
  manuscript.chapters.forEach((chapter, chapterIndex) => {
    let start = 0;
    let chunkIndex = 0;
    while (start < chapter.paragraphs.length) {
      let end = start;
      let chars = 0;
      while (end < chapter.paragraphs.length) {
        const next = chapter.paragraphs[end];
        if (end > start && chars + next.length > size) break;
        chars += next.length + 2;
        end += 1;
      }
      const paragraphIds = manuscript.paragraphs
        .filter((p) => p.chapterIndex === chapterIndex && p.paragraphIndex >= start && p.paragraphIndex < end)
        .map((p) => p.id);
      chunks.push({ id: `chunk-${chapterIndex + 1}-${chunkIndex + 1}`, chapterIndex, paragraphIds, text: chapter.paragraphs.slice(start, end).join('\n\n') });
      chunkIndex += 1;
      if (end >= chapter.paragraphs.length) break;
      start = Math.max(start + 1, end - 1);
    }
  });
  return chunks;
}

export interface CoverageMap {
  totalParagraphs: number;
  coveredParagraphIds: string[];
  missingParagraphIds: string[];
  coveragePercent: number;
  complete: boolean;
  missingChunkIds: string[];
}

/** The paragraphs read so far. A review is complete only when every chunk and paragraph was read. */
export function coverageMap(manuscript: Manuscript, allChunks: readonly ManuscriptChunk[], readChunkIds: readonly string[]): CoverageMap {
  const read = new Set(readChunkIds);
  const covered = new Set<string>();
  for (const chunk of allChunks) {
    if (!read.has(chunk.id)) continue;
    for (const id of chunk.paragraphIds) covered.add(id);
  }
  const totalParagraphs = manuscript.paragraphs.length;
  const coveredParagraphIds = manuscript.paragraphs.filter((p) => covered.has(p.id)).map((p) => p.id);
  const missingParagraphIds = manuscript.paragraphs.filter((p) => !covered.has(p.id)).map((p) => p.id);
  const missingChunkIds = allChunks.filter((chunk) => !read.has(chunk.id)).map((chunk) => chunk.id);
  const coveragePercent = totalParagraphs === 0 ? 100 : Math.round((coveredParagraphIds.length / totalParagraphs) * 100);
  return {
    totalParagraphs, coveredParagraphIds, missingParagraphIds, coveragePercent,
    complete: missingParagraphIds.length === 0 && missingChunkIds.length === 0, missingChunkIds,
  };
}
