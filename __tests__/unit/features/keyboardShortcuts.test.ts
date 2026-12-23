import { normaliseCombo, resolveShortcut, SHORTCUTS } from '../../../src/navigation/keyboardShortcuts';

describe('keyboard shortcuts', () => {
  it('normalises modifiers in a fixed order', () => {
    expect(normaliseCombo({ key: 'K', metaOrCtrl: true, shift: true })).toBe('mod+shift+k');
    expect(normaliseCombo({ key: 'k', metaOrCtrl: true })).toBe('mod+k');
  });
  it('resolves a bound combination to its action', () => {
    expect(resolveShortcut({ key: 'k', metaOrCtrl: true })).toBe('openCommandPalette');
  });
  it('starts a normal chat on Ctrl+N, a coding chat on Ctrl+Shift+N and an agent chat on Ctrl+Alt+A', () => {
    expect(resolveShortcut({ key: 'n', metaOrCtrl: true })).toBe('newChat');
    expect(resolveShortcut({ key: 'N', metaOrCtrl: true, shift: true })).toBe('newCodingChat');
    expect(resolveShortcut({ key: 'a', metaOrCtrl: true, alt: true })).toBe('newAgentChat');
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

describe('more Windows shortcuts', () => {
  const { describeCombo, SHORTCUT_LABELS } = require('../../../src/navigation/keyboardShortcuts');
  it('binds the list, screens and back', () => {
    expect(resolveShortcut({ key: '/', metaOrCtrl: true })).toBe('showShortcuts');
    expect(resolveShortcut({ key: '1', metaOrCtrl: true })).toBe('goHome');
    expect(resolveShortcut({ key: 'D', metaOrCtrl: true, shift: true })).toBe('openDatabase');
    expect(resolveShortcut({ key: 'ArrowLeft', metaOrCtrl: false, alt: true })).toBe('goBack');
  });
  it('every shortcut has words for the list, and combos read like keys', () => {
    for (const action of Object.values(SHORTCUTS)) expect(SHORTCUT_LABELS[action]).toBeTruthy();
    expect(describeCombo('mod+shift+a')).toBe('Ctrl+Shift+A');
    expect(describeCombo('mod+/', true)).toBe('Cmd+/');
    expect(describeCombo('alt+arrowleft')).toBe('Alt+Left arrow');
  });
  it('the chat box sends on Enter on Windows, and keeps Shift+Enter and phones as a new line', () => {
    const { sendsOnKey, composerKeyHandler } = require('../../../src/components/ChatInput/composerKeys');
    expect(sendsOnKey({ key: 'Enter' }, 'web')).toBe(true);
    expect(sendsOnKey({ key: 'Enter' }, 'windows')).toBe(true);
    expect(sendsOnKey({ key: 'Enter', ctrlKey: true }, 'web')).toBe(true);
    expect(sendsOnKey({ key: 'Enter', shiftKey: true }, 'web')).toBe(false);
    expect(sendsOnKey({ key: 'Enter', isComposing: true }, 'web')).toBe(false);
    expect(sendsOnKey({ key: 'Enter' }, 'android')).toBe(false);
    expect(sendsOnKey({ key: 'a' }, 'web')).toBe(false);
    const send = jest.fn();
    composerKeyHandler(send)({ nativeEvent: { key: 'a' } });
    expect(send).not.toHaveBeenCalled();
  });
});
