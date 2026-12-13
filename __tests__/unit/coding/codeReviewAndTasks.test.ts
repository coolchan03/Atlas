import { applyAction, formatSteps, runCodingTasksTool } from '../../../src/coding/codingTaskList';
import { parseFindings, quickFindings, reviewCodingRun } from '../../../src/coding/codeReview';

describe('coding task list', () => {
  it('sets steps from lines, starts the first, and moves on when one is done', () => {
    let steps = applyAction([], { action: 'set', steps: '1. Read the code\n- Write the screen\nAdd tests' });
    expect(steps.map((s) => s.text)).toEqual(['Read the code', 'Write the screen', 'Add tests']);
    expect(steps[0].state).toBe('doing');
    steps = applyAction(steps, { action: 'done', step: 1 });
    expect(steps.map((s) => s.state)).toEqual(['done', 'doing', 'todo']);
    expect(formatSteps(steps)).toContain('1 of 3 done');
  });

  it('refuses a step that does not exist and an unknown action', () => {
    expect(() => applyAction([], { action: 'done', step: 2 })).toThrow('There is no step 2');
    expect(() => applyAction([], { action: 'jump' })).toThrow('Unknown action');
  });

  it('keeps one list per chat', () => {
    runCodingTasksTool({ action: 'set', steps: 'A\nB' }, 'chat-1');
    expect(runCodingTasksTool({ action: 'show' }, 'chat-2')).toBe('The task list is empty.');
    expect(runCodingTasksTool({ action: 'show' }, 'chat-1')).toContain('[>] 1. A');
  });
});

describe('code review loop', () => {
  it('reads findings and ignores an unreadable reply', () => {
    expect(parseFindings('{"findings":[{"file":"a.ts","problem":"crashes on empty input"}]}')[0].text).toBe('a.ts: crashes on empty input');
    expect(parseFindings('looks fine')).toEqual([]);
  });

  it('flags keys and long files without a model', () => {
    const long = Array(510).fill('x').join('\n');
    const ids = quickFindings([{ path: 'k.ts', content: `const k = "ghp_${'a'.repeat(36)}"`, summary: '' }, { path: 'big.ts', content: long, summary: '' }]).map((f) => f.id);
    expect(ids).toEqual(['secret:k.ts', 'size:big.ts']);
  });

  it('fixes once and reports clean when the second review finds nothing', async () => {
    const replies = ['{"findings":[{"file":"a.ts","problem":"off by one"}]}', '{"findings":[]}'];
    const fix = jest.fn(async () => undefined);
    const line = await reviewCodingRun('count items', { ask: async () => replies.shift() ?? '', fix, files: async () => [{ path: 'a.ts', content: 'x', summary: '' }] });
    expect(fix).toHaveBeenCalledTimes(1);
    expect(line).toBe('Review: fixed 1 problem, and the last review found none.');
  });

  it('stops after two rounds and lists what is still open', async () => {
    const line = await reviewCodingRun('t', { ask: async () => '{"findings":[{"problem":"still wrong"}]}', fix: async () => undefined, files: async () => [] });
    expect(line).toContain('still open after 2 rounds');
    expect(line).toContain('- still wrong');
  });
});
