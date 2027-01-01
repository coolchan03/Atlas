import {
  MemoryValidationError, createMemoryEntry, exportMemoriesJson, importMemoriesJson, keywordScore, memoryExpired,
  searchMemories, updateMemoryEntry, validateMemoryList,
} from '../../../src/memoryHub/memoryModel';

const NOW = 1_700_000_000_000;

it('creates valid scoped memories and rejects bad input', () => {
  const entry = createMemoryEntry({ text: 'Uses metric units', scope: 'project', scopeId: 'proj-1', tags: ['Units', 'units', '  metric '], source: 'chat', confidence: 0.87, now: NOW, id: 'mem-1' });
  expect(entry).toMatchObject({ id: 'mem-1', scope: 'project', scopeId: 'proj-1', text: 'Uses metric units', tags: ['units', 'metric'], confidence: 0.87, createdAt: NOW, updatedAt: NOW, expiresAt: null });
  expect(() => createMemoryEntry({ text: '   ' })).toThrow(MemoryValidationError);
  expect(() => createMemoryEntry({ text: 'x', scope: 'project' })).toThrow(/project id/);
  expect(() => createMemoryEntry({ text: 'x', scope: 'team', scopeId: '  ' })).toThrow(/team id/);
  expect(() => createMemoryEntry({ text: 'x', scope: 'wrong' as 'user' })).toThrow(/Scope/);
  expect(() => createMemoryEntry({ text: 'x', confidence: 2 })).toThrow(/Confidence/);
  expect(() => createMemoryEntry({ text: 'x', expiresAt: -1 })).toThrow(/Expiry/);
  expect(() => createMemoryEntry({ text: 'x', tags: 'bad' as unknown as string[] })).toThrow(/list/);
  expect(createMemoryEntry({ text: 'Hi', scope: 'user', scopeId: 'ignored', now: NOW }).scopeId).toBeNull();
});

it('updates memories immutably and validates stored/imported lists', () => {
  const base = createMemoryEntry({ text: 'Old fact', scope: 'user', tags: ['a'], now: NOW, id: 'm1' });
  const updated = updateMemoryEntry(base, { text: 'New fact' }, NOW + 5);
  expect(updated.text).toBe('New fact');
  expect(base.text).toBe('Old fact');
  expect(() => updateMemoryEntry(base, { scope: 'wrong' as 'user' })).toThrow(/Scope/);
  expect(() => updateMemoryEntry(createMemoryEntry({ text: 'x', now: NOW, id: 'm2' }), { scope: 'agent' })).toThrow(/agent id/);
  expect(updateMemoryEntry(base, { scope: 'project', scopeId: 'p1', tags: ['b'] }, NOW + 1)).toMatchObject({ scope: 'project', scopeId: 'p1', tags: ['b'] });
  expect(validateMemoryList({ memories: [base] })).toHaveLength(1);
  expect(() => validateMemoryList('{"memories":[{"id":"x"}]}')).toThrow(MemoryValidationError);
  expect(() => validateMemoryList({ memories: [base, base] })).toThrow(/Duplicate/);
  expect(() => validateMemoryList('not json')).toThrow(SyntaxError);
  expect(() => validateMemoryList({ memories: 'no' })).toThrow(/list/);
});

it('redacts secrets in memory text on create and export, and validates imports', () => {
  const entry = createMemoryEntry({ text: 'Use token sk-supersecret12345 for the API', source: 'chat sam@example.com', tags: ['token=abc12345'], now: NOW, id: 'sec-1' });
  expect(entry.text).not.toContain('sk-supersecret12345');
  expect(entry.text).toContain('[redacted]');
  const json = exportMemoriesJson([entry], NOW + 100);
  expect(json).toContain('"version": 1');
  expect(json).toContain('"exportedAt": "2023-11-14T22:13:20.100Z"');
  expect(json).not.toContain('sk-supersecret12345');
  expect(json).not.toContain('sam@example.com');
  expect(json).not.toContain('abc12345');
  const imported = importMemoriesJson(JSON.stringify({ memories: [{ ...entry, text: 'Password: hunter2secret' }] }), NOW + 200);
  expect(imported[0].text).toContain('[redacted]');
  expect(imported[0].text).not.toContain('hunter2secret');
  expect(() => importMemoriesJson('')).toThrow(/Paste memory/);
  expect(() => importMemoriesJson('{bad')).toThrow(/not valid JSON/);
  expect(() => importMemoriesJson('x'.repeat(1_000_001))).toThrow(/too large/);
});

it('searches with keyword scores, scope/tag filters, expiry rules and an injectable semantic ranker', async () => {
  const a = createMemoryEntry({ text: 'Project uses TypeScript and React Native', scope: 'project', scopeId: 'p1', tags: ['code'], now: NOW, id: 'a' });
  const b = createMemoryEntry({ text: 'Project deadline is Friday', scope: 'project', scopeId: 'p1', tags: ['dates'], now: NOW + 1, id: 'b' });
  const c = createMemoryEntry({ text: 'TypeScript preference', scope: 'user', tags: ['code'], now: NOW + 2, id: 'c' });
  const expired = createMemoryEntry({ text: 'TypeScript expired', scope: 'user', expiresAt: NOW + 10, now: NOW, id: 'd' });
  expect(keywordScore(a, 'typescript')).toBeGreaterThan(0);
  expect(keywordScore(a, 'typescript react')).toBeGreaterThan(keywordScore(a, 'typescript'));
  expect(keywordScore(a, '')).toBe(0);
  expect(memoryExpired(expired, NOW + 11)).toBe(true);
  expect((await searchMemories([a, b, c, expired], { query: 'typescript', now: NOW + 20 })).map((e) => e.id)).toEqual(['c', 'a']);
  expect((await searchMemories([a, b, c, expired], { query: 'typescript', now: NOW + 20, includeExpired: true })).map((e) => e.id).sort()).toEqual(['a', 'c', 'd']);
  expect((await searchMemories([a, b, c], { query: 'project', scope: 'project', scopeId: 'p1', tags: ['dates'], now: NOW })).map((e) => e.id)).toEqual(['b']);
  expect((await searchMemories([a, b, c], { scope: 'all', now: NOW })).map((e) => e.id)).toEqual(['c', 'b', 'a']);
  const ranked = await searchMemories([a, b], { query: 'anything', now: NOW, semanticRanker: async (entry) => entry.id === 'b' ? 5 : 1 });
  expect(ranked.map((e) => e.id)).toEqual(['b', 'a']);
  const fallback = await searchMemories([a, b, c], { query: 'typescript', now: NOW, semanticRanker: async () => { throw new Error('ranker down'); } });
  expect(fallback.map((e) => e.id)).toEqual(['c', 'a']);
  const ignored = await searchMemories([a], { query: 'notpresent', now: NOW, semanticRanker: async () => 0 });
  expect(ignored).toEqual([]);
});

it('keeps timestamps when updating after an earlier time', () => {
  const entry = createMemoryEntry({ text: 'Fact', now: NOW + 500, id: 'u1' });
  const updated = updateMemoryEntry(entry, { text: 'Fact 2' }, NOW);
  expect(updated.updatedAt).toBe(NOW + 500);
});
