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
