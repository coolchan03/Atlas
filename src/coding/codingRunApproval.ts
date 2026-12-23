/**
 * One approval for a coding run. When the person taps "Allow all in this chat", the coding chat may use its own tools
 * (write files, run checks, edit documents and run shell commands) without asking again. Sending outside the phone,
 * GitHub changes, MCP servers and machine-control tools still ask every time.
 */
import { isCodingConversation } from './codingChat';
import { isMcpToolName } from '../mcp/toolExtension';
import { isCodingRunGranted } from '../services/tools/toolApprovals';

/** The built-in tools a coding run approval covers. GitHub changes, machine controls and MCP tools are not in this list. */
const CODING_RUN_TOOLS = new Set([
  'coding_task', 'coding_tasks', 'write_file', 'manage_document', 'list_files', 'read_file', 'search_code',
  'update_project_document', 'create_web_page', 'build_mini_app', 'run_code', 'run_checks', 'check_page',
  'run_shell', 'debug_code', 'step_plan', 'work_plan', 'web_search', 'read_url',
]);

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
    const state = (require('../stores/agentStore') as typeof import('../stores/agentStore')).useAgentStore.getState();
    const { resolveEffectiveContext } = require('../agents/effectiveAgent') as typeof import('../agents/effectiveAgent');
    const ctx = resolveEffectiveContext({ chat: conv, project: project ?? null, agents: state.agents, activeAgentId: state.activeAgentId, archivedAgents: state.archivedAgents ?? {} });
    return isCodingConversation(conv, project, ctx.agentId);
  } catch {
    return false;
  }
}

/** Tools a coding run approval covers: only the listed coding tools, never an MCP, GitHub or machine-control tool. */
export function runGrantCoversTool(name: string): boolean {
  if (isMcpToolName(name)) return false;
  return CODING_RUN_TOOLS.has(name);
}

/** True when this call runs without a prompt because the chat has a run approval that covers it. */
export function codingRunCoversCall(chatId: string | undefined, tool: string): boolean {
  return !!chatId && isCodingChatId(chatId) && isCodingRunGranted(chatId) && runGrantCoversTool(tool);
}
