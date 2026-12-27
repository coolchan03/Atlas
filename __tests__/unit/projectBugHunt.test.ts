/**
 * Bug-hunt helpers: reading queue ids, exportable project chats and package folder paths.
 */
import { readingDocId } from '../../src/writing/readingItemId';
import { exportableProjectChats } from '../../src/projects/projectChatExport';
import { packageParentDir } from '../../src/knowledge/exchangePaths';

describe('project bug-hunt helpers', () => {
  it('reads the document id from a project reading item id and ignores other items', () => {
    expect(readingDocId('proj-1:doc-7')).toBe(7);
    expect(readingDocId('doc-7')).toBe(7);
    expect(readingDocId('proj-1:doc-0')).toBe(0);
    expect(readingDocId('proj-1:note-7')).toBeNull();
    expect(readingDocId('proj-1:doc-abc')).toBeNull();
    expect(readingDocId('')).toBeNull();
  });

  it('leaves locked project chats out of an export and keeps the unlocked ones', () => {
    const chats = [
      { id: 'open', title: 'Open chat' },
      { id: 'locked', title: 'Locked chat', pinVerifier: 'v1' },
      { id: 'unlocked', title: 'Unlocked chat', pinVerifier: 'v2' },
    ];
    const out = exportableProjectChats(chats, (id) => id === 'unlocked');
    expect(out.map((c) => c.id)).toEqual(['open', 'unlocked']);
  });

  it('gives the folder of a package file and nothing for a top-level file', () => {
    expect(packageParentDir('cycles/c1/report.json')).toBe('cycles/c1');
    expect(packageParentDir('documents/chunks.jsonl')).toBe('documents');
    expect(packageParentDir('agents.jsonl')).toBe('');
    expect(packageParentDir('/leading.json')).toBe('');
  });
});
