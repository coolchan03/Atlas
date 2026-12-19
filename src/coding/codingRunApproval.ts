/**
 * One approval for a coding run. When the person taps "Allow for this run", the coding chat may use its own tools
 * (write files, run checks, edit documents and run shell commands) without asking again. Sending outside the phone,
 * GitHub changes, MCP servers and machine-control tools still ask every time.
 */
import { isCodingConversation } from './codingChat';
import { isMcpToolName } from '../mcp/toolExtension';
import { classifyTool } from '../services/tools/toolPolicy';
import { isCodingRunGranted } from '../services/tools/toolApprovals';

/** True when this chat runs on the Coder as a normal coding chat: not private, and in a coding or GitHub project. */
export function isCodingChatId(chatId: string | undefined): boolean {
  if (!chatId) return false;
  try {
    const { useChatStore } = require('../stores/chatStore') as typeof import('../stores/chatStore');
    const conv = useChatStore.getState().conversations.find((c: { id: string }) => c.id === chatId);
    if (!conv || conv.isPrivate) return false;
    const project = conv.projectId
      ? (require('../stores/projectStore') as typeof import('../stores/projectStore')).useProjectStore.getState().getProject(conv.projectId)
      : null;
    return isCodingConversation(conv, project);
  } catch {
    return false;
  }
}

/** Tools a coding run approval covers: built-in tools that do not send, and no MCP server tool. */
export function runGrantCoversTool(name: string): boolean {
  if (isMcpToolName(name)) return false;
  return classifyTool(name) !== 'send';
}

/** True when this call runs without a prompt because the chat has a run approval that covers it. */
export function codingRunCoversCall(chatId: string | undefined, tool: string): boolean {
  return !!chatId && isCodingChatId(chatId) && isCodingRunGranted(chatId) && runGrantCoversTool(tool);
}
