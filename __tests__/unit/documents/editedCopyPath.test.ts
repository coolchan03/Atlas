import { nextEditedCopyPath, reserveEditedCopyPath } from '../../../src/documents/editedCopyPath';

describe('nextEditedCopyPath', () => {
  it('uses the familiar edited name when it is free', async () => {
    await expect(nextEditedCopyPath('/docs/budget.xlsx', async () => false)).resolves.toBe('/docs/budget (edited).xlsx');
  });

  it('preserves existing edited copies and advances to an unused sibling name', async () => {
    const existing = new Set(['/docs/report (edited).docx', '/docs/report (edited 2).docx']);
    await expect(nextEditedCopyPath('/docs/report.docx', async (candidate) => existing.has(candidate)))
      .resolves.toBe('/docs/report (edited 3).docx');
  });

  it('handles paths without a directory and filenames with multiple dots', async () => {
    await expect(nextEditedCopyPath('report.final.pdf', async () => false)).resolves.toBe('report.final (edited).pdf');
  });

  it('reserves different names for simultaneous edits in separate chats', async () => {
    const exists = async () => false;
    const [first, second] = await Promise.all([
      reserveEditedCopyPath('/docs/notes.docx', exists),
      reserveEditedCopyPath('/docs/notes.docx', exists),
    ]);
    expect([first.path, second.path].sort()).toEqual(['/docs/notes (edited 2).docx', '/docs/notes (edited).docx']);
    first.release(); first.release(); second.release();
  });
});
