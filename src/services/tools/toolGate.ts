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
import { isMcpToolName, mcpToolUsesToken } from '../../mcp/toolExtension';
import { isImplicitlyRequested } from './implicitApproval';
import { calledSlashTool } from './slashCommands';
import { chatSkills } from '../../skills/agentSkills';
import { useSkills } from '../../skills/skillsStore';
import { useChatStore } from '../../stores/chatStore';
import { codingRunCoversCall, isCodingChatId, runGrantCoversTool } from '../../coding/codingRunApproval';
import { approveCodingWrites, clearCodingWriteApprovals } from '../../coding/codingWriteApproval';

/** Tools that only write local project files. A fetched page cannot order an action out, so these local writers stay allowed after a read. */
const LOCAL_WRITE_TOOLS = new Set(['coding_task', 'create_web_page', 'build_mini_app', 'manage_document']);
/** Browser page steps: the person asked the browser to open and use a site, so a page read does not block clicking or typing in it. */
const BROWSER_PAGE_TOOLS = new Set(['browse_open', 'browse_read', 'browse_click', 'browse_type', 'browse_key', 'browse_autofill', 'browse_scroll', 'browse_back', 'check_page']);
/** True when the message is a direct slash call to this offered tool that is not a skill. */
function isSlashRequestedTool(message: string | undefined, name: string, chatId: string | undefined): boolean {
  if (!message) return false;
  const chat = chatId ? useChatStore.getState().conversations.find((c) => c.id === chatId) : undefined;
  const skills = chat ? chatSkills(chat) : useSkills.getState().skills;
  const tool = calledSlashTool(message, undefined, skills);
  return !!tool && tool.id === name;
}

function refusalFor(name: string, risk: ToolRiskClass, chatId: string | undefined): string | undefined {
  if (isSessionOnlyChat(chatId) && SESSION_ONLY_BACKGROUND_TOOL_IDS.has(name)) {
    return 'Role tools use one device-wide saved task runner, so they are unavailable in private or protected chats.';
  }
  if (isSessionOnlyChat(chatId) && isMcpToolName(name)) {
    return 'MCP tools send text to outside servers, so they are unavailable in private or protected chats.';
  }
  if (isToolKillSwitchEngaged()) return 'Tool use is turned off by the kill switch, so the tool was not run.';
  if ((risk === 'write' || risk === 'send' || risk === 'execute') && !LOCAL_WRITE_TOOLS.has(name) && !BROWSER_PAGE_TOOLS.has(name) && chatId && hasFetchedTextThisTurn(chatId)) {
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

export interface ApprovalPromptInfo {
  risk: ToolRiskClass;
  /** True when this call must stop and ask the person before it runs. */
  prompt: boolean;
  allowAlways: boolean;
  /** True in a coding chat when one tap can allow this whole coding run (built-in tools that do not send). */
  allowRun: boolean;
}

/**
 * Whether a call needs a prompt right now. One place for the rules: kill switch and refusals, read tools (calculator,
 * date and other harmless tools never ask), a chat or always yes, a tool the person's own message clearly asked for,
 * and a batch decision already made for this call. Token-protected MCP servers always ask, except for a slash call to that offered tool.
 */
export function approvalPromptInfo(call: ToolCall, chatId: string | undefined): ApprovalPromptInfo {
  const risk = classifyTool(call.name, call.arguments);
  const allowAlways = risk !== 'send' && !mcpToolUsesToken(call.name);
  const allowRun = isCodingChatId(chatId) && runGrantCoversTool(call.name);
  if (refusalFor(call.name, risk, chatId)) return { risk, prompt: false, allowAlways, allowRun: false };
  if (!needsApproval(risk) || call.approvalGrant) return { risk, prompt: false, allowAlways, allowRun: false };
  if (isToolAllowedForChat(chatId, call.name)) return { risk, prompt: false, allowAlways, allowRun: false };
  const tokenProtected = mcpToolUsesToken(call.name);
  if (!tokenProtected && isToolAlwaysAllowed(call.name)) return { risk, prompt: false, allowAlways, allowRun: false };
  const userMessage = call.context?.userMessage;
  // A slash call to an offered tool runs without a second prompt: typing its name is the person's own request.
  if (isSlashRequestedTool(userMessage, call.name, chatId)) return { risk, prompt: false, allowAlways, allowRun: false };
  if (!tokenProtected && isImplicitlyRequested(call.name, userMessage)) return { risk, prompt: false, allowAlways, allowRun: false };
  // A coding chat approved once for this run keeps going with its own tools, without a prompt for each step.
  if (codingRunCoversCall(chatId, call.name)) return { risk, prompt: false, allowAlways, allowRun: false };
  return { risk, prompt: true, allowAlways, allowRun };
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
  if (call.approvalGrant === 'deny') {
    audit({ call, risk, chatId, status: 'refused', startMs: start });
    return toolErrorResult(call, new Error(`The person did not allow the "${call.name}" tool, so it was not run.`), start);
  }
  const info = approvalPromptInfo(call, chatId);
  if (info.prompt) {
    const decision = await askForToolApproval({
      tool: call.name, risk, chatId, inputSummary: summarizeToolInput(call.arguments), allowAlways: info.allowAlways, allowRun: info.allowRun,
    }, call.signal);
    if (decision === 'deny') {
      audit({ call, risk, chatId, status: 'refused', startMs: start });
      return toolErrorResult(call, new Error(`The person did not allow the "${call.name}" tool, so it was not run.`), start);
    }
  }
  // One approval for a coding task or debug run: its file writes use the yes already given here, without a second prompt per file.
  const marksWrites = call.name === 'coding_task' || call.name === 'debug_code';
  if (marksWrites) approveCodingWrites();
  try {
    const result = normalizeToolResult(call, await run());
    if (risk === 'network' && chatId && result.status !== 'error') markFetchedText(chatId);
    audit({ call, risk, chatId, status: result.status ?? 'ok', startMs: start });
    return result;
  } catch (err) {
    audit({ call, risk, chatId, status: 'error', startMs: start });
    throw err;
  } finally {
    // A run that stopped before taking the mark (for example a big task with no plan) must not leave it for a later call.
    if (marksWrites) clearCodingWriteApprovals();
  }
}
