import { executeToolCall } from '../../../src/services/tools/handlers';

it('a tool given no value or the wrong kind of value says which one, not a program error', async () => {
  for (const args of [{}, { expression: { nested: 1 } }, { expression: 42 }]) {
    const result = await executeToolCall({ name: 'calculator', arguments: args });
    expect(result.error).toContain('The "calculator" tool was not run');
    expect(result.error).not.toMatch(/undefined|is not a function/);
  }
});
