import type { Agent } from '../stores/agentStore';
import { CODER_AGENT_ID, CODER_CORE_TOOLS } from './codingChat';
import { CODER_PROMPT } from './coderPrompt';

const at = new Date(0).toISOString();

/** The built-in Coder agent: the only agent that writes or runs code. Coding chats and chats in a GitHub project use it automatically. */
export const CODER_AGENT: Agent = {
  id: CODER_AGENT_ID,
  name: 'Coder',
  description: 'Writes, runs and tests code (in a sandbox, or in your project folder on Windows). Plans a big job in steps first. The only agent that writes code',
  systemPrompt: CODER_PROMPT,
  temperature: 0.2,
  skills: ['frontend-design', 'git-playbook'],
  enabledTools: [...CODER_CORE_TOOLS, 'write_file', 'remember', 'plan_worktree', 'pr_checklist', 'build_gate_plan', 'draft_coding_rule', 'debug_code', 'work_plan', 'read_tool_output', 'capture_api'],
  createdAt: at,
  updatedAt: at,
};
