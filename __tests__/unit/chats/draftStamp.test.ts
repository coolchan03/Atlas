import { advanceDraftStamp, initialDraftStamp, sameDraftStamp } from '../../../src/chats/draftStamp';

describe('draftStamp', () => {
  it('keeps the same stamp when nothing changed', () => {
    const stamp = initialDraftStamp('chat:1');
    expect(advanceDraftStamp(stamp, 'chat:1', false)).toBe(stamp);
    expect(sameDraftStamp(stamp, { draftId: 'chat:1', revision: 0 })).toBe(true);
  });

  it('moves the revision on every text change, so returning to the old words is still a new revision', () => {
    let stamp = initialDraftStamp('chat:1');
    stamp = advanceDraftStamp(stamp, 'chat:1', true);
    expect(stamp).toEqual({ draftId: 'chat:1', revision: 1 });
    stamp = advanceDraftStamp(stamp, 'chat:1', true);
    expect(stamp).toEqual({ draftId: 'chat:1', revision: 2 });
    expect(sameDraftStamp({ draftId: 'chat:1', revision: 0 }, stamp)).toBe(false);
  });

  it('starts a different draft at revision zero and never matches the old draft', () => {
    const old = advanceDraftStamp(initialDraftStamp('chat:1'), 'chat:1', true);
    const next = advanceDraftStamp(old, 'chat:2', false);
    expect(next).toEqual({ draftId: 'chat:2', revision: 0 });
    expect(sameDraftStamp(old, next)).toBe(false);
    expect(sameDraftStamp(null, next)).toBe(false);
    expect(sameDraftStamp(next, undefined)).toBe(false);
  });
});
