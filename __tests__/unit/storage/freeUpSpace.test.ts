import { executeFreeUpSpace, planFreeUpSpace } from '../../../src/storage/freeUpSpace';
import type { CacheItem } from '../../../src/services/cacheCleanup';
import type { StorageGroup } from '../../../src/storage/storageGroups';

const cache = (over: Partial<CacheItem>): CacheItem => ({
  id: 'podcast-audio', label: 'Briefing audio', path: '/c/podcast-audio', bytes: 300,
  rebuild: 'Made again when you play it.', safeByDefault: true, ...over,
});

const group = (id: string, items: StorageGroup['items']): StorageGroup => ({ id, title: id, items });

const modelItem = (id: string, name: string, bytes: number, over: Partial<StorageGroup['items'][number]> = {}) => ({
  id, name, bytes, category: 'redownloadable' as const, warning: 'It has to be downloaded again to use it.',
  remove: jest.fn(async () => undefined), ...over,
});

describe('Free up space planning', () => {
  it('ticks only proven-safe caches and lists everything selectable largest first', () => {
    const plan = planFreeUpSpace(
      [cache({ id: 'updates', label: 'Updates', bytes: 100, safeByDefault: true }), cache({ id: 'podcast-audio', bytes: 900 }),
        cache({ id: 'scratch', label: 'Scratch', bytes: 200, safeByDefault: false, note: 'A job is running and may be using this.' }),
        cache({ id: 'empty', label: 'Empty', bytes: 0 })],
      [group('models', [modelItem('big', 'Big model', 4000), modelItem('small', 'Small model', 50)])],
    );
    expect(plan.items.map((i) => i.name)).toEqual(['Big model', 'Briefing audio', 'Scratch', 'Updates', 'Small model']);
    expect(plan.items.filter((i) => i.selectedByDefault).map((i) => i.name)).toEqual(['Briefing audio', 'Updates']);
    expect(plan.preselectBytes).toBe(1000);
    expect(plan.items.find((i) => i.name === 'Scratch')?.note).toMatch(/Made again when you play it\. A job is running/);
    expect(plan.items.find((i) => i.name === 'Big model')?.note).toMatch(/downloaded again/);
    expect(plan.items.find((i) => i.name === 'Empty')).toBeUndefined();
  });

  it('never offers personal items and leaves in-use items out with a note', () => {
    const plan = planFreeUpSpace([], [group('all', [
      modelItem('active', 'Active model', 5000, { inUse: true }),
      modelItem('spare', 'Spare model', 100),
      { id: 'rec', name: 'Meeting', bytes: 800, category: 'personal', remove: jest.fn(async () => undefined) },
      { id: 'ref', name: 'Mom', bytes: 20, category: 'personal', remove: jest.fn(async () => undefined) },
    ])]);
    expect(plan.items.map((i) => i.name)).toEqual(['Spare model']);
    expect(plan.items[0].selectedByDefault).toBe(false);
    expect(plan.preselectBytes).toBe(0);
    expect(plan.blocked).toEqual(['Active model']);
    expect(plan.personalCount).toBe(2);
  });
});

describe('Free up space execution', () => {
  const safe = cache({ id: 'podcast-audio', bytes: 300 });
  const plan = planFreeUpSpace([safe], [group('models', [modelItem('gone', 'Gone model', 200), modelItem('stuck', 'Stuck model', 400)])]);
  const safePlanItem = plan.items.find((i) => i.id === 'cache:podcast-audio')!;

  it('removes only the chosen items and totals the freed bytes', async () => {
    const clearCaches = jest.fn(async () => 300);
    const rescanCaches = jest.fn(async () => []);
    const chosen = [plan.items.find((i) => i.id === 'cache:podcast-audio')!, plan.items.find((i) => i.id === 'storage:models:gone')!];
    const result = await executeFreeUpSpace(chosen, { clearCaches, rescanCaches });
    expect(clearCaches).toHaveBeenCalledWith([safe]);
    expect(chosen[1].removeStorage).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ freedBytes: 500, failed: [] });
    expect(plan.items.find((i) => i.id === 'storage:models:stuck')!.removeStorage).not.toHaveBeenCalled();
  });

  it('reports a failed cache and a failed item by name without counting them as freed', async () => {
    const clearCaches = jest.fn(async () => 0);
    const rescanCaches = jest.fn(async () => [safe]); // clearCaches skipped it
    const stuck = plan.items.find((i) => i.id === 'storage:models:stuck')!;
    (stuck.removeStorage as jest.Mock).mockRejectedValueOnce(new Error('disk busy'));
    const result = await executeFreeUpSpace([safePlanItem, stuck], { clearCaches, rescanCaches });
    expect(result.freedBytes).toBe(0);
    expect(result.failed.map((f) => f.name)).toEqual(['Briefing audio', 'Stuck model']);
    expect(result.failed[0].reason).toMatch(/still on this device/);
    expect(result.failed[1].reason).toMatch(/disk busy/);
  });

  it('reports each cache once when clearCaches itself throws', async () => {
    const clearCaches = jest.fn(async () => { throw new Error('Permission denied'); });
    const rescanCaches = jest.fn(async () => [safe]);
    const result = await executeFreeUpSpace([safePlanItem], { clearCaches, rescanCaches });
    expect(result.freedBytes).toBe(0);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]).toMatchObject({ name: 'Briefing audio' });
  });
});
