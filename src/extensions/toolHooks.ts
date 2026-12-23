/**
 * The small piece that connects a tool call to the person's hooks: run the "before a tool runs" hooks and stop the
 * call when one blocks it, then run the "after a tool runs" hooks with the outcome. Hooks never throw into the caller.
 */
import { runHooks, blockedToolMessage } from './hookRunner';

/** Runs the hooks for a tool that is about to run. Throws a plain explanation when a hook blocks the call. */
export async function beforeToolCall(tool: string, args: Record<string, unknown>, conversationId: string): Promise<void> {
  const summary = await runHooks('pre_tool_call', { tool, arguments: args, conversationId });
  if (summary.blocked) throw new Error(blockedToolMessage(summary, tool));
}

/** Runs the hooks after a tool ran (or failed). The hooks cannot change the result. */
export async function afterToolCall(tool: string, ok: boolean, conversationId: string): Promise<void> {
  await runHooks('post_tool_call', { tool, ok, conversationId });
}
