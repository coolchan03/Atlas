/**
 * Chat session hooks: an ordinary chat runs session_start and session_end once. Private and temporary chats (teams,
 * roles, helpers) never run them, and deleting an id that is not a chat runs no hook.
 */
jest.mock('../../../src/stores/encryptedChatStorage', () => ({
  encryptedChatStorage: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined) },
}));
import { useChatStore } from '../../../src/stores/chatStore';
import { useHookStore, type ExtensionHook } from '../../../src/extensions/hookStore';
import { resetStores } from '../../utils/testHelpers';

const sessionHook = (id: string, event: 'session_start' | 'session_end'): ExtensionHook => ({
  id, name: id, event, matcher: '', command: `${id}.ps1`, enabled: true, timeoutMs: 1000, createdAt: 1,
});

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const host = (globalThis as { atlasHost?: unknown }).atlasHost;
let shellRun: jest.Mock;

beforeEach(() => {
  resetStores();
  useChatStore.setState({ conversations: [], activeConversationId: null } as never);
  useHookStore.setState({ hooks: [sessionHook('start', 'session_start'), sessionHook('end', 'session_end')] });
  shellRun = jest.fn().mockResolvedValue({ code: 0, output: 'ok' });
  (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run: shellRun } };
});

afterEach(() => {
  (globalThis as { atlasHost?: unknown }).atlasHost = host;
  useHookStore.setState({ hooks: [] });
});

describe('chat session hooks', () => {
  it('runs session_start and session_end for an ordinary chat', async () => {
    const id = useChatStore.getState().createConversation('m', 'Notes');
    await flush();
    expect(shellRun).toHaveBeenCalledTimes(1);
    expect(shellRun.mock.calls[0][0].command).toContain("$env:ATLAS_HOOK_EVENT='session_start'");
    expect(shellRun.mock.calls[0][0].command).toContain(`"chatId":"${id}"`);

    useChatStore.getState().deleteConversation(id);
    await flush();
    expect(shellRun).toHaveBeenCalledTimes(2);
    expect(shellRun.mock.calls[1][0].command).toContain("$env:ATLAS_HOOK_EVENT='session_end'");
    expect(shellRun.mock.calls[1][0].command).toContain(`"chatId":"${id}"`);
  });

  it('skips session hooks for private and temporary chats such as team or role turns', async () => {
    const id = useChatStore.getState().createConversation('m', 'Team member turn', undefined, true);
    await flush();
    expect(shellRun).not.toHaveBeenCalled();
    useChatStore.getState().deleteConversation(id);
    await flush();
    expect(shellRun).not.toHaveBeenCalled();
  });

  it('skips session hooks for quiet history chats made by channel or Telegram messages', async () => {
    const id = useChatStore.getState().createConversation('m', 'Discord', undefined, false, undefined, true);
    await flush();
    expect(shellRun).not.toHaveBeenCalled();
    useChatStore.getState().deleteConversation(id);
    await flush();
    expect(shellRun).not.toHaveBeenCalled();
  });

  it('runs no session_end when the chat id does not exist', async () => {
    useChatStore.getState().deleteConversation('never-created');
    await flush();
    expect(shellRun).not.toHaveBeenCalled();
  });
});
