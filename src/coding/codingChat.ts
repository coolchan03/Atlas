/**
 * Which chats write code, and who may. One agent, the Coder, is the only one that writes or runs code. A chat is a coding workspace
 * when it was started as a coding chat, when its agent is the Coder, or when it belongs to a project linked to a GitHub repository or
 * marked as a coding project. The coding-only tools are offered and executed only when the effective agent is the Coder, so a coding
 * project with another agent still cannot run code by accident. Pure: no stores, so it is easy to test.
 */
import { classifyTaskSize } from './taskSize';

export const CODER_AGENT_ID = 'coder';

/** Tools only the Coder gets. They write files, run code, or plan and review code changes. */
export const CODING_ONLY_TOOLS: readonly string[] = [
  'coding_task', 'debug_code', 'run_code', 'check_page', 'run_checks', 'run_shell', 'capture_api', 'plan_worktree', 'pr_checklist', 'build_gate_plan', 'draft_coding_rule',
];

/**
 * What the Coder always has, even when a chat or the app defaults switched them off: the plan, the search, the write, and the
 * test. run_shell is offered on the Windows app only (the tool list leaves Windows-only tools out elsewhere), so there the Coder
 * builds and runs the project's real tests; each chat still asks the person before its first command.
 */
export const CODER_CORE_TOOLS: readonly string[] = ['step_plan', 'coding_task', 'coding_tasks', 'run_code', 'run_checks', 'check_page', 'create_web_page', 'manage_document', 'list_files', 'search_code', 'run_shell', 'reverse_engineer', 'capture_api', 'git_pull_request', 'goal', 'deep_research', 'activate_skill'];

interface ChatLike { kind?: string; agentId?: string | null }
interface ProjectLike { githubRepo?: string | null; kind?: string | null }

/** True for a chat that started as a coding chat, one run by the Coder, or one inside a GitHub project or a Coding project. */
export function isCodingConversation(conv: ChatLike | null | undefined, project?: ProjectLike | null, effectiveAgentId?: string | null): boolean {
  return conv?.kind === 'coding' || (conv?.agentId ?? effectiveAgentId) === CODER_AGENT_ID || !!project?.githubRepo || project?.kind === 'coding';
}

/** True only when the effective agent for this chat is the Coder. Tool lists and the runtime gate use this same rule. */
export function canUseCodingTools(effectiveAgentId: string | null | undefined): boolean {
  return effectiveAgentId === CODER_AGENT_ID;
}

/** The tool list for a chat after the coding rule: the Coder keeps its core tools, everyone else loses the coding tools. */
export function gateCodingTools(tools: string[], conv: ChatLike | null | undefined, effectiveAgentId?: string | null): string[] {
  if (canUseCodingTools(conv?.agentId ?? effectiveAgentId)) return [...tools, ...CODER_CORE_TOOLS.filter((t) => !tools.includes(t))];
  return tools.filter((t) => !CODING_ONLY_TOOLS.includes(t));
}

/** Whether a coding request is a large or extra large job that has to be planned before any code is written. */
export function isBigTask(task: string): boolean {
  const { size } = classifyTaskSize(task);
  return size === 'large' || size === 'xlarge';
}

/** The prompt that asks the model for the steps of a big job. */
export function planPrompt(task: string): string {
  return [
    'Break this coding job into 3 to 6 small steps. Each step is one piece that can be written and tested on its own.',
    'Order them so the base comes first (structure and data), then the features, then the polish.',
    'Reply with only a JSON array of short step titles, for example ["Base structure","Main feature","Controls and data","Checks"].',
    '', 'Job:', task.trim(),
  ].join('\n');
}

/** The step titles from the model's reply, or an empty list when it gave no usable array. */
export function parsePlanTitles(reply: string): string[] {
  const start = reply.indexOf('[');
  const end = reply.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const list = JSON.parse(reply.slice(start, end + 1)) as unknown;
    if (!Array.isArray(list)) return [];
    return list.map((t) => (typeof t === 'string' ? t.trim().slice(0, 100) : '')).filter(Boolean).slice(0, 6);
  } catch {
    return [];
  }
}
