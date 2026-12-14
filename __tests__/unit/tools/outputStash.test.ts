import { stashOutput, runReadToolOutput, clearStash } from '../../../src/services/tools/outputStash';
import { toolResultModelContent, MAX_TOOL_RESULT_CHARS } from '../../../src/services/tools/toolResult';

describe('big tool results kept aside', () => {
  beforeEach(() => clearStash());

  it('keeps a cut-off result and names its id for the model', () => {
    const rows = Array.from({ length: 4000 }, (_, i) => `row ${i} value ${i * 2}`).join('\n');
    const big = `${rows}\nTOTAL owed 42`;
    expect(big.length).toBeGreaterThan(MAX_TOOL_RESULT_CHARS);
    const text = toolResultModelContent({ toolCallId: 't1', name: 'read_file', content: big, status: 'ok' } as any);
    const id = /kept as "(out-\d+)"/.exec(text)![1];
    expect(runReadToolOutput({ id, query: 'total owed' })).toContain('TOTAL owed 42');
    expect(runReadToolOutput({ id, offset: 0 })).toContain('Next: offset 8000');
  });

  it('gives the same id to the same tool call', () => {
    expect(stashOutput('x', 'abc', 'c1')).toBe(stashOutput('x', 'abc', 'c1'));
  });

  it('explains an unknown id', () => {
    expect(() => runReadToolOutput({ id: 'out-99' })).toThrow('No kept result');
  });
});

describe('kept results stay bounded', () => {
  beforeEach(() => clearStash());

  it('forgets a tool call once its result is dropped, so a repeat call is kept again', () => {
    const first = stashOutput('x', 'first', 'call-0');
    for (let i = 1; i <= 25; i++) stashOutput('x', `r${i}`, `call-${i}`);
    expect(() => runReadToolOutput({ id: first, offset: 0 })).toThrow('No kept result');
    const again = stashOutput('x', 'first', 'call-0');
    expect(again).not.toBe(first);
    expect(runReadToolOutput({ id: again, offset: 0 })).toContain('first');
  });
});
