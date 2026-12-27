/** Tool metadata for debug_code, kept in a leaf module so the tool registry does not import the debug runner. */
import type { ToolDefinition } from '../services/tools/types';

export const DEBUG_TOOL_SPECS: ToolDefinition[] = [{
  id: 'debug_code',
  name: 'debug_code',
  displayName: 'Debug code',
  description: 'Find and fix a bug properly: reproduce it with a saved test suite, list likely root causes with evidence, fix one cause at a time and prove the fix by running the tests again. Use it when code throws an error, a test fails or the code does the wrong thing. The user approves first, because it writes files.',
  icon: 'tool',
  parameters: {
    error: { type: 'string', description: 'The error message, stack trace, failing test output or a description of the wrong behaviour', required: true },
    task: { type: 'string', description: 'Optional. What the code should do' },
    test_command: { type: 'string', description: 'Optional. The name of a saved test suite (save one with run_code and save_as) that shows the bug, or on the Windows app a test command such as npm test or pytest tests/test_cart.py. Without one the fix is not proven.' },
  },
}];
