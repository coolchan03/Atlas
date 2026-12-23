import { buildJournalContext } from '../journal/journalContext';
import { memoryCharBudget, selectMemories, type MemoryMode } from './memorySelection';
import { approvedMemoriesFor, reviewAgentMemories } from '../agents/agentMemory';
import type { Agent } from '../stores/agentStore';
import type { Conversation, Project } from '../types';

const JOURNAL_PROMPT_CHARS = 1500;

export type PromptContext = { conversationId?: string; query?: string; remote?: boolean; contextTokens?: number };
type Scope = { chat?: Conversation | null; project?: Project | null; agent?: Agent };
/** A private or protected conversation must not read any persistent personal profile, facts, or journal data. */
export function privateMemoryScope(context: PromptContext, scope: Scope): boolean {
  const { chat, project } = scope;
  if (context.conversationId && chat?.id !== context.conversationId) return true;
  if (chat?.isPrivate || chat?.pinVerifier || chat?.protectedBlob) return true;
  return !!chat?.projectId && (!project || !!project.pinVerifier || !!project.protectedBlob);
}
export function memoryScopeRestricted(context: PromptContext, scope: Scope, remoteAllowed: boolean): boolean {
  if (privateMemoryScope(context, scope)) return true;
  const remote = context.remote ?? !!require('../stores/remoteServerStore').useRemoteServerStore.getState().activeRemoteTextModelId;
  return remote && !remoteAllowed;
}
/** Adds the imported journal to the personal note. Journal text is personal, so it follows the same scope check as memories. */
function appendJournal(about: string, budget: number): string {
  const { useJournalStore } = require('../stores/journalStore') as typeof import('../stores/journalStore');
  const journal = useJournalStore.getState();
  const note = buildJournalContext(journal.entries, journal.tracked, Math.min(JOURNAL_PROMPT_CHARS, Math.floor(budget / 2)));
  return note ? `${about}\n\n${note}`.trim() : about;
}
export function memoryNotesForPrompt(context: PromptContext, scope: Scope): { about: string; agentMemories: string[] } {
  try {
    if (privateMemoryScope(context, scope)) return { about: '', agentMemories: [] };
    const me = require('../stores/aboutMeStore') as typeof import('../stores/aboutMeStore');
    const state = me.useAboutMe.getState();
    const mode: MemoryMode = memoryScopeRestricted(context, scope, state.allowRemoteMemories) ? 'off' : state.memoryMode;
    const budget = memoryCharBudget(context.contextTokens ?? 4096);
    // Only approved, unexpired facts owned by this agent reach the prompt (audit AG14).
    const agentFacts = approvedMemoriesFor(scope.agent);
    const agentBudget = agentFacts.length ? Math.floor(budget / 2) : 0;
    const personal = selectMemories({ facts: state.memories, query: context.query, mode, rules: state.memoryRules, maxChars: budget - agentBudget });
    const agentMemories = selectMemories({ facts: agentFacts, query: context.query, mode, maxChars: agentBudget });
    const about = me.aboutMeNote(state.about, personal, require('../stores/appStore').useAppStore.getState().settings?.userName || '');
    return { about: mode === 'off' ? about : appendJournal(about, budget), agentMemories };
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

/** One memory scope line: what it holds, whether this chat uses it, and how to inspect or delete it (audit H21). */
export interface MemoryScopeLine {
  id: 'temporary' | 'saved' | 'agent' | 'project' | 'documents';
  label: string;
  count: number;
  active: boolean;
  note: string;
}

/** Explain every memory scope for this chat without including any private fact text. */
export function memoryScopeReport(context: PromptContext, scope: Scope): MemoryScopeLine[] {
  const blocked = privateMemoryScope(context, scope);
  const agentItems = blocked ? [] : reviewAgentMemories(scope.agent);
  const agentActive = agentItems.filter((item) => item.approved && !item.expired).length;
  let savedCount = 0;
  try {
    const me = require('../stores/aboutMeStore') as typeof import('../stores/aboutMeStore');
    const state = me.useAboutMe.getState();
    savedCount = blocked || memoryScopeRestricted(context, scope, state.allowRemoteMemories) ? 0 : state.memories.length;
  } catch { /* no about-me store */ }
  const projectDocs = Array.isArray((scope.project as { documents?: unknown[] } | null | undefined)?.documents) ? (scope.project as { documents?: unknown[] }).documents!.length : 0;
  return [
    { id: 'temporary', label: 'Temporary chat context', count: context.conversationId ? 1 : 0, active: !blocked, note: 'Messages in this chat only; gone when a private chat closes.' },
    { id: 'saved', label: 'Saved facts about you', count: savedCount, active: !blocked, note: 'Settings > About you > Memories. Delete any fact there.' },
    { id: 'agent', label: 'Agent memory', count: agentActive, active: !blocked, note: 'Agent editor > Agent workbench: each fact shows its source and can be edited or deleted.' },
    { id: 'project', label: 'Project notes', count: projectDocs, active: !!scope.chat?.projectId && !blocked, note: 'Shared project documents for this project only.' },
    { id: 'documents', label: 'Retrieved documents', count: 0, active: !blocked, note: 'Search results added for one turn; the answer cites the document name and part.' },
  ];
}
