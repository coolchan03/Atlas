/**
 * Session recovery: after the app is killed, the draft text of a chat is still there on the next launch.
 * Modelled with the real zustand persist middleware: a relaunch is a fresh module graph that rehydrates
 * from the same storage the first launch wrote to.
 */
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('session recovery: a draft survives the app being killed', () => {
  it('keeps the unsent text of a chat and of a new chat across a relaunch', async () => {
    jest.resetModules();
    const first = require('../../../src/chats/draftStore').useChatDrafts;
    first.getState().setDraft('chat-1', 'half a sentence about the');
    first.getState().setDraft('__new-chat__', 'unsent new chat');
    await flush();

    // Killed and relaunched: nothing in memory, only what was persisted.
    jest.resetModules();
    const relaunched = require('../../../src/chats/draftStore').useChatDrafts;
    expect(relaunched.getState().drafts).toEqual({});
    await relaunched.persist.rehydrate();

    expect(relaunched.getState().drafts['chat-1']).toBe('half a sentence about the');
    expect(relaunched.getState().drafts['__new-chat__']).toBe('unsent new chat');
  });

  it('a sent message clears its draft, so nothing comes back after a relaunch', async () => {
    jest.resetModules();
    const first = require('../../../src/chats/draftStore').useChatDrafts;
    first.getState().setDraft('chat-2', 'sent already');
    first.getState().setDraft('chat-2', '');
    await flush();

    jest.resetModules();
    const relaunched = require('../../../src/chats/draftStore').useChatDrafts;
    await relaunched.persist.rehydrate();
    expect(relaunched.getState().drafts['chat-2']).toBeUndefined();
  });
});
