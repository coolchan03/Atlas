import { argsWithAliases, toolCallSchemaProblem } from '../../../src/services/tools/toolSchema';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';

describe('tool call arguments with the model\'s aliases', () => {
  const writeFile = AVAILABLE_TOOLS.find((t) => t.name === 'write_file');

  it('counts a usual alternative name as the declared parameter, the way arg() reads it', () => {
    if (!writeFile) throw new Error('write_file tool is missing');
    const out = argsWithAliases({ filename: 'notes.txt', text: 'hi' }, writeFile);
    expect(out.path).toBe('notes.txt');
    expect(out.content).toBe('hi');
  });

  it('does not refuse a call that only uses an alias for a required parameter', () => {
    expect(toolCallSchemaProblem({ id: 'x', name: 'write_file', arguments: { filename: 'notes.txt', content: 'hi' } })).toBeNull();
  });
});
