import { memoryCharBudget, selectMemories, type MemoryMode } from './memorySelection';
import type { Agent } from '../stores/agentStore';
import type { Conversation, Project } from '../types';

export type PromptContext = { conversationId?: string; query?: string; remote?: boolean; contextTokens?: number };
type Scope = { chat?: Conversation | null; project?: Project | null; agent?: Agent };
export function memoryScopeRestricted(context: PromptContext, scope: Scope, remoteAllowed: boolean): boolean {
  const { chat, project } = scope;
  if (context.conversationId && chat?.id !== context.conversationId) return true;
  if (chat?.isPrivate || chat?.pinVerifier || chat?.protectedBlob) return true;
  if (chat?.projectId && (!project || project.pinVerifier || project.protectedBlob)) return true;
  const remote = context.remote ?? !!require('../stores/remoteServerStore').useRemoteServerStore.getState().activeRemoteTextModelId;
  return remote && !remoteAllowed;
}
export function memoryNotesForPrompt(context: PromptContext, scope: Scope): { about: string; agentMemories: string[] } {
  try {
    const me = require('../stores/aboutMeStore') as typeof import('../stores/aboutMeStore');
    const state = me.useAboutMe.getState();
    const mode: MemoryMode = memoryScopeRestricted(context, scope, state.allowRemoteMemories) ? 'off' : state.memoryMode;
    const budget = memoryCharBudget(context.contextTokens ?? 4096);
    const agentBudget = scope.agent?.memories?.length ? Math.floor(budget / 2) : 0;
    const personal = selectMemories({ facts: state.memories, query: context.query, mode, rules: state.memoryRules, maxChars: budget - agentBudget });
    const agentMemories = selectMemories({ facts: scope.agent?.memories ?? [], query: context.query, mode, maxChars: agentBudget });
    const about = me.aboutMeNote(state.about, personal, require('../stores/appStore').useAppStore.getState().settings?.userName || '');
    return { about, agentMemories };
  } catch { return { about: '', agentMemories: [] }; }
}
export function defaultAgentMemories(agent: Agent): string[] {
  try {
    const cs = require('../stores/chatStore').useChatStore.getState();
    const chat: Conversation | undefined = cs.conversations.find((c: Conversation) => c.id === cs.activeConversationId);
    const project = chat?.projectId ? require('../stores/projectStore').useProjectStore.getState().getProject(chat.projectId) : undefined;
    return memoryNotesForPrompt({ conversationId: cs.activeConversationId ?? undefined }, { chat, project, agent }).agentMemories;
  } catch { return []; }
}
