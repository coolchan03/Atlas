import { removedByTombstones } from '../../../src/services/nearbySync/tombstones';

const at = Date.parse('2026-12-10T10:00:00Z');
const chat = (id: string, updatedAt: string, extra: Record<string, unknown> = {}) => ({ id, updatedAt, ...extra });

describe('removedByTombstones', () => {
  it('returns a chat the other phone deleted, so it can go to Recently deleted', () => {
    const removed = removedByTombstones([chat('a', '2026-12-09T00:00:00Z')], { a: at });
    expect(removed.map(c => c.id)).toEqual(['a']);
  });

  it('does not return a chat edited after the deletion, because that edit is kept as its own copy', () => {
    expect(removedByTombstones([chat('a', '2026-12-11T00:00:00Z')], { a: at })).toEqual([]);
  });

  it('does not return a chat with no deletion record', () => {
    expect(removedByTombstones([chat('a', '2026-12-09T00:00:00Z')], {})).toEqual([]);
  });

  it('keeps a protected chat that is not locked', () => {
    const protectedChat = chat('a', '2026-12-09T00:00:00Z', { protectedBlob: 'x' });
    expect(removedByTombstones([protectedChat], { a: at })).toEqual([]);
  });
});
