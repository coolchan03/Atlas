/**
 * The one place a tool call is allowed to run. Both execution paths (the generation tool loop and step chat) call
 * runGatedTool, so the kill switch, the approval policy and the audit log cannot be skipped by a caller.
 */
import type { ToolCall, ToolResult } from './types';
import { normalizeToolResult, toolErrorResult } from './toolResult';
import { classifyTool, needsApproval, type ToolRiskClass } from './toolPolicy';
import { isToolAllowedForChat, isToolAlwaysAllowed } from './toolApprovals';
import { askForToolApproval } from './toolApprovalRequests';
import { isToolKillSwitchEngaged } from './killSwitch';
import { useToolAudit, summarizeToolInput, type ToolAuditStatus } from './toolAudit';
import { hasFetchedTextThisTurn, markFetchedText } from './fetchedText';
import { isSessionOnlyChat, SESSION_ONLY_BACKGROUND_TOOL_IDS } from './chatPrivacy';

function refusalFor(name: string, risk: ToolRiskClass, chatId: string | undefined): string | undefined {
  if (isSessionOnlyChat(chatId) && SESSION_ONLY_BACKGROUND_TOOL_IDS.has(name)) {
    return 'Role tools use one device-wide saved task runner, so they are unavailable in private or protected chats.';
  }
  if (isToolKillSwitchEngaged()) return 'Tool use is turned off by the kill switch, so the tool was not run.';
  if ((risk === 'write' || risk === 'send') && chatId && hasFetchedTextThisTurn(chatId)) {
    return `The "${name}" tool was not run: this reply already read text from outside the phone, and Atlantis does not act on instructions in that text. Ask again in a new message.`;
  }
  return undefined;
}

interface AuditEvent { call: ToolCall; risk: ToolRiskClass; chatId: string | undefined; status: ToolAuditStatus; startMs: number }

function audit({ call, risk, chatId, status, startMs }: AuditEvent): void {
  const event = {
    tool: call.name,
    risk,
    inputSummary: summarizeToolInput(call.arguments),
    status,
    at: Date.now(),
    durationMs: Math.max(0, Date.now() - startMs),
    chatId,
  };
  const store = useToolAudit.getState();
  if (isSessionOnlyChat(chatId)) store.recordSession(event);
  else store.record(event);
}

/**
 * Runs `run` only if the kill switch is off and the person allows the call: once, or for this chat. A tool that needs a yes
 * waits for the person's answer in the approval prompt. Every outcome is audited.
 */
export async function runGatedTool(call: ToolCall, chatId: string | undefined, run: () => Promise<ToolResult>): Promise<ToolResult> {
  const start = Date.now();
  const risk = classifyTool(call.name, call.arguments);
  const refusal = refusalFor(call.name, risk, chatId);
  if (refusal) {
    audit({ call, risk, chatId, status: 'refused', startMs: start });
    return toolErrorResult(call, new Error(refusal), start);
  }
  if (needsApproval(risk) && !isToolAllowedForChat(chatId, call.name) && !isToolAlwaysAllowed(call.name)) {
    const decision = await askForToolApproval({ tool: call.name, risk, chatId, inputSummary: summarizeToolInput(call.arguments) }, call.signal);
    if (decision === 'deny') {
      audit({ call, risk, chatId, status: 'refused', startMs: start });
      return toolErrorResult(call, new Error(`The person did not allow the "${call.name}" tool, so it was not run.`), start);
    }
  }
  try {
    const result = normalizeToolResult(call, await run());
    if (risk === 'network' && chatId && result.status !== 'error') markFetchedText(chatId);
    audit({ call, risk, chatId, status: result.status ?? 'ok', startMs: start });
    return result;
  } catch (err) {
    audit({ call, risk, chatId, status: 'error', startMs: start });
    throw err;
  }
}
