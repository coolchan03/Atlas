import { shouldDeleteEmptyChatOnLeave } from '../../../src/screens/ChatScreen/blankChatPolicy';

const base = { hasMessages: false, streaming: false, waiting: false, hasDraft: false, composeOpen: false };

describe('blank chat cleanup policy', () => {
  it('deletes an empty chat with no draft and no queued or streaming work', () => {
    expect(shouldDeleteEmptyChatOnLeave(base)).toBe(true);
  });

  it('keeps a chat while the full-screen editor is open above it', () => {
    expect(shouldDeleteEmptyChatOnLeave({ ...base, composeOpen: true })).toBe(false);
  });

  it('keeps a chat with an unsent draft, a message, a queued send or a streaming reply', () => {
    expect(shouldDeleteEmptyChatOnLeave({ ...base, hasDraft: true })).toBe(false);
    expect(shouldDeleteEmptyChatOnLeave({ ...base, hasMessages: true })).toBe(false);
    expect(shouldDeleteEmptyChatOnLeave({ ...base, waiting: true })).toBe(false);
    expect(shouldDeleteEmptyChatOnLeave({ ...base, streaming: true })).toBe(false);
  });
});
