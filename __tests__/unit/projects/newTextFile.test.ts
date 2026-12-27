import { projectTextFileName } from '../../../src/projects/newTextFile';

it('adds the chosen extension to a new project text file name', () => {
  expect(projectTextFileName('Story bible', 'markdown')).toBe('Story bible.md');
  expect(projectTextFileName('Story bible', 'text')).toBe('Story bible.txt');
});

it('replaces a typed extension with the chosen kind and cleans slashes', () => {
  expect(projectTextFileName('notes.txt', 'markdown')).toBe('notes.md');
  expect(projectTextFileName('drafts/story.md', 'text')).toBe('drafts_story.txt');
});

it('rejects a name with no words', () => {
  expect(() => projectTextFileName('  ', 'markdown')).toThrow(/name/);
  expect(() => projectTextFileName('.md', 'markdown')).toThrow(/name/);
});

it('keeps the whole saved name within 80 characters', () => {
  expect(projectTextFileName('a'.repeat(100), 'markdown')).toHaveLength(79);
});
