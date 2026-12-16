/**
 * The one place a tool call is allowed to run. Both execution paths (the generation tool loop and step chat) call
 * runGatedTool, so the kill switch, the approval policy and the audit log cannot be skipped by a caller.
 */
import type { ToolCall, ToolResult } from './types';
import { normalizeToolResult, toolErrorResult } from './toolResult';
import { classifyTool, needsApproval, type ToolRiskClass } from './toolPolicy';
import { isToolAllowedForChat } from './toolApprovals';
import { isToolKillSwitchEngaged } from './killSwitch';
import { useToolAudit, summarizeToolInput, type ToolAuditStatus } from './toolAudit';
import { hasFetchedTextThisTurn, markFetchedText } from './fetchedText';

function refusalFor(name: string, risk: ToolRiskClass, chatId: string | undefined): string | undefined {
  if (isToolKillSwitchEngaged()) return 'Tool use is turned off by the kill switch, so the tool was not run.';
  if (needsApproval(risk) && !isToolAllowedForChat(chatId, name)) {
    return `The "${name}" tool needs the person's yes for this chat (${risk}), so it was not run.`;
  }
  if ((risk === 'write' || risk === 'send') && chatId && hasFetchedTextThisTurn(chatId)) {
    return `The "${name}" tool was not run: this reply already read text from outside the phone, and Atlas does not act on instructions in that text. Ask again in a new message.`;
  }
  return undefined;
}

interface AuditEvent { call: ToolCall; risk: ToolRiskClass; chatId: string | undefined; status: ToolAuditStatus; startMs: number }

function sessionOnly(chatId: string | undefined): boolean {
  if (!chatId) return false;
  try {
    const chat = require('../../stores/chatStore').useChatStore.getState().conversations.find((item: { id: string }) => item.id === chatId);
    if (!chat) return true;
    if (chat.isPrivate || chat.pinVerifier || chat.protectedBlob) return true;
    if (!chat.projectId) return false;
    const project = require('../../stores/projectStore').useProjectStore.getState().getProject(chat.projectId);
    return !project || !!project.pinVerifier || !!project.protectedBlob;
  } catch { return true; }
}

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
  if (sessionOnly(chatId)) store.recordSession(event);
  else store.record(event);
}

/** Runs `run` only if the kill switch is off and the person allowed this risk class for the chat. Every outcome is audited. */
export async function runGatedTool(call: ToolCall, chatId: string | undefined, run: () => Promise<ToolResult>): Promise<ToolResult> {
  const start = Date.now();
  const risk = classifyTool(call.name);
  const refusal = refusalFor(call.name, risk, chatId);
  if (refusal) {
    audit({ call, risk, chatId, status: 'refused', startMs: start });
    return toolErrorResult(call, new Error(refusal), start);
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
