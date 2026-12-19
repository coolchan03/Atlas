/**
 * Deep research is a tool: the model calls it with a question and a search count, it runs that many web searches (up to the
 * cap), reads the best pages and returns a cited brief. The tool is wired through the normal tool dispatcher.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { researchQueries, MAX_RESEARCH_SEARCHES, DEEP_RESEARCH_TOOL_SPECS } from '../../../src/services/deepResearch';
import { searchWeb } from '../../../src/services/tools/webSearchProviders';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';

jest.mock('../../../src/atlasTools/offGrid', () => ({ offGridOn: () => false }));
jest.mock('../../../src/atlasTools/runtimePower', () => ({ holdScreenAwake: jest.fn(), releaseScreenAwake: jest.fn() }));
jest.mock('../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn() }));

const search = searchWeb as jest.Mock;
const realFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  search.mockResolvedValue({
    results: [
      { title: 'Source one', url: 'https://example.org/report#top', snippet: 'Fact one' },
      { title: 'Source two', url: 'https://example.net/report', snippet: 'Fact two' },
    ],
  });
  (global as any).fetch = jest.fn(async () => ({ ok: true, status: 200, url: '', text: async () => '<p>Full page text with dates.</p>' }));
});

afterAll(() => { (global as any).fetch = realFetch; });

it('runs as many searches as the model asks for, up to the cap', async () => {
  expect(researchQueries('topic', 'deep', 5)).toHaveLength(5);
  expect(researchQueries('topic', 'deep', 99)).toHaveLength(MAX_RESEARCH_SEARCHES);
  expect(researchQueries('topic', 'quick')).toEqual(['topic']);
  const call = { id: 't1', name: 'deep_research', arguments: { question: 'Compare solar panels', searches: 99 }, context: { conversationId: 'c1' } };
  const result = await executeToolCall(call);
  expect(result.error).toBeUndefined();
  expect(search).toHaveBeenCalledTimes(MAX_RESEARCH_SEARCHES);
  expect(result.content).toContain('DEEP RESEARCH MODE');
  expect(result.content).toContain('https://example.org/report');
  expect(result.content).toContain('[1]');
});

it('refuses an empty question and is marked as a network tool', async () => {
  expect(DEEP_RESEARCH_TOOL_SPECS[0]).toMatchObject({ id: 'deep_research', requiresNetwork: true });
  const result = await executeToolCall({ id: 't2', name: 'deep_research', arguments: { question: '  ' }, context: { conversationId: 'c1' } });
  expect(result.error).toMatch(/Give a question to research/);
  expect(search).not.toHaveBeenCalled();
});

it('keeps the tool available in the schema list', () => {
  expect(AVAILABLE_TOOLS.find((t) => t.id === 'deep_research')).toBeTruthy();
});
