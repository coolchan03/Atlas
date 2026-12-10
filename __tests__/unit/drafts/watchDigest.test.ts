import { watchDigest } from '../../../src/watch/watchDigest';
import { fingerprint } from '../../../src/utils/fingerprint';

describe('watch digest', () => {
  const items = [
    { id: 'a', title: 'Source A', text: 'price 10' },
    { id: 'b', title: 'Topic B', text: 'news one' },
  ];

  it('lists everything as added on the first run', () => {
    const d = watchDigest(items, {});
    expect(d.added.map((i) => i.id)).toEqual(['a', 'b']);
    expect(d.changed).toEqual([]);
    expect(d.unchanged).toBe(0);
  });

  it('lists only the changed and removed items on the next run', () => {
    const first = watchDigest(items, {});
    const second = watchDigest([{ id: 'a', title: 'Source A', text: 'price 12' }], first.next);
    expect(second.changed.map((i) => i.id)).toEqual(['a']);
    expect(second.added).toEqual([]);
    expect(second.removed).toEqual(['b']);
    expect(second.unchanged).toBe(0);
    expect(fingerprint('price 12')).not.toBe(fingerprint('price 10'));
  });
});
