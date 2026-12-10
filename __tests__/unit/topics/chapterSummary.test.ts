import { chapterSummary, pagedSentences } from '../../../src/topics/chapterSummary';
import type { Chapter } from '../../../src/topics/chapters';

const text = [
  'Opening words before any page marker are never a claim. ',
  '(p. 1) Cash is money you can spend today without selling anything. Assets are things the business owns. ',
  '(p. 2) Liabilities are amounts the business owes to others and must repay. ',
  '(p. 3) Equity is what remains after liabilities are subtracted from assets.',
].join('');
const chapter: Chapter = { number: 2, title: 'The balance sheet', size: 200, firstPage: 2, lastPage: 3 };

test('every summary claim points to a page inside the chapter', () => {
  const claims = chapterSummary(text, chapter);
  expect(claims.length).toBeGreaterThan(0);
  for (const claim of claims) {
    expect(Number.isInteger(claim.page)).toBe(true);
    expect(claim.page).toBeGreaterThanOrEqual(chapter.firstPage!);
    expect(claim.page).toBeLessThanOrEqual(chapter.lastPage!);
    expect(claim.text).not.toMatch(/\(p\. \d+\)/);
  }
  expect(claims.map(c => c.page)).toEqual([2, 3]);
});

test('text before the first page marker is never a claim, and a chapter without pages gets no summary', () => {
  expect(pagedSentences(text).some(c => c.text.startsWith('Opening'))).toBe(false);
  expect(chapterSummary(text, { ...chapter, firstPage: undefined })).toEqual([]);
});
