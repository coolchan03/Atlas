import { createLoopGuard, stableJson } from '../../../src/services/toolLoopGuard';

const read = (path: string) => [{ name: 'read_file', arguments: { path } }];

describe('tool loop guard', () => {
  it('lets different calls through and stops the third identical round', () => {
    const guard = createLoopGuard(3);
    expect(guard.check(read('a.ts')).ok).toBe(true);
    expect(guard.check(read('b.ts')).ok).toBe(true);
    expect(guard.check(read('b.ts')).ok).toBe(true);
    const third = guard.check(read('b.ts'));
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.reason).toMatch(/read_file.*repeated 3 rounds/);
  });

  it('treats argument key order as the same call', () => {
    const guard = createLoopGuard(2);
    guard.check([{ name: 'x', arguments: { a: 1, b: 2 } }]);
    expect(guard.check([{ name: 'x', arguments: { b: 2, a: 1 } }]).ok).toBe(false);
  });

  it('resets after a round with no calls', () => {
    const guard = createLoopGuard(2);
    guard.check(read('a.ts'));
    guard.check([]);
    expect(guard.check(read('a.ts')).ok).toBe(true);
  });

  it('keeps nested values in a stable order', () => {
    expect(stableJson({ z: [{ b: 1, a: 2 }], a: null })).toBe('{"a":null,"z":[{"a":2,"b":1}]}');
  });
});
