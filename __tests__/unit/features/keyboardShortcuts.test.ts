import { normaliseCombo, resolveShortcut, SHORTCUTS } from '../../../src/navigation/keyboardShortcuts';

describe('keyboard shortcuts', () => {
  it('normalises modifiers in a fixed order', () => {
    expect(normaliseCombo({ key: 'K', metaOrCtrl: true, shift: true })).toBe('mod+shift+k');
    expect(normaliseCombo({ key: 'k', metaOrCtrl: true })).toBe('mod+k');
  });
  it('resolves a bound combination to its action', () => {
    expect(resolveShortcut({ key: 'k', metaOrCtrl: true })).toBe('openCommandPalette');
    expect(resolveShortcut({ key: 'Escape', metaOrCtrl: false })).toBe('closeSheet');
  });
  it('returns null for an unbound combination', () => {
    expect(resolveShortcut({ key: 'k', metaOrCtrl: false })).toBeNull();
    expect(Object.keys(SHORTCUTS).length).toBeGreaterThan(0);
  });
});
