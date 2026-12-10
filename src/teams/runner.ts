/**
 * The imperative side of a team run: calls the model for each member, runs the pure loop, and saves every message and
 * finding to a chat filed in the team's project. Only this file touches stores and the model; the loop stays pure.
 */
import { askModel } from '../study/engine';
import { agentPromptWithLessons, useAgentStore, type Agent } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { listDocuments } from '../knowledge/documents';
import { runTeam } from './orchestrator';
import { useTeamStore, type TeamRunRecord } from './store';
import type { TeamMember, TranscriptEntry } from './types';

const KIND_LABEL: Record<TranscriptEntry['kind'], string> = {
  draft: 'draft',
  checks: 'checks',
  review: 'review',
  reply: 'reply',
  revision: 'revised draft',
};

/** The system prompt a member is called with: its agent's prompt when it has one, then its role in this team. */
export function memberSystemPrompt(member: TeamMember, agents: Agent[]): string {
  const agent = member.agentId ? agents.find((a) => a.id === member.agentId) : undefined;
  const base = agent ? agentPromptWithLessons(agent) : '';
  const tools = member.tools.length ? `\nYou may use these tools: ${member.tools.join(', ')}.` : '';
  return [base, `Your role in this team (${member.name}): ${member.rolePrompt}${tools}`].filter(Boolean).join('\n\n');
}

async function projectDocumentNames(): Promise<string[]> {
  try {
    return (await listDocuments()).map((d) => d.title ?? d.name);
  } catch {
    return [];
  }
}

interface SaveInput { teamName: string; task: string; projectId?: string; entries: TranscriptEntry[]; open: { passage: string; issue: string }[] }

/** Saves the transcript and the open findings to a chat in the project. Returns the chat id, or undefined when it cannot be saved. */
function saveToProject(input: SaveInput): string | undefined {
  const { teamName, task, projectId, entries, open } = input;
  const chats = useChatStore.getState();
  const modelId = useAppStore.getState().activeModelId ?? '';
  let conversationId: string;
  try {
    conversationId = chats.createConversation(modelId, `${teamName}: ${task.slice(0, 48)}`, projectId);
  } catch {
    return undefined;
  }
  for (const e of entries) {
    chats.addMessage(conversationId, { role: 'assistant', content: `**${e.speakerName}** (${KIND_LABEL[e.kind]}, round ${e.round})\n\n${e.text}` });
  }
  const lines = open.map((f) => `- "${f.passage}": ${f.issue}`).join('\n');
  const tail = open.length ? `**Open at the end (${open.length})**\n\n${lines}` : '**No open findings.**';
  chats.addMessage(conversationId, { role: 'assistant', content: tail });
  return conversationId;
}

/** Runs a team on a task, saves the run to the project, and records the result for the Teams screen. */
export async function runTeamInProject(teamId: string, task: string): Promise<TeamRunRecord> {
  const team = useTeamStore.getState().teams.find((t) => t.id === teamId);
  if (!team) throw new Error('This team no longer exists.');
  const agents = useAgentStore.getState().agents;
  const documents = await projectDocumentNames();
  const result = await runTeam({
    team,
    task,
    documents,
    call: (member, prompt) => askModel(memberSystemPrompt(member, agents), prompt),
  });
  const conversationId = saveToProject({ teamName: team.name, task, projectId: team.projectId, entries: result.transcript, open: result.openFindings });
  const record: TeamRunRecord = { ...result, teamId, task, at: new Date().toISOString(), conversationId };
  useTeamStore.getState().recordRun(record);
  return record;
}
