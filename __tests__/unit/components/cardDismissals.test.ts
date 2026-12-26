/** S2-03: noncritical dismissals are remembered per issue; data-loss and error warnings are not. */
import {
  CARD_DISMISSALS_STORAGE_KEY, isDataLossWarning, issueFingerprint, resetCardDismissalsForTests,
} from '../../../src/components/cardDismissals';
import AsyncStorage from '@react-native-async-storage/async-storage';

describe('card dismissal fingerprints', () => {
  beforeEach(async () => { await resetCardDismissalsForTests(); });

  it('keeps the same fingerprint for the same issue and changes it when the issue changes', () => {
    expect(issueFingerprint('image', 8, 256)).toBe('image|8|256');
    expect(issueFingerprint('image', 8, 256)).toBe(issueFingerprint('image', 8, 256));
    expect(issueFingerprint('image', 22, 256)).not.toBe(issueFingerprint('image', 8, 256));
    expect(issueFingerprint('a', null, undefined, false)).toBe('a|||false');
  });

  it('treats data-loss wording as a warning that must never stay hidden', () => {
    expect(isDataLossWarning('Chats were not saved.')).toBe(true);
    expect(isDataLossWarning('This can delete your notes permanently.')).toBe(true);
    expect(isDataLossWarning('The backup file is corrupt.')).toBe(true);
    expect(isDataLossWarning('Prompt enhancement was skipped.')).toBe(false);
    expect(isDataLossWarning('The image model fell back to CPU.')).toBe(false);
  });

  it('writes dismissals to storage and clears them for tests', async () => {
    await AsyncStorage.setItem(CARD_DISMISSALS_STORAGE_KEY, '{"card":"fp"}');
    await resetCardDismissalsForTests();
    expect(await AsyncStorage.getItem(CARD_DISMISSALS_STORAGE_KEY)).toBeNull();
  });
});
