import {
  decideDraftRecovery, DRAFT_MAX_AGE_MS, DEFAULT_DRAFT_RETENTION_DAYS, MAX_DRAFT_RETENTION_DAYS,
  getDraftRetentionDays, resetDraftRetentionForTests, setDraftRetentionDays,
} from '../../../src/chats/draftRecovery';

describe('session recovery of an unsent draft', () => {
  const now = 1_000_000_000_000;
  it('restores a fresh draft into the same chat', () => {
    expect(decideDraftRecovery({ chatId: 'c1', text: 'half a thought', savedAt: now - 1000 }, 'c1', now)).toEqual({ action: 'restore', text: 'half a thought' });
  });
  it('leaves a draft from another chat alone', () => {
    expect(decideDraftRecovery({ chatId: 'c1', text: 'x', savedAt: now }, 'c2', now)).toEqual({ action: 'none' });
  });
  it('keeps unsent text for more than one day by default (seven days)', () => {
    const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
    expect(DEFAULT_DRAFT_RETENTION_DAYS).toBe(7);
    expect(DRAFT_MAX_AGE_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(decideDraftRecovery({ chatId: 'c1', text: 'still here', savedAt: twoDaysAgo }, 'c1', now)).toEqual({ action: 'restore', text: 'still here' });
  });
  it('lets the retention period be configured between one and thirty days', () => {
    try {
      expect(setDraftRetentionDays(2)).toBe(2);
      expect(getDraftRetentionDays()).toBe(2);
      const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
      expect(decideDraftRecovery({ chatId: 'c1', text: 'old', savedAt: twoDaysAgo - 1 }, 'c1', now)).toEqual({ action: 'discard', reason: 'expired' });
      expect(setDraftRetentionDays(90)).toBe(MAX_DRAFT_RETENTION_DAYS);
      expect(setDraftRetentionDays(0)).toBe(1);
    } finally { resetDraftRetentionForTests(); }
    expect(getDraftRetentionDays()).toBe(DEFAULT_DRAFT_RETENTION_DAYS);
  });
  it('discards an expired or blank draft', () => {
    expect(decideDraftRecovery({ chatId: 'c1', text: 'x', savedAt: now - DRAFT_MAX_AGE_MS - 1 }, 'c1', now)).toEqual({ action: 'discard', reason: 'expired' });
    expect(decideDraftRecovery({ chatId: 'c1', text: '   ', savedAt: now }, 'c1', now)).toEqual({ action: 'discard', reason: 'empty' });
    expect(decideDraftRecovery(null, 'c1', now)).toEqual({ action: 'none' });
  });
});
