import { parseRecord, collectionOf, projectIdsFrom } from '../../../src/atlasTools/backupRecords';

describe('backup record readers', () => {
  it('names a damaged record instead of throwing a raw parse error', () => {
    expect(() => parseRecord('{"state":', 'Project storage')).toThrow('Project storage is damaged (not valid JSON). Nothing was changed.');
  });

  it('reads the project ids from a healthy project record', () => {
    expect(projectIdsFrom(JSON.stringify({ state: { projects: [{ id: 'a' }, { id: 'b' }] } }))).toEqual(['a', 'b']);
  });

  it('says when a record has no project list, instead of failing on undefined', () => {
    expect(() => projectIdsFrom(JSON.stringify({ state: {} }))).toThrow('Project storage has no projects list. Nothing was changed.');
    expect(() => projectIdsFrom(JSON.stringify({}))).toThrow('has no projects list');
  });

  it('reads a named collection and reports a missing one', () => {
    expect(collectionOf(JSON.stringify({ state: { conversations: [{ id: 'c' }] } }), 'conversations', 'Chat storage')).toHaveLength(1);
    expect(() => collectionOf('null', 'conversations', 'Chat storage')).toThrow('Chat storage has no conversations list');
  });
});
