import { projectNoteFileName, projectNoteTarget } from '../../src/services/rag/projectNoteTarget';

const docs = [{ id: 1, name: 'Notebook.md' }, { id: 2, name: 'Other' }];
it('allows an intentional replacement or rename but never a foreign ID or a collision', () => {
  expect(projectNoteTarget(docs, { name: 'Notebook', replacesDocId: 1 })?.id).toBe(1);
  expect(projectNoteTarget(docs, { name: 'Renamed', replacesDocId: 1 })).toBeUndefined();
  expect(() => projectNoteTarget(docs, { name: 'Other', replacesDocId: 1 })).toThrow(/exists/);
  expect(() => projectNoteTarget(docs, { name: 'New', replacesDocId: 9 })).toThrow(/project/);
  expect(() => projectNoteTarget(docs, { name: 'notebook.MD', createOnly: true })).toThrow(/exists/);
});
it('keeps named updates available to existing agent tools and rejects ambiguous duplicates', () => {
  expect(projectNoteTarget(docs, { name: 'notebook' })?.id).toBe(1);
  expect(() => projectNoteTarget([...docs, { id: 3, name: 'Notebook' }], { name: 'Notebook' })).toThrow(/ambiguous/i);
});
it('keeps .txt on a project note and adds .md when no extension is given', () => {
  expect(projectNoteFileName('Story bible.md')).toBe('Story bible.md');
  expect(projectNoteFileName('Story bible.txt')).toBe('Story bible.txt');
  expect(projectNoteFileName('Story bible')).toBe('Story bible.md');
});
