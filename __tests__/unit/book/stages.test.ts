/** The book stages: the order, the chapter list read from an outline, and what each stage starts from. */
import { PUBLISHED_DOC, REVIEW_FOR, SOURCE_STAGE, STAGES, parseChapters, stagePrompt } from '../../../src/book/stages';

it('goes bible, outline, three drafts, the final copy, then two review and revision rounds', () => {
  expect(STAGES.map((s) => s.id)).toEqual(['bible', 'outline', 'rough', 'draft2', 'draft3', 'draft4', 'review1', 'revision1', 'review2', 'revision2']);
  expect(new Set(STAGES.map((s) => s.doc)).size).toBe(STAGES.length);
  expect(PUBLISHED_DOC).toBe('Book - Published.md');
});

it('reads chapter titles from numbered lines in several styles', () => {
  const outline = '# Outline\nBeginning: a storm.\n1. The storm: a ship breaks.\n**Chapter 2: The road**\n3) Arrival\n- 4. The end';
  expect(parseChapters(outline)).toEqual(['The storm: a ship breaks.', 'The road', 'Arrival', 'The end']);
  expect(parseChapters('no list at all')).toEqual([]);
});

it('starts every revision from the latest chapter and the editor notes for that round', () => {
  expect(SOURCE_STAGE.revision1).toBe('draft4');
  expect(SOURCE_STAGE.review2).toBe('revision1');
  expect(SOURCE_STAGE.revision2).toBe('revision1');
  expect(REVIEW_FOR.revision2).toBe('review2');
});

it('cuts very long talk in the bible and outline prompts so a small model stays within its context', () => {
  const long = `START ${'x'.repeat(9000)} END`;
  const ctx = { premise: long, bible: '', outline: '', chapterNumber: 1, chapterTitle: '', chapterCount: 0, previous: '', review: '' };
  const bible = stagePrompt('bible', ctx);
  expect(bible).toContain('START');
  expect(bible).not.toContain(' END');
  expect(bible).toContain('[cut for length]');
  expect(stagePrompt('outline', ctx)).toContain('[cut for length]');
});

it('puts the chapter text and the editor notes into the revision prompt', () => {
  const prompt = stagePrompt('revision1', {
    premise: 'p', bible: 'BIBLE', outline: 'OUTLINE', chapterNumber: 2, chapterTitle: 'The road', chapterCount: 5,
    previous: 'CHAPTER TEXT', review: '1. Fix the date.',
  });
  expect(prompt).toMatch(/chapter 2 of 5: "The road"/);
  expect(prompt).toMatch(/CHAPTER TEXT/);
  expect(prompt).toMatch(/1\. Fix the date\./);
});
