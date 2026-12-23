/**
 * One member's turn. The app runner passes `pipeline`, which runs the turn through the main chat tool loop
 * (nativeMemberTurn.ts): native schemas, schema checks, the approval gate, receipts and the member's own budget, with no
 * text tool-call format and no four-round ceiling. The older text `<tool_call>` adapter is kept for callers and tests
 * that pass `ask` and `run` directly; it now also enforces each member's scope and uses saved receipts for replay.
 */
import { parseToolCallsFromText } from '../services/toolCallParsing';
import { toolErrorResult } from '../services/tools/toolResult';
import { classifyTool } from '../services/tools/toolPolicy';
import type { ToolCall, ToolResult } from '../services/tools/types';
import { argsHash, receiptPreview } from '../roles/roleReceipts';
import { TeamReplyError } from './orchestrator';
import type { RunJournal } from './journal';
import { checkScopedCall, scopeForMember, toolReceiptKey, type ScopedMember } from './scope';
import type { TeamMember, TeamReceipt } from './types';

export interface MemberTurnDeps {
  /** One model call with the member's system prompt. Required only without a pipeline. */
  ask?: (system: string, prompt: string) => Promise<string>;
  /** Runs one tool call through the gate for this chat. Required only without a pipeline. */
  run?: (call: ToolCall, chatId: string | undefined) => Promise<ToolResult>;
}

/** Tool calls a member may make in one text-adapter turn before its reply must be final. Also the default budget. */
export const MAX_MEMBER_STEPS = 12;

const outcome = (r: ToolResult): string => (r.error ? `error: ${r.error}` : r.content);

/**
 * Asks the member, runs any tool calls it makes, and returns the first reply with no tool call. A member that keeps
 * asking for tools past its budget is an error, not a silent pass.
 */
export interface MemberTurnContext extends MemberTurnDeps {
  system: string;
  chatId: string | undefined;
  /** The shared tool pipeline. When set, it replaces the text adapter completely for this turn. */
  pipeline?: (member: TeamMember, prompt: string) => Promise<string>;
  /** Stable key for this turn, for receipt replay in the text adapter. */
  stepKey?: string;
  journal?: RunJournal;
  /** True when the team's project is protected: no tools are allowed. */
  blockAll?: boolean;
  isAborted?: () => boolean;
}

function textReceipt(args: { prefix: string; index: number; member: TeamMember; call: ToolCall; result: ToolResult }): TeamReceipt {
  const { prefix, index, member, call, result } = args;
  const failed = result.status === 'error' || !!result.error;
  const refused = failed && /did not allow|not allow|refused|not one of this member|not approved/i.test(result.error ?? '');
  return {
    id: `${prefix}-${index}`, key: toolReceiptKey(prefix, index, { name: call.name, args: call.arguments }),
    memberId: member.id, tool: call.name, argsHash: argsHash(call.arguments), risk: classifyTool(call.name, call.arguments),
    status: failed ? (refused ? 'refused' : 'error') : 'ok', at: new Date().toISOString(),
    resultPreview: receiptPreview(result.error ?? result.content), resultContent: result.content,
  };
}

/** One tool call in the text adapter: scope check first, then a saved receipt or a real run. */
async function runOneCall(args: {
  call: ToolCall; member: TeamMember; scope: ScopedMember; ctx: MemberTurnContext; prefix: string; index: number; chatId: string | undefined; run: NonNullable<MemberTurnDeps['run']>;
}): Promise<ToolResult> {
  const { call, member, scope, ctx, prefix, index, chatId, run } = args;
  const check = checkScopedCall(member, scope, call);
  if (!check.ok) return toolErrorResult(call, new Error(check.reason), Date.now());
  const cached = ctx.journal?.receiptFor(toolReceiptKey(prefix, index, { name: call.name, args: call.arguments }), argsHash(call.arguments));
  if (cached) return { name: call.name, content: cached.resultContent ?? cached.resultPreview, status: 'ok', durationMs: 0 };
  const result = await run(call, chatId);
  ctx.journal?.recordReceipt(textReceipt({ prefix, index, member, call, result }));
  return result;
}

export async function runMemberTurn(member: TeamMember, prompt: string, ctx: MemberTurnContext): Promise<string> {
  if (ctx.pipeline) return (await ctx.pipeline(member, prompt)).trim();
  const { system, chatId } = ctx;
  const ask = ctx.ask;
  const run = ctx.run;
  if (!ask || !run) throw new TeamReplyError(`${member.name} has no model pipeline for this turn.`);
  const scope = scopeForMember(member, { blockAll: ctx.blockAll });
  const prefix = `${member.id}:${ctx.stepKey ?? argsHash(prompt)}`;
  const deadline = Date.now() + scope.budget.maxSeconds * 1000;
  let context = prompt;
  let callIndex = 0;
  for (let step = 0; step < scope.budget.maxSteps; step++) {
    if (ctx.isAborted?.() || Date.now() > deadline) throw new TeamReplyError(`${member.name} reached its turn budget before giving a final reply.`);
    const reply = await ask(system, context);
    const { cleanText, toolCalls } = parseToolCallsFromText(reply);
    if (toolCalls.length === 0) return reply.trim();
    const results: string[] = [];
    for (const call of toolCalls) {
      callIndex += 1;
      const result = await runOneCall({ call, member, scope, ctx, prefix, index: callIndex, chatId, run });
      results.push(`${call.name} -> ${outcome(result)}`);
    }
    context = `${context}\n\n${cleanText.trim()}\n\nTool results:\n${results.join('\n')}`;
  }
  throw new TeamReplyError(`${member.name} kept asking for tools and did not give a reply.`);
}
