import { formatById } from '../../../src/roundtable/formats';
import { newSession } from '../../../src/roundtable/engine';
import {
  gatherRoundtableResearch, prepareRoundtableSession, researchBlock, researchQuery, researchRoles, toSources,
} from '../../../src/roundtable/research';

const debate = () => newSession(formatById('debate')!, { topic: 'Should cities ban cars downtown?', rounds: 1, research: true });

it('gives each speaking side its own query and keeps the judge and the person out of side research', () => {
  const session = debate();
  expect(researchRoles(session).map((role) => role.id)).toEqual(['pro', 'con']);
  const [pro, con] = researchRoles(session);
  expect(researchQuery(session, pro)).not.toBe(researchQuery(session, con));
  expect(researchQuery(session, pro)).toMatch(/arguments for/);
  expect(researchQuery(session, con)).toMatch(/arguments against/);
});

it('runs independent searches per side and stores sources keyed by role', async () => {
  const queries: string[] = [];
  const result = await gatherRoundtableResearch(debate(), {
    now: () => 42,
    search: async (query) => {
      queries.push(query);
      if (/arguments for/.test(query)) return [{ title: 'Pro source', snippet: 'Cars crowd streets', url: 'https://pro.example/a' }];
      return [{ title: 'Con source', snippet: 'Shops need drivers', url: 'https://con.example/b' }];
    },
  });
  expect(queries).toHaveLength(2);
  expect(result.researchSources?.pro).toEqual([{ title: 'Pro source', snippet: 'Cars crowd streets', url: 'https://pro.example/a', query: queries[0], retrievedAt: 42 }]);
  expect(result.researchSources?.con?.[0].title).toBe('Con source');
  expect(result.researchErrors).toEqual({});
});

it('records a failed or empty search per side and never invents a citation', async () => {
  const result = await gatherRoundtableResearch(debate(), {
    search: async (query) => {
      if (/arguments for/.test(query)) throw new Error('offline');
      return [];
    },
  });
  expect(result.researchSources).toEqual({});
  expect(result.researchErrors?.pro).toMatch(/Search failed for this side: offline/);
  expect(result.researchErrors?.con).toMatch(/No search results/);
});

it('filters unsafe links, removes duplicates and caps sources per side', () => {
  const found = toSources([
    { title: 'A', snippet: 'one', url: 'javascript:alert(1)' },
    { title: 'A', snippet: 'one', url: 'javascript:alert(1)' },
    { title: 'B', snippet: 'two', url: 'https://b.example' },
    { title: 'C', snippet: 'three' },
    { title: 'D', snippet: 'four' },
    { title: 'E', snippet: 'five' },
  ], 'query', 9);
  expect(found).toHaveLength(3);
  expect(found[0]).not.toHaveProperty('url');
  expect(found.map((source) => source.title)).toEqual(['A', 'B', 'C']);
});

it('gives a role only its own sources in the prompt block and never claims a search without them', () => {
  const forRole = researchBlock([{ title: 'Pro only', snippet: 'Snippet', query: 'q', retrievedAt: 1, url: 'https://pro.example' }], true);
  const other = researchBlock(undefined, true);
  expect(forRole).toContain('Pro only');
  expect(forRole).toContain('cite as [1]');
  expect(other).not.toContain('Pro only');
  expect(other).toMatch(/Do not claim you searched/);
  expect(researchBlock(undefined, false)).toBe('');
});

it('runs research only when requested and does not repeat it after sources or errors are stored', async () => {
  const plain = newSession(formatById('debate')!, { topic: 'Cars', rounds: 1 });
  const search = jest.fn();
  expect(await prepareRoundtableSession(plain, { search })).toBe(plain);
  expect(search).not.toHaveBeenCalled();
  const completed = await prepareRoundtableSession(debate(), { search: async () => [{ title: 'One', snippet: 'Text' }] });
  const repeat = jest.fn();
  expect(await prepareRoundtableSession(completed, { search: repeat })).toBe(completed);
  expect(repeat).not.toHaveBeenCalled();
});
