import type { ToolDefinition } from '../services/tools/types';

/** Runs up to four isolated helper agents that return short summaries to the main chat. */
export const DELEGATE_TOOL_SPECS: ToolDefinition[] = [{
  id: 'delegate_task',
  name: 'delegate_task',
  displayName: 'Delegate to helper agents',
  icon: 'users',
  description: 'Give one or more self-contained tasks to helper agents that work in separate chats with only read-only tools, then return their short answers. Use for independent research or reasoning that would flood this chat. Helpers cannot see this chat and cannot ask questions, so pass everything each helper needs in the goal or context. Helpers cannot change files, send messages, use the calendar or call delegate_task. Give one goal in "goal", or several in "tasks" as a JSON array of {"goal":"...","context":"..."} (at most 4).',
  parameters: {
    goal: { type: 'string', description: 'One self-contained task for a single helper' },
    context: { type: 'string', description: 'Facts, file text or wording the helpers need; used for a task that does not give its own context' },
    tasks: { type: 'string', description: 'Several helpers as a JSON array of {"goal":"...","context":"..."}; use this instead of goal' },
  },
}];
