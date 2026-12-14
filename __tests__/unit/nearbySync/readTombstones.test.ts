import { emptyTombstones, readTombstones } from '../../../src/services/nearbySync/tombstones';

describe('saved sync deletions', () => {
  it('starts with none when nothing is saved', () => {
    expect(readTombstones(null)).toEqual(emptyTombstones());
  });

  it('starts with none when the saved copy is damaged, instead of stopping sync from starting', () => {
    expect(readTombstones('{"conversations":[')).toEqual(emptyTombstones());
  });

  it('reads back a good saved copy', () => {
    const saved = JSON.stringify(emptyTombstones());
    expect(readTombstones(saved)).toEqual(emptyTombstones());
  });
});
