/**
 * The chat tool that sends a task to OpenClaw on the person's computer. Settings (address, token, agent) live in
 * openclawSettings.ts. Not a read tool, so every call asks the person first, because the task leaves the phone.
 */
import type { ToolDefinition } from '../tools/types';
import { askSavedOpenClaw } from './openclawSettings';

export const OPENCLAW_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'ask_openclaw',
    name: 'ask_openclaw',
    displayName: 'Ask OpenClaw on your computer',
    icon: 'monitor',
    description:
      'Send one task to OpenClaw running on the person\'s own computer, on their home network, and return its reply. Use it when the task needs the computer (its agent, its files or its tools). The task text is sent to that computer only.',
    parameters: {
      task: { type: 'string', description: 'The task, in plain words, with everything OpenClaw needs to do it', required: true },
    },
  },
];

const SYSTEM = 'You are the assistant of the person who owns this computer. Answer briefly and plainly.';

/** Runs the tool: one request to the saved gateway. A refusal or an unreachable computer comes back as text the model can read. */
export async function runOpenClawTool(args: Record<string, unknown>): Promise<string> {
  const task = String(args.task ?? '').trim();
  if (!task) throw new Error('Missing required parameter: task');
  const result = await askSavedOpenClaw([{ role: 'system', content: SYSTEM }, { role: 'user', content: task }]);
  return result.ok ? result.text : `OpenClaw could not answer (${result.reason}): ${result.message}`;
}
