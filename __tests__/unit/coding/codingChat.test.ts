/** The coding rule in plain functions: who may code, which chats count as coding chats, and what counts as a big job. */
import { CODER_AGENT_ID, CODING_ONLY_TOOLS, gateCodingTools, isBigTask, isCodingConversation, parsePlanTitles } from '../../../src/coding/codingChat';

describe('gateCodingTools', () => {
  const tools = ['calculator', 'run_code', 'coding_task', 'check_page'];

  it('takes the coding tools away from every agent but the Coder', () => {
    expect(gateCodingTools(tools, { agentId: 'writer' })).toEqual(['calculator']);
    expect(gateCodingTools(tools, null)).toEqual(['calculator']);
  });

  it('gives the Coder its planning, writing and testing tools even when the list lacked them', () => {
    const got = gateCodingTools(['calculator'], { agentId: CODER_AGENT_ID });
    expect(got).toEqual(expect.arrayContaining(['step_plan', 'coding_task', 'run_code', 'run_checks', 'check_page']));
    expect(got).toContain('calculator');
  });

  it('lists every coding-only tool as one the others lose', () => {
    expect(gateCodingTools([...CODING_ONLY_TOOLS], { agentId: 'writer' })).toEqual([]);
  });

  it('takes debug_code away from every agent but the Coder, because it writes fixes to files', () => {
    expect(CODING_ONLY_TOOLS).toContain('debug_code');
    expect(gateCodingTools(['calculator', 'debug_code'], { agentId: 'writer' })).toEqual(['calculator']);
  });
});

describe('isCodingConversation', () => {
  it('is true for a coding chat, a Coder chat, or a chat in a GitHub project', () => {
    expect(isCodingConversation({ kind: 'coding' })).toBe(true);
    expect(isCodingConversation({ agentId: CODER_AGENT_ID })).toBe(true);
    expect(isCodingConversation({ agentId: 'writer' }, { githubRepo: 'me/app' })).toBe(true);
    expect(isCodingConversation({ agentId: 'writer' }, { kind: 'coding' })).toBe(true);
  });

  it('is false for an ordinary chat', () => {
    expect(isCodingConversation({ agentId: 'writer' }, { githubRepo: null })).toBe(false);
    expect(isCodingConversation(null)).toBe(false);
  });
});

describe('isBigTask', () => {
  it('treats a short fix as small and a whole site as big', () => {
    expect(isBigTask('Rename the hello constant')).toBe(false);
    expect(isBigTask('create a test news website')).toBe(false);
    expect(isBigTask('Build a satirical news website with several pages, a search box and a dark mode')).toBe(true);
    expect(isBigTask('x'.repeat(500))).toBe(true);
  });
});

describe('parsePlanTitles', () => {
  it('reads the array out of a chatty reply and caps it at six steps', () => {
    expect(parsePlanTitles('Sure! ["Structure","Styling"] done')).toEqual(['Structure', 'Styling']);
    expect(parsePlanTitles(JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f', 'g']))).toHaveLength(6);
  });

  it('gives an empty list for anything that is not a list of titles', () => {
    expect(parsePlanTitles('no list here')).toEqual([]);
    expect(parsePlanTitles('[not json')).toEqual([]);
    expect(parsePlanTitles('{"a":1}')).toEqual([]);
  });
});
