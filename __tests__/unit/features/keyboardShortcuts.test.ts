import { normaliseCombo, resolveShortcut, SHORTCUTS } from '../../../src/navigation/keyboardShortcuts';

describe('keyboard shortcuts', () => {
  it('normalises modifiers in a fixed order', () => {
    expect(normaliseCombo({ key: 'K', metaOrCtrl: true, shift: true })).toBe('mod+shift+k');
    expect(normaliseCombo({ key: 'k', metaOrCtrl: true })).toBe('mod+k');
  });
  it('resolves a bound combination to its action', () => {
    expect(resolveShortcut({ key: 'k', metaOrCtrl: true })).toBe('openCommandPalette');
  });
  it('starts a normal chat on Ctrl+N and a coding chat on Ctrl+Shift+N', () => {
    expect(resolveShortcut({ key: 'n', metaOrCtrl: true })).toBe('newChat');
    expect(resolveShortcut({ key: 'N', metaOrCtrl: true, shift: true })).toBe('newCodingChat');
  });
  it('the coding chat action makes a coding chat and opens it', () => {
    const { useAppStore } = require('../../../src/stores/appStore');
    const { useChatStore } = require('../../../src/stores/chatStore');
    const { startCodingChat } = require('../../../src/chats/startCodingChat');
    useChatStore.setState({ conversations: [] });
    useAppStore.setState({ activeModelId: null });
    expect(startCodingChat()).toBeNull();
    useAppStore.setState({ activeModelId: 'model-1' });
    const id = startCodingChat();
    const made = useChatStore.getState().conversations.find((c: { id: string }) => c.id === id);
    expect(made?.kind).toBe('coding');
    expect(useChatStore.getState().activeConversationId).toBe(id);
  });
  it('returns null for an unbound combination', () => {
    expect(resolveShortcut({ key: 'k', metaOrCtrl: false })).toBeNull();
    expect(resolveShortcut({ key: 'Escape', metaOrCtrl: false })).toBeNull();
    expect(Object.keys(SHORTCUTS).length).toBeGreaterThan(0);
  });
});
