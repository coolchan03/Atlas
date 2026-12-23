/**
 * The agent directory's rules (UI/UX spec part 10): who is listed where, and which capabilities an agent shows by default.
 * Pure, so the shell's Agents screen, the desktop sidebar and tests all use one definition.
 *
 * "Relevant by default, the rest on request": an agent shows the tools it is set up to use (its own list, scoped to the
 * project kind it is used in). Every other tool the app may offer here is listed under "More it could use", collapsed,
 * so it can be found and switched on in the agent's settings without cluttering the directory.
 */
import { isHiddenAgent, isPal, type Agent } from '../stores/agentStore';
import { applyProjectScope, toolSections } from '../services/tools/chatTools';
import type { ToolDefinition } from '../services/tools/types';
import { ATLAS_AGENT_ID } from './atlasWorkspace';

export interface DirectorySection { id: 'agents' | 'specialists' | 'pals'; title: string; hint: string; agents: Agent[] }

const byName = (a: Agent, b: Agent) => a.name.localeCompare(b.name);

const matches = (a: Agent, query: string): boolean => {
  const q = query.trim().toLowerCase();
  return !q || a.name.toLowerCase().includes(q) || (a.description ?? '').toLowerCase().includes(q);
};

/**
 * The directory's lists. Atlas is left out of them: it has its own card at the top (its own presentation). Empty sections
 * are kept only when there is no search, so the person sees where a new agent or pal would go.
 */
export function directorySections(agents: Agent[], query = ''): DirectorySection[] {
  const listed = agents.filter((a) => a.id !== ATLAS_AGENT_ID && matches(a, query));
  const sections: DirectorySection[] = [
    { id: 'agents', title: 'Agents', hint: 'Get work done', agents: listed.filter((a) => !isPal(a) && !isHiddenAgent(a)).sort(byName) },
    { id: 'specialists', title: 'Specialists', hint: 'Experts other agents and the helpers can ask', agents: listed.filter((a) => !isPal(a) && isHiddenAgent(a)).sort(byName) },
    { id: 'pals', title: 'Pals', hint: 'Characters to talk or role-play with', agents: listed.filter(isPal).sort(byName) },
  ];
  return query.trim() ? sections.filter((s) => s.agents.length) : sections.filter((s) => s.id !== 'specialists' || s.agents.length);
}

/** Atlas, if the store has it (it ships with the app); shown even when a search does not match, because it is the emergency agent. */
export const atlasAgent = (agents: Agent[]): Agent | undefined => agents.find((a) => a.id === ATLAS_AGENT_ID);

export interface CapabilityGroup { id: string; label: string; tools: Array<Pick<ToolDefinition, 'id' | 'displayName' | 'description'>> }
export interface CapabilityView {
  /** True when the agent has no list of its own and uses the person's chat tool settings. */
  usesChatSettings: boolean;
  /** What the agent is set up to use: shown by default. */
  shown: CapabilityGroup[];
  /** Everything else this device may offer: listed when the person asks for more. */
  more: CapabilityGroup[];
}

const pickFields = (t: ToolDefinition) => ({ id: t.id, displayName: t.displayName, description: t.description });

/**
 * What an agent shows by default and what it could be given. `offered` decides whether a tool exists on this device
 * (Windows-only tools are offered only in the Windows app); hidden legacy tools are never listed.
 */
export function agentCapabilities(
  agent: Pick<Agent, 'enabledTools'>,
  tools: ToolDefinition[],
  opts: { offered?: (t: ToolDefinition) => boolean; projectKind?: string; inProject?: boolean; chatDefaults?: string[] } = {},
): CapabilityView {
  const offered = opts.offered ?? (() => true);
  const available = tools.filter((t) => !t.hidden && offered(t));
  const own = agent.enabledTools ?? opts.chatDefaults ?? [];
  const scoped = applyProjectScope(own, !!opts.inProject, { kind: opts.projectKind, includeProjectDefaults: false });
  const shownTools = available.filter((t) => scoped.includes(t.id));
  const moreTools = available.filter((t) => !scoped.includes(t.id));
  const group = (list: ToolDefinition[]): CapabilityGroup[] => toolSections(list).map((s) => ({ id: s.id, label: s.label, tools: s.tools.map(pickFields) }));
  return { usesChatSettings: !agent.enabledTools, shown: group(shownTools), more: group(moreTools) };
}

export interface RoleCopy { id: 'agent' | 'specialist' | 'worker' | 'team' | 'pal'; label: string; hint: string; detail: string }

/** Plain words for each kind of helper, so the Agent editor says what will run and what it may use (audit AG17). */
export const AGENT_ROLE_COPY: RoleCopy[] = [
  { id: 'agent', label: 'Agent', hint: 'A saved assistant you pick for a chat', detail: 'Runs its own instructions, chosen tools and assigned skills in any chat you pick it for.' },
  { id: 'specialist', label: 'Specialist', hint: 'An expert other agents ask for help', detail: 'Kept out of the chat picker. Other agents ask it one question at a time, and you approve every request.' },
  { id: 'worker', label: 'Worker (helper)', hint: 'Used by delegate_task inside a task', detail: 'Gets a temporary chat with read-only or safe web tools and returns one short answer. It cannot send, change files or ask you things.' },
  { id: 'team', label: 'Team member', hint: 'A role inside a Team run', detail: 'Coordinates through the Teams feature: each member has its own role, tools and limits, and the team lead merges the output.' },
  { id: 'pal', label: 'Pal', hint: 'A character to talk or role-play with', detail: 'For conversation and role-play only; pals are never consulted by other agents and get no work tools by default.' },
];

/** A short line for a directory card: the first few capability groups, e.g. "Files, Memory, Phone". */
export function capabilitySummary(view: CapabilityView, max = 3): string {
  if (view.usesChatSettings && !view.shown.length) return 'Uses your chat tool settings';
  if (!view.shown.length) return 'Talks only, no tools';
  const labels = view.shown.map((g) => g.label);
  return labels.length > max ? `${labels.slice(0, max).join(', ')} and ${labels.length - max} more` : labels.join(', ');
}
