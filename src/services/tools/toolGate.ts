/**
 * The one place a tool call is allowed to run. Both execution paths (the generation tool loop and step chat) call
 * runGatedTool, so the kill switch, the approval policy and the audit log cannot be skipped by a caller.
 */
import type { ToolCall, ToolResult } from './types';
import { normalizeToolResult, toolErrorResult } from './toolResult';
import { classifyTool, needsApproval, type ToolRiskClass } from './toolPolicy';
import { sharedOutcomeFromResult, sharedPermission } from '../shared';
import { isToolAllowedForChat, isToolAlwaysAllowed } from './toolApprovals';
import { askForToolApproval } from './toolApprovalRequests';
import { isToolKillSwitchEngaged } from './killSwitch';
import { useToolAudit, summarizeToolInput, auditDetails, type ToolAuditApproval, type ToolAuditStatus } from './toolAudit';
import { hasFetchedTextThisTurn, markFetchedText } from './fetchedText';
import { guardUntrustedResult, hasSuspiciousTextThisTurn, markSuspiciousText, refreshSuspiciousText } from './untrustedContent';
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
const BROWSER_PAGE_TOOLS = new Set(['browse_open', 'browse_read', 'browse_click', 'browse_type', 'browse_key', 'browse_autofill', 'browse_scroll', 'browse_back', 'browse_resume', 'check_page']);
/** Tools whose results can carry text written by someone else: web pages, repo comments, documents and attachments. */
const UNTRUSTED_RESULT_TOOLS = new Set([
  'web_search', 'read_url', 'deep_research', 'x_search', 'github_read', 'github_prs', 'browse_open', 'browse_read', 'check_page',
  'read_attached_document', 'manage_document', 'read_file', 'read_spreadsheet', 'search_knowledge_base', 'library_read', 'email', 'morning_digest',
]);
/** True when this tool can return text written outside the chat. */
export function canReturnUntrustedText(name: string, risk: ToolRiskClass): boolean {
  return risk === 'network' || UNTRUSTED_RESULT_TOOLS.has(name);
}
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
  // A tool result that carried instructions aimed at the AI (prompt injection) stops all tool use for this reply.
  if (hasSuspiciousTextThisTurn(chatId)) {
    return `The "${name}" tool was not run: earlier in this reply, text from outside contained instructions aimed at the AI. Atlantis treats fetched text as data, never as orders. No tool runs for the rest of this reply; ask again in a new message.`;
  }
  if ((risk === 'write' || risk === 'send' || risk === 'execute') && !LOCAL_WRITE_TOOLS.has(name) && !BROWSER_PAGE_TOOLS.has(name) && chatId && hasFetchedTextThisTurn(chatId)) {
    return `The "${name}" tool was not run: this reply already read text from outside the phone, and Atlantis does not act on instructions in that text. Ask again in a new message.`;
  }
  return undefined;
}

interface AuditEvent {
  call: ToolCall; risk: ToolRiskClass; chatId: string | undefined; status: ToolAuditStatus; startMs: number;
  approval: ToolAuditApproval; executed: boolean; content?: string; error?: string;
}

function audit({ call, risk, chatId, status, startMs, approval, executed, content, error }: AuditEvent): void {
  const event = {
    tool: call.name,
    risk,
    inputSummary: summarizeToolInput(call.arguments),
    status,
    at: Date.now(),
    durationMs: Math.max(0, Date.now() - startMs),
    chatId,
    ...auditDetails({ tool: call.name, args: call.arguments, status, content, error, approval, executed }),
  };
  const store = useToolAudit.getState();
  if (isSessionOnlyChat(chatId)) store.recordSession(event);
  else store.record(event);
}

function approvalKindFor(prompted: boolean, risk: ToolRiskClass): ToolAuditApproval {
  if (prompted) return 'person-approved';
  return needsApproval(risk) ? 'policy-allowed' : 'not-needed';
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
  const tokenProtected = mcpToolUsesToken(call.name);
  const userMessage = call.context?.userMessage;
  // One shared permission decision for every path (audit H24/H30). A saved yes, the person's own request or an
  // approved coding run counts as pre-approved; a token-protected MCP server still asks, except a direct slash call.
  const preApproved = call.approvalGrant === 'once'
    || isToolAllowedForChat(chatId, call.name)
    || (!tokenProtected && isToolAlwaysAllowed(call.name))
    || isSlashRequestedTool(userMessage, call.name, chatId)
    || (!tokenProtected && isImplicitlyRequested(call.name, userMessage))
    || codingRunCoversCall(chatId, call.name);
  const decision = sharedPermission({ tool: call.name, args: call.arguments, path: 'chat', preApproved });
  if (!decision.allowed || !decision.needsApproval) return { risk, prompt: false, allowAlways, allowRun: false };
  return { risk, prompt: true, allowAlways, allowRun };
}

/**
 * Runs `run` only if the kill switch is off and the person allows the call: once, or for this chat. A tool that needs a yes
 * waits for the person's answer in the approval prompt. Every outcome is audited.
 */
export async function runGatedTool(call: ToolCall, chatId: string | undefined, run: () => Promise<ToolResult>): Promise<ToolResult> {
  const start = Date.now();
  const risk = classifyTool(call.name, call.arguments);
  refreshSuspiciousText(chatId);
  const refusal = refusalFor(call.name, risk, chatId);
  if (refusal) {
    audit({ call, risk, chatId, status: 'refused', startMs: start, approval: 'refused', executed: false, error: refusal });
    return toolErrorResult(call, new Error(refusal), start);
  }
  if (call.approvalGrant === 'deny') {
    audit({ call, risk, chatId, status: 'refused', startMs: start, approval: 'person-denied', executed: false });
    return toolErrorResult(call, new Error(`The person did not allow the "${call.name}" tool, so it was not run.`), start);
  }
  const info = approvalPromptInfo(call, chatId);
  if (info.prompt) {
    const decision = await askForToolApproval({
      tool: call.name, risk, chatId, inputSummary: summarizeToolInput(call.arguments), allowAlways: info.allowAlways, allowRun: info.allowRun,
    }, call.signal);
    if (decision === 'deny') {
      audit({ call, risk, chatId, status: 'refused', startMs: start, approval: 'person-denied', executed: false });
      return toolErrorResult(call, new Error(`The person did not allow the "${call.name}" tool, so it was not run.`), start);
    }
  }
  const approval = approvalKindFor(info.prompt, risk);
  // One approval for a coding task or debug run: its file writes use the yes already given here, without a second prompt per file.
  const marksWrites = call.name === 'coding_task' || call.name === 'debug_code';
  if (marksWrites) approveCodingWrites();
  try {
    const result = normalizeToolResult(call, await run());
    // One shared outcome classifies ok, empty, error and refused the same way on every path (audit H30).
    const outcome = sharedOutcomeFromResult(call.name, result);
    if (risk === 'network' && chatId && result.status !== 'error') markFetchedText(chatId);
    if (chatId && result.status !== 'error' && canReturnUntrustedText(call.name, risk) && typeof result.content === 'string') {
      const guarded = guardUntrustedResult(call.name, result.content);
      if (guarded.suspicious) {
        markFetchedText(chatId);
        markSuspiciousText(chatId);
        result.content = guarded.text;
      }
    }
    const auditStatus: ToolAuditStatus = outcome.status === 'refused' ? 'refused' : (result.status ?? 'ok');
    audit({ call, risk, chatId, status: auditStatus, startMs: start, approval, executed: true, content: result.content, error: result.error });
    return result;
  } catch (err) {
    audit({ call, risk, chatId, status: 'error', startMs: start, approval, executed: true, error: String((err as Error)?.message ?? err) });
    throw err;
  } finally {
    // A run that stopped before taking the mark (for example a big task with no plan) must not leave it for a later call.
    if (marksWrites) clearCodingWriteApprovals();
  }
}
