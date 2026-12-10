/**
 * One member's turn when it has tools. The model asks for a tool in its reply (<tool_call> form); each request is run through
 * `run`, which the runner binds to runGatedTool, so the approval policy and the audit log apply. A tool the member was not
 * given is refused here as well, so the member's list is enforced at the boundary and not only in its prompt.
 */
import { parseToolCallsFromText } from '../services/toolCallParsing';
import { toolErrorResult } from '../services/tools/toolResult';
import type { ToolCall, ToolResult } from '../services/tools/types';
import { TeamReplyError } from './orchestrator';
import type { TeamMember } from './types';

export interface MemberTurnDeps {
  /** One model call with the member's system prompt. */
  ask: (system: string, prompt: string) => Promise<string>;
  /** Runs one tool call through the gate for this chat. */
  run: (call: ToolCall, chatId: string | undefined) => Promise<ToolResult>;
}

/** Tool calls a member may make in one turn before its reply must be final. */
export const MAX_MEMBER_STEPS = 4;

const outcome = (r: ToolResult): string => (r.error ? `error: ${r.error}` : r.content);

/**
 * Asks the member, runs any tool calls it makes, and returns the first reply with no tool call. A member that keeps asking
 * for tools past MAX_MEMBER_STEPS is an error, not a silent pass.
 */
export interface MemberTurnContext extends MemberTurnDeps {
  system: string;
  chatId: string | undefined;
}

export async function runMemberTurn(member: TeamMember, prompt: string, ctx: MemberTurnContext): Promise<string> {
  const { system, chatId, ask, run } = ctx;
  let context = prompt;
  for (let step = 0; step < MAX_MEMBER_STEPS; step++) {
    const reply = await ask(system, context);
    const { cleanText, toolCalls } = parseToolCallsFromText(reply);
    if (toolCalls.length === 0) return reply.trim();
    const results: string[] = [];
    for (const call of toolCalls) {
      const result = member.tools.includes(call.name)
        ? await run(call, chatId)
        : toolErrorResult(call, new Error(`The "${call.name}" tool is not one of this member's tools, so it was not run.`), Date.now());
      results.push(`${call.name} -> ${outcome(result)}`);
    }
    context = `${context}\n\n${cleanText.trim()}\n\nTool results:\n${results.join('\n')}`;
  }
  throw new TeamReplyError(`${member.name} kept asking for tools and did not give a reply.`);
}
