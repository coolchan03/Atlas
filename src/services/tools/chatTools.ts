/**
 * Which tools a chat uses. One place decides it, for both what the chat shows and what a turn
 * sends: the chat's own choice if it has one, else its agent's default tools, else the app-wide
 * defaults from Settings -> Tools. Turning a tool on or off inside a chat changes only that chat.
 */
import { agentModeOffered } from '../../platform/agentScope';
import { STUDY_TOOL_IDS } from '../../stores/appStore';
import { agentGroupHint, agentModeToolsFor } from '../../assistant/agentModeCopy';
import { useChatStore } from '../../stores/chatStore';
import { gateCodingTools } from '../../coding/codingChat';
import { EXTRA_TOOL_GROUPS } from './extraTools';
import { isSessionOnlyChat, SESSION_ONLY_BACKGROUND_TOOL_IDS } from './chatPrivacy';
import { GITHUB_TOOL_SPECS } from '../github/githubToolSpecs';
import { filterToolsByPreset, strictestPreset, toolPresetOf, type ToolPreset } from '../../projects/toolPreset';
import { resolveLiveEffectiveContext } from '../../agents/effectiveAgentLive';
import { sharedAgentContext } from '../shared';
import { currentTarget } from '../../platform/featureSupport';
import { toolHostReady } from '../../platform/toolAvailability';
import { cachedToolRuntimeState } from '../../platform/toolRuntimeState';
import { isToolKeyReady } from './toolCredentials';

/** Every GitHub tool. A project linked to a GitHub repo gets these beside its project tools, whatever its kind. */
export const GITHUB_PROJECT_TOOL_IDS: string[] = GITHUB_TOOL_SPECS.map((t) => t.id);

type ChatLike = { id?: string; enabledTools?: string[]; agentId?: string | null; projectId?: string | null; isPrivate?: boolean; agentMode?: boolean; toolPreset?: ToolPreset; pinVerifier?: string; protectedBlob?: string } | null | undefined;

/**
 * Tools that only make sense inside a project: the maths, science and study helpers, and the ones that read and
 * update the project's own documents. A project chat always has them (nothing to switch on); a regular chat never
 * sends them, so it has fewer tools to read and one less thing to configure.
 */
export const PROJECT_TOOL_IDS = [...STUDY_TOOL_IDS, 'search_knowledge_base', 'update_project_document', 'check_continuity', 'source_updates', 'add_source', 'case_status'];

/** What every project chat has, whatever its kind: the project's own documents. */
const PROJECT_BASE_TOOL_IDS = ['search_knowledge_base', 'update_project_document'];

/**
 * The specialised tools each kind of project gets, and no other kind does. A therapy project does not see the maths tools, a general project
 * does not see case law lookups: fewer tools on offer means a small model is less likely to pick the wrong one.
 */
export const PROJECT_KIND_TOOLS: Record<string, string[]> = {
  general: [],
  school: [...STUDY_TOOL_IDS, 'source_updates', 'add_source'],
  work: ['source_updates', 'add_source', 'case_status'],
  business: ['practice_clients', 'sales_outreach', 'find_leads', 'calendar_helper', 'business_playbook', 'business_desk'],
  // Statement conversion is the core of a bookkeeping project; it reads only the chat's own attachments.
  accounting: ['statement_to_csv'],
  // The Coder agent brings its own core tools (coding/codingChat.ts), so the kind adds none.
  coding: [],
  research: ['source_updates', 'add_source'],
  writing: ['check_continuity', 'save_story_bible'],
  therapy: [],
};

/** The project tools a project of this kind has: the base ones and its own. */
export const projectToolIdsFor = (kind?: string): string[] => [...PROJECT_BASE_TOOL_IDS, ...(PROJECT_KIND_TOOLS[kind ?? 'general'] ?? [])];

/** Project chats also get these by default: reading the project's files and remembering things. Other chats keep their own choice. */
export const PROJECT_DEFAULT_TOOL_IDS = ['manage_document', 'list_files', 'remember'];

/**
 * Tools agent mode adds to a chat, whatever its other tool choices: the computer-use set (screen, commands, browser, files,
 * code and steps). Platform-only tools are filtered out when the model's tool list is built.
 */
export const AGENT_MODE_TOOL_IDS: string[] = [
  'screen_look', 'screen_launch', 'screen_focus', 'screen_window', 'screen_wait', 'screen_click', 'screen_type', 'screen_key', 'screen_scroll', 'screen_drag', 'screen_clipboard', 'email', 'move_file', 'copy_file', 'create_folder',
  'run_shell', 'query_database', 'git_pull_request', 'open_in_vscode', 'clipboard_copy', 'share_text',
  'browse_open', 'browse_read', 'browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'browse_scroll', 'browse_back', 'browse_resume', 'browse_key', 'browse_tabs', 'browse_autofill', 'browse_wait', 'check_page',
  'run_code', 'run_checks', 'build_mini_app', 'create_web_page', 'coding_task', 'queue_for_approval',
  'calendar_events', 'add_calendar_event', 'edit_calendar_event', 'draft_message', 'ask_person',
  'manage_document', 'list_files', 'search_code', 'debug_code',
  'work_in_steps', 'step_plan', 'work_plan', 'coding_tasks', 'activate_skill', 'save_skill', 'delegate_task', 'start_role', 'role_status', 'answer_role', 'stop_role',
  'open_widget', 'web_search', 'agent_reach', 'read_url', 'deep_research', 'goal', 'get_current_datetime', 'analysis',
  'schedule_task', 'write_book', 'start_long_run', 'search_chats', 'read_tool_output', 'save_link', 'find_leads',
  'list_checkpoints', 'checkpoint_diff', 'restore_checkpoint', 'export_trajectory', 'improve_skill', 'x_search', 'ssh_hosts', 'ssh_exec', 'ssh_transfer',
  'calendar_helper', 'business_playbook', 'business_desk',
];

/**
 * Permissions in a few switches instead of one per tool. Atlas only sends the model the tools a message could use
 * (relevantTools.ts), so turning a whole group on does not slow replies down.
 */
export const TOOL_GROUPS: Array<{ id: string; label: string; hint: string; tools: string[] }> = [
  { id: 'facts', label: 'Check facts and the web', hint: 'Search the web, Agent Reach and X, open links, know the date and time, use the calculator, look up FDA drug labels, check the latest accounting standards', tools: ['web_search', 'agent_reach', 'x_search', 'read_url', 'deep_research', 'get_current_datetime', 'calculator', 'random_number', 'roll_dice', 'drug_label', 'standards_check'] },
  { id: 'calendar', label: 'Calendar', hint: 'Read, add and edit your calendar events (add and edit ask first)', tools: ['calendar_events', 'add_calendar_event', 'edit_calendar_event'] },
  { id: 'business', label: 'Business and marketing', hint: 'Perpetual calendar with global holidays, social-media posting playbooks and content calendars, community searches, business checklists for bookkeeping, taxes, procurement, finance, management and planning, and the Business desk for repurposing posts, campaign links, client templates, weekly pipeline reviews and monthly snapshots', tools: ['calendar_helper', 'business_playbook', 'business_desk'] },
  { id: 'files', label: 'Files', hint: 'List and work with files, spreadsheets and chat attachments; building pages need no approval, editing documents and opening files ask first', tools: ['list_files', 'manage_document', 'build_mini_app', 'youtube_transcript', 'create_web_page', 'statement_to_csv', 'export_trajectory'] },
  { id: 'checkpoints', label: 'File checkpoints', hint: 'See saved copies of files before Atlas changed them, compare a file with a saved copy, and put a file back (restoring asks first)', tools: ['list_checkpoints', 'checkpoint_diff', 'restore_checkpoint'] },
  { id: 'roles', label: 'Roles', hint: 'Start a role that works through a task list under time, step and spending limits, and waits when it needs you', tools: ['start_role', 'role_status', 'answer_role', 'stop_role'] },
  { id: 'music', label: 'Make music', hint: 'Ask for a tune and a hidden composer with dozens of instruments writes and plays it (instrumental only)', tools: ['make_music'] },
  { id: 'steps', label: 'Big jobs in steps', hint: 'A request with several parts, or a long text, is split into small steps and done one at a time, so a small model is not overwhelmed; step_plan makes a numbered plan and says which step is next', tools: ['work_in_steps', 'step_plan'] },
  { id: 'skills', label: 'Installed skills', hint: 'Let the assistant see enabled skill names and instructions, then load a matching skill for a task', tools: ['activate_skill'] },
  { id: 'skillsave', label: 'Save new skills', hint: 'Let the assistant write a reusable skill after a task or when you ask, and add lessons to a skill it used. It shows you the change and asks before saving', tools: ['save_skill', 'improve_skill'] },
  { id: 'helpers', label: 'Helper agents', hint: 'Give separate tasks to helper agents that work in their own chats with read-only tools and return short answers', tools: ['delegate_task'] },
  { id: 'agents', label: 'Ask other agents', hint: 'The assistant can ask a specialist (chef, accountant, repair helper) and pass their answer on. In a regular chat Shelly calls the right specialist automatically when a question fits, even if other tools are off. It asks you first, every time', tools: ['ask_specialist'] },
  { id: 'computer', label: 'Computer commands', hint: 'Windows app only: run PowerShell commands to build, test, install, organize files and diagnose this PC (asks before every command, and refuses ones that wipe drives or shut the PC down)', tools: ['run_shell', 'query_database', 'git_pull_request'] },
  { id: 'remote', label: 'Remote computers (SSH)', hint: 'Windows app only: save remote computers, run a command and send or fetch files over SFTP with OpenSSH. Use a key file or a password saved in Settings > SSH hosts (never in the chat), and every action asks first', tools: ['ssh_hosts', 'ssh_exec', 'ssh_transfer'] },
  { id: 'people', label: 'People to keep in touch with', hint: 'A private list of people: who they are, what was said, what to do next, and who is due for a check-in. Stays on this device', tools: ['people_crm'] },
  { id: 'games', label: 'Games', hint: 'A character sheet for text adventures and tabletop games: hit points, items and allies kept outside the chat', tools: ['game_sheet'] },
  { id: 'memory', label: 'Memory', hint: 'Remember things about you', tools: ['remember'] },
  { id: 'agent', label: 'Browse, GitHub and drafts', hint: agentGroupHint(), tools: ['browse_open', 'browse_read', 'browse_click', 'browse_click_text', 'browse_type', 'browse_fill', 'browse_scroll', 'browse_back', 'browse_resume', 'browse_key', 'browse_tabs', 'browse_autofill', 'browse_wait', 'run_code', 'run_checks', 'check_page', 'queue_for_approval', 'morning_digest', 'github_repos', 'github_list', 'github_read', 'github_write', 'github_download', 'github_pull', 'github_upload', 'github_publish', 'github_prs', 'github_open_pr', 'github_merge_pr', 'github_workflows', 'github_run_workflow', 'github_runs', 'github_account_repos', 'github_create_repo', 'github_status'] },
  { id: 'phone', label: typeof globalThis !== 'undefined' && (globalThis as { atlasHost?: unknown }).atlasHost ? 'This PC' : 'Phone', hint: 'Location, places on your offline maps, battery and storage, asking the person a question, copying and sharing text, drafting texts and emails, reminders', tools: ['my_location', 'list_maps', 'map_places', 'get_device_info', 'ask_person', 'draft_message', 'schedule_task', 'make_helper', 'clipboard_copy', 'share_text'] },
  ...EXTRA_TOOL_GROUPS,
];

/** Tools grouped under their permission group, in group order. A tool sits under the first group that lists it. */
export function toolSections<T extends { id: string }>(tools: T[]): Array<{ id: string; label: string; tools: T[] }> {
  const used = new Set<string>();
  const sections = TOOL_GROUPS.map(g => {
    const members = tools.filter(t => g.tools.includes(t.id) && !used.has(t.id));
    members.forEach(t => used.add(t.id));
    return { id: g.id, label: g.label, tools: members };
  }).filter(s => s.tools.length > 0);
  const rest = tools.filter(t => !used.has(t.id));
  return rest.length ? [...sections, { id: 'other', label: 'Other', tools: rest }] : sections;
}

/** Whether every tool of a group is on. */
export const groupIsOn = (tools: string[], enabled: string[]): boolean => tools.every((t) => enabled.includes(t));

/** The tool list with a whole group turned on or off. */
export function withGroup(enabled: string[], tools: string[], on: boolean): string[] {
  return on ? [...enabled, ...tools.filter((t) => !enabled.includes(t))] : enabled.filter((t) => !tools.includes(t));
}

/** Project chats get the tools of their kind of project; other chats never get project tools. */
export function applyProjectScope(tools: string[], inProject: boolean, kindOrOptions?: string | { kind?: string; includeProjectDefaults?: boolean }): string[] {
  if (!inProject) return tools.filter((t) => !PROJECT_TOOL_IDS.includes(t));
  const kind = typeof kindOrOptions === 'string' ? kindOrOptions : kindOrOptions?.kind;
  const includeProjectDefaults = typeof kindOrOptions === 'string' || kindOrOptions?.includeProjectDefaults !== false;
  const own = projectToolIdsFor(kind);
  const kept = tools.filter((t) => !PROJECT_TOOL_IDS.includes(t) || own.includes(t));
  return includeProjectDefaults
    ? [...kept, ...[...own, ...PROJECT_DEFAULT_TOOL_IDS].filter((t) => !kept.includes(t))]
    : kept;
}

/** The kind of the project a chat is in, or undefined outside a project. */
export function projectKindOf(projectId: string | null | undefined): string | undefined {
  if (!projectId) return undefined;
  const { useProjectStore } = require('../../stores/projectStore') as typeof import('../../stores/projectStore');
  return useProjectStore.getState().projects.find((p) => p.id === projectId)?.kind;
}

/** The tool preset of the project a chat is in; "act" outside a project or when unset. */
export function projectToolPreset(projectId: string | null | undefined): ToolPreset {
  if (!projectId) return 'act';
  const { useProjectStore } = require('../../stores/projectStore') as typeof import('../../stores/projectStore');
  return toolPresetOf(useProjectStore.getState().projects.find((p) => p.id === projectId)?.toolPreset);
}

/** The GitHub repo a project is linked to, or null when it has none. */
export function projectGithubRepo(projectId: string | null | undefined): string | null {
  if (!projectId) return null;
  const { useProjectStore } = require('../../stores/projectStore') as typeof import('../../stores/projectStore');
  return useProjectStore.getState().projects.find((p) => p.id === projectId)?.githubRepo || null;
}

/** Where a chat's tools come from, for the label on the tools screen. Uses the same effective-agent resolver as the prompt. */
export function toolSourceFor(conv: ChatLike): 'chat' | 'agent' | 'app' {
  // The shared agent context gives the same tool source for chat, team, role and scheduled runs (audit H30).
  return sharedAgentContext(resolveLiveEffectiveContext({ chat: conv })).toolSource;
}

/** `appDefaults` lets a caller that already holds the settings pass them in. */
export function toolsForConversation(conv: ChatLike, appDefaults?: string[]): string[] {
  // One resolver decides the effective agent for the prompt and the tools (audit AG01/AG15).
  const ctx = resolveLiveEffectiveContext(appDefaults !== undefined ? { chat: conv, appDefaults } : { chat: conv });
  // Safe mode: no tools at all, in the tool list and in what a turn sends (both read this function).
  if (ctx.safeMode) return [];
  // Only the Coder writes or runs code: every other agent loses the coding tools, and the Coder always has its core set.
  const projectId = ctx.projectId ?? undefined;
  const sessionOnly = !!conv?.isPrivate || (!!conv?.id && isSessionOnlyChat(conv.id));
  // Project capabilities are defaults, not a permission override. Once the user has
  // saved a chat-specific list, honor it exactly (subject to project kind and coder limits).
  const includeProjectDefaults = !!projectId && !Array.isArray(conv?.enabledTools);
  const effectiveConv = conv ? { ...conv, agentId: ctx.agentId } : conv;
  const scoped = applyProjectScope(canonicalizeToolIds(chosenTools(conv, appDefaults, ctx)), !!projectId, {
    kind: projectKindOf(projectId), includeProjectDefaults,
  });
  const compatible = projectId && projectKindOf(projectId) !== 'business' ? scoped.filter((t) => t !== 'practice_clients' && t !== 'sales_outreach') : scoped;
  // A project linked to a GitHub repo reads the repo through the GitHub tools, not only the local
  // knowledge base. They are added here, beside the project tools, whatever the project's kind or agent.
  const repo = conv?.isPrivate ? null : projectGithubRepo(projectId);
  const withRepo = repo ? [...compatible, ...GITHUB_PROJECT_TOOL_IDS.filter((t) => !compatible.includes(t))] : compatible;
  // Agent mode: the chat gets its platform's agent tools on top of whatever else it has. Phones get the
  // website and web tools; the web build gets the web tools that work there; Windows gets the whole computer set.
  // Agent additions go in before the final Coder gate, so a non-Coder Agent Mode chat never gains coding-only tools.
  const agentIds = conv?.agentMode && agentModeOffered() ? agentModeToolsFor(AGENT_MODE_TOOL_IDS) : [];
  const withAgent = agentIds.length ? [...withRepo, ...agentIds.filter((t) => !withRepo.includes(t))] : withRepo;
  const allowed = sessionOnly ? withAgent.filter((toolId) => !SESSION_ONLY_BACKGROUND_TOOL_IDS.has(toolId)) : withAgent;
  // Final policy filter: project kind, session privacy and coding scope all apply to the completed list.
  const gated = gateCodingTools(allowed, effectiveConv);
  // The project's tool preset narrows what the model sees. Private chats and chats without a project keep every tool.
  const preset = filterToolsByPreset(gated, strictestPreset(projectToolPreset(projectId), conv?.toolPreset));
  // Platform filter (audit F22): a tool this build cannot run is never sent to the model, even if an old chat saved it.
  const target = currentTarget();
  // Credential filter: a keyed tool with no saved key is never sent, even when an old chat or project asks for it.
  const runtime = cachedToolRuntimeState(target);
  return preset.filter((toolId) => toolHostReady(toolId, target, runtime) && isToolKeyReady(toolId));
}

const LEGACY_DOCUMENT_TOOL_IDS = new Set(['read_file', 'read_attached_document', 'write_file', 'open_file', 'edit_document', 'edit_spreadsheet', 'edit_presentation', 'edit_pdf', 'create_document', 'create_spreadsheet', 'create_presentation', 'read_spreadsheet', 'write_pdf']);
/** Migrate saved tool choices so old installs gain one Files permission switch. */
export function canonicalizeToolIds(ids: string[]): string[] {
  const migrated: string[] = [];
  for (const id of ids) {
    const normalized = LEGACY_DOCUMENT_TOOL_IDS.has(id) ? 'manage_document' : id;
    if (!migrated.includes(normalized)) migrated.push(normalized);
  }
  return migrated;
}

function chosenTools(conv: ChatLike, appDefaults?: string[], resolved?: ReturnType<typeof resolveLiveEffectiveContext>): string[] {
  // One resolver decides the agent for the prompt, tools, skills, model and memory (audit AG01); the shared context
  // adapter applies the same chat, agent and app-default order on every path (audit H30).
  const ctx = sharedAgentContext(resolved ?? resolveLiveEffectiveContext(appDefaults !== undefined ? { chat: conv, appDefaults } : { chat: conv }));
  return [...ctx.tools];
}

const conversation = (id: string) => useChatStore.getState().conversations.find((c) => c.id === id);

/** Turns one tool on or off for this chat only (other chats keep theirs). */
export function toggleChatTool(conversationId: string, toolId: string): void {
  const cur = toolsForConversation(conversation(conversationId));
  const next = cur.includes(toolId) ? cur.filter((t) => t !== toolId) : [...cur, toolId];
  useChatStore.getState().setConversationTools(conversationId, next);
}

/** Turns a whole group of tools on or off for this chat only. */
export function setChatToolGroup(conversationId: string, tools: string[], on: boolean): void {
  useChatStore.getState().setConversationTools(conversationId, withGroup(toolsForConversation(conversation(conversationId)), tools, on));
}

/** Back to the agent's (or the app's) default tools. */
export function resetChatTools(conversationId: string): void {
  useChatStore.getState().setConversationTools(conversationId, null);
}
