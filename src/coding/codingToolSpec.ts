/**
 * The coding_task tool definition, kept apart from the coding engine so the tool registry does not import the engine at load.
 * The engine and the tool gate form an import cycle; a direct registry import of the engine made the web build read the
 * coding tool before this definition was ready.
 */
import type { ToolDefinition } from '../services/tools/types';

export const CODING_TOOL_DEF: ToolDefinition = {
  id: 'coding_task',
  name: 'coding_task',
  displayName: 'Write code',
  description: 'Write code or text files for a task into the workspace. Each file is saved to disk; the chat only gets the paths and a one-line summary. The user approves first.',
  icon: 'code',
  parameters: {
    task: { type: 'string', description: 'What to build, in full: the files wanted and what each should do', required: true },
    remember: { type: 'string', description: 'Optional. A short note to keep for this project, such as a decision or a past failure. Later coding tasks in this project read it.' },
    test_first: { type: 'boolean', description: 'Optional. Write a failing test first, then code until the test command passes (up to 3 tries).' },
    test_command: { type: 'string', description: 'When test_first is on: the name of a saved test suite (save one with run_code and save_as), or on the Windows app a command such as npm test or pytest, run in the work folder after each try (exit code 0 passes).' },
    review: { type: 'boolean', description: 'Optional. After writing, review the files for bugs and missing pieces and fix what the review finds (up to 2 rounds). Use it for anything more than a small change.' },
  },
};
