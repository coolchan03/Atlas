import { decideDraftRecovery, DRAFT_MAX_AGE_MS } from '../../../src/chats/draftRecovery';

describe('session recovery of an unsent draft', () => {
  const now = 1_000_000_000_000;
  it('restores a fresh draft into the same chat', () => {
    expect(decideDraftRecovery({ chatId: 'c1', text: 'half a thought', savedAt: now - 1000 }, 'c1', now)).toEqual({ action: 'restore', text: 'half a thought' });
  });
  it('leaves a draft from another chat alone', () => {
    expect(decideDraftRecovery({ chatId: 'c1', text: 'x', savedAt: now }, 'c2', now)).toEqual({ action: 'none' });
  });
  it('discards an expired or blank draft', () => {
    expect(decideDraftRecovery({ chatId: 'c1', text: 'x', savedAt: now - DRAFT_MAX_AGE_MS - 1 }, 'c1', now)).toEqual({ action: 'discard', reason: 'expired' });
    expect(decideDraftRecovery({ chatId: 'c1', text: '   ', savedAt: now }, 'c1', now)).toEqual({ action: 'discard', reason: 'empty' });
    expect(decideDraftRecovery(null, 'c1', now)).toEqual({ action: 'none' });
  });
});
