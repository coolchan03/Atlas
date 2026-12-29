import { logIgnored } from '../utils/logIgnored';
/**
 * The system prompt a chat really runs with: the effective agent's prompt plus everything layered on
 * it (project notes, low-battery note, AI style, About you, phone-call mode, project-file rules).
 * A service on purpose: it reads half the stores, so it cannot live inside one of them.
 *
 * The agent is resolved once through agents/effectiveAgent.ts (audit AG01/AG15) so the prompt, tools, skills,
 * model and memory scope always agree on who answers. sessionFactsNote() tells the model the real device and
 * backend (audit AG12), so it never claims everything runs on the phone when it does not.
 */
import { agentPromptWithLessons } from '../stores/agentStore';
import { memoryNotesForPrompt, type PromptContext } from './memoryPrompt';
import { replyRulesNote, useReplyFeedback } from './replyFeedback';
import { lowPowerActive, heatLimited, batteryLimited, LOW_POWER_NOTE, HEAT_NOTE } from '../atlasTools/lowPowerState';
import { resolveLiveEffectiveContext } from '../agents/effectiveAgentLive';
import { sessionFactsNote } from '../agents/sessionFacts';

function lowPowerNote(): string {
  if (!lowPowerActive()) return '';
  // The battery reason wins when both apply; either way the answer is held short.
  return `\n\n${heatLimited() && !batteryLimited() ? HEAT_NOTE : LOW_POWER_NOTE}`;
}

interface ProjectNoteSource { allowLearningActivities?: boolean; githubRepo?: string }
interface ProjectNotes { guard: string; files: string }

/** Project preference guard and shared-file notes, kept apart to keep the main prompt builder simple. */
function projectNotesFor(project: (ProjectNoteSource & Record<string, unknown>) | undefined): ProjectNotes {
  const learningEnabled = project?.allowLearningActivities !== false;
  const projectPreferences = project && !learningEnabled
    ? 'Do not proactively suggest or generate project-based learning games, quizzes, or podcasts. Only create them if the user explicitly asks. Standalone offline arcade games are unrelated to project content.'
    : '';
  const guard = projectPreferences ? `\n\nPROJECT FEATURE PREFERENCES: ${  projectPreferences}` : '';
  if (!project) return { guard, files: '' };
  const repo = project.githubRepo;
  const howToRead = repo
    ? `This project is linked to the GitHub repo ${repo}. Answer questions about the repo's files and docs from GitHub with github_list and github_read (github_repos when unsure which repo). Use search_knowledge_base only for documents that were added to this project.`
    : 'Read search_knowledge_base before answering questions about the project.';
  const githubNote = repo
    ? `\n\nGITHUB PROJECT: the repo is ${repo}. Read it with github_list and github_read, not the knowledge base. Download files with github_download or github_pull; send local files with github_upload or github_write; publish files and open a pull request in one step with github_publish; merge a pull request with github_merge_pr; start a GitHub Action with github_run_workflow. Atlantis writes only to its own atlas/ branches, never the default branch, and asks the person before every change.`
    : '';
  const files = `\n\nPROJECT FILES: this chat belongs to a project whose documents every chat in it shares. Update the project documents without being asked:\n- After completing a task or subtask: append a brief note to "Current Progress" (mode "append").\n- After making a decision: record it in "Decisions" (mode "append").\n- After learning something the next chat will need: add it to the relevant document (mode "append" or "replace").\nDo this at the end of each substantive response. Tell the user in one short line what you saved. ${howToRead}${githubNote}`;
  return { guard, files };
}

/** The saved Business Profile for a Business project chat (never for private chats); empty for other projects. */
function businessProfileNote(currentProject: { id?: string; kind?: string } | undefined, chat: { isPrivate?: boolean } | undefined): string {
  if (!currentProject || currentProject.kind !== 'business' || chat?.isPrivate || !currentProject.id) return '';
  try {
    const { getBusinessProfile, profileGuidance } = require('../business/businessProfile') as typeof import('../business/businessProfile');
    return `\n\n${profileGuidance(getBusinessProfile(currentProject.id))}`;
  } catch {
    return '';
  }
}

function styleNote(currentProject: { chatOverrides?: { answerStyle?: string } } | undefined): string {
  try {
    const globalStyle = require('../stores/appStore').useAppStore.getState().settings?.aiStyle;
    const projectStyle = currentProject?.chatOverrides?.answerStyle;
    // A project answer style override replaces the global length note (for example Brief -> Detailed for a book project).
    return require('./aiStyle').aiStyleNote(projectStyle ? { ...globalStyle, length: projectStyle } : globalStyle);
  } catch (skippedError) { /* no settings yet */ logIgnored('agentPrompt.ts line 38')(skippedError); return ''; }
}

/** The system prompt for a chat: the effective agent's, plus project notes and session facts underneath. */
export function resolveAgentPrompt(projectPrompt: string | undefined, fallback: string, context: PromptContext = {}): string {
  const chatState = require('../stores/chatStore').useChatStore.getState();
  const resolved = resolveLiveEffectiveContext({ conversationId: context.conversationId });
  const currentChat = chatState.conversations.find((c: any) => c.id === (context.conversationId ?? chatState.activeConversationId));
  const agent = resolved.agent;
  const phoneMode = require('../stores/uiModeStore').useUiModeStore.getState().interfaceMode === 'audio';
  const phoneNote = phoneMode ? '\n\nPHONE CALL MODE: Speak like a natural telephone conversation. Answer in one or two short spoken sentences, usually under 35 words. No lists, markdown, headings, long introductions, or extended explanations unless urgently required for safety or explicitly requested. Ask one brief question if appropriate. Never use emojis or emoticons in a phone call, even if another instruction allows or asks for them: every word is read aloud.' : '';
  // Respect per-project creative preferences, including imported/older projects where missing flags default to off.
  const currentProject = currentChat?.projectId ? require('../stores/projectStore').useProjectStore.getState().getProject(currentChat.projectId) : undefined;
  const { guard: projectGuard, files: projectFiles } = projectNotesFor(currentProject);
  const businessNote = businessProfileNote(currentProject, currentChat);
  const style = styleNote(currentProject);
  const { about, agentMemories } = memoryNotesForPrompt(context, { chat: currentChat, project: currentProject, agent: agent ?? undefined });
  // Models update shared project files far too rarely unless told when to: say it plainly in project chats.
  const feedbackRules = replyRulesNote(useReplyFeedback.getState().rules);
  const lp = lowPowerNote();
  // This is a lower-priority hint only, not a replacement for an agent's persona or sampling settings.
  const plan = require('../plans/workPlan').planPromptNote(context.conversationId ?? chatState.activeConversationId);
  const tone = require('./chatTone').chatToneNote(currentChat?.tonePreset, agent?.temperature !== undefined);
  const sessionNote = sessionFactsNote();
  const deletedNote = !agent && resolved.missingAgentId
    ? '\n\nNOTE: the agent picked for this chat was deleted. If the user expects that persona, tell them briefly and ask them to pick an agent again.'
    : '';
  const tail = lp + about + style + phoneNote + projectGuard + businessNote + feedbackRules + projectFiles + plan + sessionNote;
  if (!agent || !agent.systemPrompt.trim()) return tone + (projectPrompt?.trim() || fallback) + tail + deletedNote;
  // Pass the turn text so agent lessons that do not fit this message stay out of the prompt.
  const lessonContext = [context.query ?? '', projectPrompt ?? ''].filter((t) => t.trim()).join('\n');
  return tone + agentPromptWithLessons(agent, agentMemories, lessonContext || undefined) + (projectPrompt?.trim() ? `\n\nProject notes:\n${projectPrompt.trim()}` : '') + tail;
}
