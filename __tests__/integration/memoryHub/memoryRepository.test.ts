/** Memory repo + local storage: CRUD, corrupt storage recovery, import conflict handling and redacted export. */
import { MemoryRepository, createMemoryStorage, MEMORY_STORAGE_KEY } from '../../../src/memoryHub/memoryRepository';
import { createMemoryEntry } from '../../../src/memoryHub/memoryModel';

function memoryKv() {
  const data: Record<string, string> = {};
  return { data, kv: { getItem: async (key: string) => (key in data ? data[key] : null), setItem: async (key: string, value: string) => { data[key] = value; } } };
}

it('opens storage safely, including when the saved text is corrupt', async () => {
  const { data, kv } = memoryKv();
  const storage = createMemoryStorage(kv);
  await expect(storage.load()).resolves.toEqual([]);
  data[MEMORY_STORAGE_KEY] = '{not json';
  await expect(storage.load()).resolves.toEqual([]);
  data[MEMORY_STORAGE_KEY] = JSON.stringify({ memories: [{ bad: true }] });
  await expect(storage.load()).resolves.toEqual([]);
  const entry = createMemoryEntry({ text: 'Saved fact', now: 1000, id: 'm1' });
  await storage.save([entry]);
  expect(await storage.load()).toEqual([entry]);
});

it('adds, updates, removes, searches and exports through the repository', async () => {
  const { kv } = memoryKv();
  const storage = createMemoryStorage(kv);
  const repo = await MemoryRepository.open(storage);
  const added = await repo.add({ text: 'Use metric units token=abc12345', scope: 'project', scopeId: 'p1', tags: ['Units'], now: 2000, id: 'm1' });
  expect(added.text).not.toContain('abc12345');
  await repo.add({ text: 'Friday deadline', scope: 'project', scopeId: 'p1', tags: ['Dates'], now: 3000, id: 'm2' });
  expect((await repo.search({ query: 'units', now: 4000 })).map((e) => e.id)).toEqual(['m1']);
  expect((await repo.search({ query: 'deadline', now: 4000 })).map((e) => e.id)).toEqual(['m2']);
  const updated = await repo.update('m1', { text: 'Use metric units and °C', tags: ['units', 'science'] }, 5000);
  expect(updated.updatedAt).toBe(5000);
  expect(repo.exportJson(6000)).toContain('Use metric units and °C');
  expect(repo.exportJson(6000)).not.toContain('abc12345');
  expect(await repo.remove('missing')).toBe(false);
  expect(await repo.remove('m2')).toBe(true);
  expect(repo.list().map((e) => e.id)).toEqual(['m1']);
  const reloaded = await MemoryRepository.open(storage);
  expect(reloaded.list().map((e) => e.id)).toEqual(['m1']);
  await expect(reloaded.update('gone', { text: 'x' })).rejects.toThrow(/no longer exists/);
});

it('imports validated JSON, renames colliding ids, persists and enforces limits', async () => {
  const { kv } = memoryKv();
  const storage = createMemoryStorage(kv);
  const repo = await MemoryRepository.open(storage);
  await repo.add({ text: 'Existing', now: 1000, id: 'm1' });
  const importedText = JSON.stringify({ memories: [{ id: 'm1', scope: 'user', scopeId: null, text: 'Imported token=topsecret123', tags: ['tag'], source: 'import', confidence: 0.5, createdAt: 1000, updatedAt: 1500, expiresAt: null }] });
  const imported = await repo.importJson(importedText, 2000);
  expect(imported[0].id).toBe('m1-imported-1');
  expect(imported[0].text).not.toContain('topsecret123');
  expect(repo.list()).toHaveLength(2);
  expect((await storage.load()).map((e) => e.id)).toContain('m1-imported-1');
  await expect(repo.importJson('{bad')).rejects.toThrow(/valid JSON/);
  const tooMany = Array.from({ length: 1001 }, (_, i) => createMemoryEntry({ text: 'x', now: 1000, id: `many-${i}` }));
  await expect(storage.save(tooMany)).rejects.toThrow();
});
