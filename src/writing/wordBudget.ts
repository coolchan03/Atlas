/**
 * Word count and reading time per chapter, checked against a word budget. A chapter over its
 * limit is flagged. Pure: the caller decides what to do with the flag.
 */

export const READING_WPM = 238;

export interface ChapterText { title: string; text: string; limit: number }
export interface BudgetResult { title: string; words: number; limit: number; minutes: number; flagged: boolean }

export const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Whole minutes to read `words` at the given speed. Zero words take zero minutes. */
export const readingMinutes = (words: number, wpm = READING_WPM): number => (words > 0 ? Math.ceil(words / wpm) : 0);

/** Every chapter with its count, reading time and whether it is over its limit, in the order given. */
export function checkBudgets(chapters: ChapterText[]): BudgetResult[] {
  return chapters.map((c) => {
    const words = wordCount(c.text);
    return { title: c.title, words, limit: c.limit, minutes: readingMinutes(words), flagged: words > c.limit };
  });
}
