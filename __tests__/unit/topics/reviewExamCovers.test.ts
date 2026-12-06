import { chapterPlan, type Chapter } from '../../../src/topics/chapters';

const chapters = [1, 2, 3, 4, 5].map((n) => ({ number: n, title: `Topic ${n}`, size: 1200 }) as unknown as Chapter);

test('a review exam names the chapters it covers, and the final exam names every chapter', () => {
  const squares = chapterPlan(chapters, 'Book').squares;
  const review = squares.find((s) => s.title.includes('review exam'));
  const final = squares.find((s) => s.title.includes('final exam'));
  expect(review?.covers).toEqual(['Topic 1', 'Topic 2', 'Topic 3', 'Topic 4']);
  expect(final?.covers).toEqual(['Topic 1', 'Topic 2', 'Topic 3', 'Topic 4', 'Topic 5']);
});
