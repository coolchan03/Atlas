import { isPersonalNoteChat } from '../../../src/notes/corpus';

describe('personal notes chat scope', () => {
  it('accepts only ordinary, unfiled chats', () => {
    expect(isPersonalNoteChat({})).toBe(true);
    expect(isPersonalNoteChat({ isPrivate: true })).toBe(false);
    expect(isPersonalNoteChat({ pinVerifier: 'pin' })).toBe(false);
    expect(isPersonalNoteChat({ protectedBlob: 'sealed' })).toBe(false);
    expect(isPersonalNoteChat({ projectId: 'project-1' })).toBe(false);
  });
});
