/**
 * Updating in place: what an older build saved is still there after the update. Each case writes the saved copy an older build
 * left on the phone, then starts the current code on a fresh module graph (a relaunch), with the real zustand persist middleware.
 */
jest.mock('../../../src/services/llm', () => ({
  llmService: {
    getPerformanceSettings: () => ({ contextLength: 4096 }),
    generateWithMaxTokens: jest.fn(() => Promise.resolve('')),
    clearKVCache: jest.fn(() => Promise.resolve()),
    getTokenCount: jest.fn((text: string) => Promise.resolve(Math.ceil(text.length / 4))),
  },
}));

jest.mock('../../../src/services/rag/database', () => ({
  ragDatabase: { getDocumentsByProject: jest.fn(() => []) },
}));

jest.mock('../../../src/utils/logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';

const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await flush(); };
const saved = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');

async function relaunch(storage: Record<string, unknown>): Promise<void> {
  jest.resetModules();
  await AsyncStorage.clear();
  for (const [key, value] of Object.entries(storage)) await AsyncStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
}

describe('Task Center after an update', () => {
  // An older build's list: version 0, a job that was running when the app was closed, and an old step log.
  const olderList = {
    state: { tasks: [
      { id: 'dl', type: 'download', title: 'Download Qwen 3', status: 'running', startedAt: 1, updatedAt: 2, completed: 40, total: 100 },
      { id: 'steps', type: 'other', title: 'Working through steps', status: 'done', stage: 'Private plan', startedAt: 1, updatedAt: 2 },
      { id: 'imp', type: 'import', title: 'Add files to Notes', status: 'failed', error: 'Broken PDF', retryable: true, startedAt: 1, updatedAt: 2 },
    ] },
    version: 0,
  };

  it('keeps the saved jobs, shows the cut-off one as interrupted so it can be dismissed, and saves that', async () => {
    await relaunch({ 'atlas-tasks': olderList });
    const { useTasks } = require('../../../src/tasks/taskRegistry');
    await settle();

    const tasks = useTasks.getState().tasks;
    expect(tasks.map((t: { id: string }) => t.id)).toEqual(['dl', 'imp']);
    expect(tasks[0]).toMatchObject({ status: 'interrupted', completed: 40, total: 100 });
    expect(tasks[1]).toMatchObject({ status: 'failed', error: 'Broken PDF' });
    const disk = await saved('atlas-tasks');
    expect(disk.version).toBe(1);
    expect(disk.state.tasks.map((t: { status: string }) => t.status)).toEqual(['interrupted', 'failed']);

    useTasks.getState().dismiss('dl');
    expect(useTasks.getState().tasks.map((t: { id: string }) => t.id)).toEqual(['imp']);
  });

  it('a job started before the saved list finished loading neither replaces the saved list nor is marked interrupted', async () => {
    await relaunch({ 'atlas-tasks': olderList });
    const { useTasks } = require('../../../src/tasks/taskRegistry');
    const live = useTasks.getState().start({ type: 'download', title: 'Started at launch' });
    await settle();

    const ids = useTasks.getState().tasks.map((t: { id: string }) => t.id);
    expect(ids).toEqual([live, 'dl', 'imp']);
    expect(useTasks.getState().tasks[0].status).toBe('running');
    expect((await saved('atlas-tasks')).state.tasks.map((t: { id: string }) => t.id)).toEqual([live, 'dl', 'imp']);
  });
});

describe('saved chats after an update', () => {
  it('never replaces chats an older build saved when this run could not open them', async () => {
    // Chats from an older build, still under the old encrypted key, that this run cannot decrypt (no Keystore bridge here).
    await relaunch({ 'atlas-chat-encrypted-v1': 'atlasenc:v1:older-build-ciphertext' });
    require('../../utils/registerStores').registerStoreRefs();
    const { useChatStore } = require('../../../src/stores/chatStore');
    await settle();
    expect(useChatStore.persist.hasHydrated()).toBe(false);

    useChatStore.getState().createConversation('model-1', 'Typed after the update');
    await settle();

    // Before: this write saved only the new chat, and the next launch then deleted the old key as "already moved".
    expect(await AsyncStorage.getItem('local-llm-chat-storage')).toBeNull();
    expect(await AsyncStorage.getItem('atlas-chat-encrypted-v1')).toBe('atlasenc:v1:older-build-ciphertext');
  });
});

describe('unsent text after an update', () => {
  it('removes drafts an older build kept for private chats, and keeps the drafts of saved chats and of a new chat', async () => {
    const now = Date.now();
    await relaunch({
      'local-llm-chat-storage': { state: { conversations: [{ id: 'saved-chat', title: 'Plans', modelId: 'm', messages: [{ id: 'm1', role: 'user', content: 'Plans for next week', timestamp: 1 }], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }], activeConversationId: null }, version: 0 },
      // Builds from December 10 to 16 saved the composer text of private chats here too.
      'chat-drafts': { state: { drafts: { 'saved-chat': 'half a reply', 'private-1': 'words typed in a private chat', '__new-chat__': 'new chat text' }, savedAt: { 'saved-chat': now, 'private-1': now } }, version: 0 },
    });
    require('../../utils/registerStores').registerStoreRefs();
    const { startDraftPrune } = require('../../../src/chats/draftPrune');
    const { useChatDrafts } = require('../../../src/chats/draftStore');
    const stop = startDraftPrune();
    await settle();

    expect(useChatDrafts.getState().drafts).toEqual({ 'saved-chat': 'half a reply', '__new-chat__': 'new chat text' });
    expect(useChatDrafts.getState().savedAt).toEqual({ 'saved-chat': now });
    const disk = await saved('chat-drafts');
    expect(JSON.stringify(disk)).not.toContain('words typed in a private chat');
    stop();
  });

  it('touches nothing while the saved chats have not loaded', async () => {
    await relaunch({
      'atlas-chat-encrypted-v1': 'atlasenc:v1:older-build-ciphertext',
      'chat-drafts': { state: { drafts: { 'saved-chat': 'half a reply' }, savedAt: {} }, version: 0 },
    });
    require('../../utils/registerStores').registerStoreRefs();
    const { startDraftPrune } = require('../../../src/chats/draftPrune');
    const { useChatDrafts } = require('../../../src/chats/draftStore');
    const stop = startDraftPrune();
    await settle();

    expect(useChatDrafts.getState().drafts).toEqual({ 'saved-chat': 'half a reply' });
    stop();
  });
});
