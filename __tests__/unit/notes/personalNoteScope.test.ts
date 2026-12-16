import { isPersonalNoteChat } from '../../../src/notes/corpus';

describe('personal notes chat scope', () => {
  it('accepts only ordinary, unfiled chats', () => {
    expect(isPersonalNoteChat({})).toBe(true);
    expect(isPersonalNoteChat({ isPrivate: true })).toBe(false);
    expect(isPersonalNoteChat({ pinVerifier: 'pin' })).toBe(false);
    expect(isPersonalNoteChat({ protectedBlob: 'sealed' })).toBe(false);
    expect(isPersonalNoteChat({ projectId: 'project-1' })).toBe(false);
    // Project PIN state is resolved by the integration/store boundary; any filed chat
    // stays out of this global personal-notes corpus regardless of project lock state.
    expect(isPersonalNoteChat({ projectId: 'locked-project', pinVerifier: undefined })).toBe(false);
  });
});
