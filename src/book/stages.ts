/**
 * The stages of writing a book, in order. Each stage reads the one before it and is saved as a project document so it can be read and
 * edited before the next one runs. Pure: no stores and no model calls, so the order and the prompts are tested on their own.
 */
export type StageId = 'bible' | 'outline' | 'rough' | 'draft2' | 'draft3' | 'draft4' | 'review1' | 'revision1' | 'review2' | 'revision2';

export interface StageDef { id: StageId; title: string; doc: string; perChapter: boolean }

export const STAGES: readonly StageDef[] = [
  { id: 'bible', title: 'Story bible', doc: 'Book - 1 Story bible.md', perChapter: false },
  { id: 'outline', title: 'Outline', doc: 'Book - 2 Outline.md', perChapter: false },
  { id: 'rough', title: 'Rough draft', doc: 'Book - 3 Rough draft.md', perChapter: true },
  { id: 'draft2', title: 'Draft 2', doc: 'Book - 4 Draft 2.md', perChapter: true },
  { id: 'draft3', title: 'Draft 3', doc: 'Book - 5 Draft 3.md', perChapter: true },
  { id: 'draft4', title: 'Final copy', doc: 'Book - 6 Final copy.md', perChapter: true },
  { id: 'review1', title: 'Strict editor review', doc: 'Book - 7 Editor review.md', perChapter: true },
  { id: 'revision1', title: 'Revision from the review', doc: 'Book - 8 Revision.md', perChapter: true },
  { id: 'review2', title: 'Final editor review', doc: 'Book - 9 Final review.md', perChapter: true },
  { id: 'revision2', title: 'Final revision', doc: 'Book - 10 Final revision.md', perChapter: true },
];

export const PUBLISHED_DOC = 'Book - Published.md';
export const MAX_CHAPTERS = 30;

export type BookLength = 'short' | 'novella' | 'novel' | 'epic';

export interface BookLengthSpec {
  id: BookLength;
  label: string;
  /** The whole-book word range in words a person reads. */
  wordsLabel: string;
  minWords: number;
  maxWords: number;
  minChapters: number;
  maxChapters: number;
  /** Target words for one chapter of this length. */
  chapterWords: number;
}

/** The four story lengths, from a short story to an epic, with the chapter and word targets each one uses. */
export const BOOK_LENGTHS: readonly BookLengthSpec[] = [
  { id: 'short', label: 'Short story', wordsLabel: '2,000 to 7,500 words', minWords: 2000, maxWords: 7500, minChapters: 1, maxChapters: 3, chapterWords: 2500 },
  { id: 'novella', label: 'Novella', wordsLabel: '20,000 to 40,000 words', minWords: 20000, maxWords: 40000, minChapters: 6, maxChapters: 12, chapterWords: 3500 },
  { id: 'novel', label: 'Novel', wordsLabel: '70,000 to 100,000 words', minWords: 70000, maxWords: 100000, minChapters: 16, maxChapters: 30, chapterWords: 4000 },
  { id: 'epic', label: 'Epic', wordsLabel: '120,000 words or more', minWords: 120000, maxWords: 150000, minChapters: 24, maxChapters: MAX_CHAPTERS, chapterWords: 5000 },
];

/** A stored or typed length as one of the four choices; anything else is a novel. */
export function normalizeBookLength(value: unknown): BookLength {
  const id = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return BOOK_LENGTHS.some((l) => l.id === id) ? (id as BookLength) : 'novel';
}

/** The spec for a length value; a missing or unknown value gives the novel spec. */
export function bookLengthSpec(value?: unknown): BookLengthSpec {
  const id = normalizeBookLength(value);
  return BOOK_LENGTHS.find((l) => l.id === id) ?? BOOK_LENGTHS[2];
}

/** The chapter titles from an outline: lines such as "1. The storm", "Chapter 2: The road" or "3) Arrival". */
export function parseChapters(outline: string): string[] {
  const titles: string[] = [];
  for (const line of outline.split('\n')) {
    const m = /^\s*(?:[-*#]*\s*)?(?:chapter\s+)?(\d{1,2})\s*[.:)-]\s*(.+?)\s*$/i.exec(line);
    if (m) titles.push(m[2].replace(/[*_`#]/g, '').trim().slice(0, 120));
  }
  return titles.slice(0, MAX_CHAPTERS);
}

export interface PromptContext {
  premise: string;
  bible: string;
  outline: string;
  chapterNumber: number;
  chapterTitle: string;
  chapterCount: number;
  /** The text this stage starts from: the same chapter's text from the stage before. */
  previous: string;
  /** The editor's notes on this chapter, for a revision. */
  review: string;
  /** The person's own notes (journal and project notes) to keep to, when any. */
  notes?: string;
  /** How long the story should be: short story, novella, novel or epic. */
  length?: BookLength;
  /** Optional whole-book word target; when absent the length's own word range is used. */
  targetWords?: number;
}

const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n)}\n[cut for length]` : text);

/** The instruction for one stage. Every stage is told to write the text itself and nothing about the task. */
export function stagePrompt(stage: StageId, c: PromptContext): string {
  const spec = bookLengthSpec(c.length);
  const words = c.targetWords && c.targetWords > 0 ? `${c.targetWords} words` : spec.wordsLabel;
  const chapterCount = c.targetWords && c.targetWords > 0 ? Math.round((spec.minChapters + spec.maxChapters) / 2) : 0;
  const chapterWords = c.targetWords && c.targetWords > 0 ? Math.max(500, Math.round(c.targetWords / Math.max(1, chapterCount))) : spec.chapterWords;
  const lengthLine = `This is a ${spec.label.toLowerCase()} (${words}, ${spec.minChapters} to ${spec.maxChapters} chapters).`;
  const chapterTarget = `Target length for this chapter: about ${chapterWords} words.`;
  const where = `This is chapter ${c.chapterNumber} of ${c.chapterCount}: "${c.chapterTitle}".`;
  const frame = `${lengthLine}\n\nStory bible:\n${clip(c.bible, 5000)}\n\nOutline:\n${clip(c.outline, 4000)}`;
  const notes = c.notes?.trim() ? `\n\nMy notes (use the facts, people and details in them; do not contradict them):\n${clip(c.notes.trim(), 3000)}` : '';
  switch (stage) {
    case 'bible':
      return `Write a story bible for a book: ${spec.label} (${words}, ${spec.minChapters} to ${spec.maxChapters} chapters). Cover the main characters (name, look, wants, flaw), the places, the timeline, the themes, and the rules of the world. Be specific and consistent.\n\nBook idea:\n${clip(c.premise, 6000)}${notes}`;
    case 'outline':
      return `Write the outline of a book from this story bible. Give the beginning, the middle and the end in a few lines each. Then list every chapter as a numbered line, "1. Title: what happens". Between ${spec.minChapters} and ${spec.maxChapters} chapters for a ${spec.label.toLowerCase()} (${words}).\n\nBook idea:\n${clip(c.premise, 4000)}\n\nStory bible:\n${clip(c.bible, 6000)}${notes}`;
    case 'rough':
      return `${frame}\n\n${where}\nWrite a rough page for this chapter: what happens, and the things that must happen for the rest of the book to work. Short notes are fine.`;
    case 'draft2':
      return `${frame}\n\n${where}\nRough page:\n${clip(c.previous, 4000)}\n\nWrite the chapter again as plain statements of what happens, with the must-happen things stated as events instead of reminders. No prose polish yet.`;
    case 'draft3':
      return `${frame}\n\n${where}\n${chapterTarget}\nDraft 2:\n${clip(c.previous, 6000)}\n\nWrite a choppy first full draft of the chapter as scenes with dialogue. Rough sentences are fine. Keep every event from draft 2.`;
    case 'draft4':
      return `${frame}\n\n${where}\n${chapterTarget}\nDraft 3:\n${clip(c.previous, 8000)}\n\nWrite the final copy of this chapter: smooth, vivid, consistent with the story bible. Write only the chapter text.`;
    case 'review1':
      return `${frame}\n\n${where}\nChapter:\n${clip(c.previous, 8000)}\n\nYou are a strict editor. List every problem: contradictions with the bible or the outline, missing events, unclear scenes, weak or repeated sentences, and anything left unfinished. Number each problem. If the chapter is complete and consistent, say so in one line.`;
    case 'revision1':
    case 'revision2':
      return `${frame}\n\n${where}\n${chapterTarget}\nChapter:\n${clip(c.previous, 8000)}\n\nEditor's notes:\n${clip(c.review, 3000)}\n\nRewrite the whole chapter and fix every note. Write only the chapter text.`;
    case 'review2':
      return `${frame}\n\n${where}\nChapter:\n${clip(c.previous, 8000)}\n\nYou are the final editor. Check that the earlier problems are fixed and that nothing new broke. List what still needs fixing, numbered, or say the chapter is ready.`;
  }
}

/** Which earlier stage's chapter text a stage starts from. A review and a revision read the latest version of the chapter. */
export const SOURCE_STAGE: Record<StageId, StageId | null> = {
  bible: null, outline: null, rough: null, draft2: 'rough', draft3: 'draft2', draft4: 'draft3',
  review1: 'draft4', revision1: 'draft4', review2: 'revision1', revision2: 'revision1',
};

/** The stage whose editor notes a revision uses. */
export const REVIEW_FOR: Partial<Record<StageId, StageId>> = { revision1: 'review1', revision2: 'review2' };
