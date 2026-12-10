import { findChapters } from '../../../src/topics/chapters';

const body = (word: string) => `${word} text. `.repeat(200);

it('records the first and last page of each chapter in a page-read text', () => {
  const text = [
    '(p. 3) Chapter 1: Basis', body('basis'), '(p. 4)', body('more basis'),
    '(p. 5) Chapter 2: Gains', body('gains'), '(p. 6)', body('more gains'),
  ].join('\n');
  const chapters = findChapters(text);
  expect(chapters.map((c) => [c.number, c.firstPage, c.lastPage])).toEqual([[1, 3, 4], [2, 5, 6]]);
});
