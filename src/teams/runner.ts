import { allowToolsForChat } from '../services/tools/toolApprovals';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { classifyTool, needsApproval } from '../services/tools/toolPolicy';
/**
 * The imperative side of a team run: calls the model for each member, runs the pure loop, and saves every message and
 * finding to a chat filed in the team's project. Only this file touches stores and the model; the loop stays pure.
 * The chat is opened before the run, so its id is the chat that approvals for member tools are asked in.
 */
import { askModel } from '../study/engine';
import { agentPromptWithLessons, useAgentStore, type Agent } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { executeToolCall } from '../services/tools/handlers';
import { runGatedTool } from '../services/tools/toolGate';
import { sourcesForDraft } from '../writing/draftSources';
import { runMemberTurn } from './memberTurn';
import { runTeam } from './orchestrator';
import { projectDocumentNames } from './projectDocuments';
import { useTeamStore, type TeamRunRecord } from './store';
import type { TeamMember, TranscriptEntry } from './types';

const KIND_LABEL: Record<TranscriptEntry['kind'], string> = {
  draft: 'draft',
  checks: 'checks',
  review: 'review',
  reply: 'reply',
  revision: 'revised draft',
};

/** The system prompt a member is called with: its agent's prompt when it has one, then its role in this team and its tools. */
export function memberSystemPrompt(member: TeamMember, agents: Agent[]): string {
  const agent = member.agentId ? agents.find((a) => a.id === member.agentId) : undefined;
  const base = agent ? agentPromptWithLessons(agent) : '';
  const tools = member.tools.length
    ? `\nYou may use these tools: ${member.tools.join(', ')}. To call one, reply with only <tool_call>{"name": "<tool>", "arguments": {...}}</tool_call>. Its result comes back in the next message.`
    : '';
  return [base, `Your role in this team (${member.name}): ${member.rolePrompt}${tools}`].filter(Boolean).join('\n\n');
}

/** Opens the chat a run is filed in. Returns its id, or undefined when it cannot be created (member tools then need no chat). */
function openChat(teamName: string, task: string, projectId?: string): string | undefined {
  const modelId = useAppStore.getState().activeModelId ?? '';
  try {
    return useChatStore.getState().createConversation(modelId, `${teamName}: ${task.slice(0, 48)}`, projectId);
  } catch {
    return undefined;
  }
}

interface SaveInput { conversationId: string; entries: TranscriptEntry[]; open: { passage: string; issue: string }[] }

/** Writes the transcript and the open findings into the run's chat. */
function saveTranscript({ conversationId, entries, open }: SaveInput): void {
  const chats = useChatStore.getState();
  for (const e of entries) {
    chats.addMessage(conversationId, { role: 'assistant', content: `**${e.speakerName}** (${KIND_LABEL[e.kind]}, round ${e.round})\n\n${e.text}` });
  }
  const lines = open.map((f) => `- "${f.passage}": ${f.issue}`).join('\n');
  const tail = open.length ? `**Open at the end (${open.length})**\n\n${lines}` : '**No open findings.**';
  chats.addMessage(conversationId, { role: 'assistant', content: tail });
}

/** Only pre-authorize tools explicitly assigned to team members, never the entire tool catalog. */
export const approvalToolsForTeam = (team: { members: Pick<TeamMember, 'tools'>[] }): string[] =>
  [...new Set(team.members.flatMap((member) => member.tools))]
    .filter((name) => AVAILABLE_TOOLS.some((tool) => tool.name === name) && needsApproval(classifyTool(name)));

/** Runs a team on a task, saves the run to the project, and records the result for the Teams screen. */
export async function runTeamInProject(teamId: string, task: string): Promise<TeamRunRecord> {
  const team = useTeamStore.getState().teams.find((t) => t.id === teamId);
  if (!team) throw new Error('This team no longer exists.');
  const agents = useAgentStore.getState().agents;
  const documents = await projectDocumentNames(team.projectId);
  const conversationId = openChat(team.name, task, team.projectId);
  if (conversationId && team.memberToolsAllowed) allowToolsForChat(conversationId, approvalToolsForTeam(team));
  const deps = {
    ask: askModel,
    run: (call: Parameters<typeof executeToolCall>[0], chatId: string | undefined) => runGatedTool(call, chatId, () => executeToolCall(call)),
  };
  const result = await runTeam({
    team,
    task,
    documents,
    sources: (draft) => sourcesForDraft(draft, team.projectId),
    call: (member, prompt) => runMemberTurn(member, prompt, { ...deps, system: memberSystemPrompt(member, agents), chatId: conversationId }),
  });
  if (conversationId) saveTranscript({ conversationId, entries: result.transcript, open: result.openFindings });
  const record: TeamRunRecord = { ...result, teamId, task, at: new Date().toISOString(), conversationId };
  useTeamStore.getState().recordRun(record);
  return record;
}
