/**
 * Information architecture (audit H01): each function has one home. The main areas are Home, Chats, Projects,
 * Agents, Work, Files, Models, Tools and Settings. Older shell destinations (artifacts, tasks, more) map onto these
 * homes instead of adding more top-level places.
 */
import type { DestinationId } from './shell';

export type HomeId = 'home' | 'chats' | 'projects' | 'agents' | 'work' | 'files' | 'models' | 'tools' | 'settings';

export interface HomeArea {
  id: HomeId;
  label: string;
  description: string;
  /** Words the area owns, used to find the one home for a feature. */
  includes: string[];
}

export const HOME_AREAS: HomeArea[] = [
  { id: 'home', label: 'Home', description: 'Start here: recent chats, the active agent and what needs attention.', includes: ['home', 'start', 'overview', 'dashboard', 'welcome', 'checklist'] },
  { id: 'chats', label: 'Chats', description: 'Conversations with Shelly and your agents.', includes: ['chat', 'chats', 'conversations', 'messages', 'search chats'] },
  { id: 'projects', label: 'Projects', description: 'Project workspaces, folders, documents, decisions and linked repositories.', includes: ['projects', 'folders', 'documents', 'knowledge', 'decisions', 'repositories'] },
  { id: 'agents', label: 'Agents', description: 'Agents, specialists, team members and their tools, skills and models.', includes: ['agents', 'specialists', 'team members', 'roles', 'workers', 'pals', 'agent lab'] },
  { id: 'work', label: 'Work', description: 'Running, queued, waiting, failed and finished jobs across chats, teams, coding and schedules.', includes: ['work', 'tasks', 'jobs', 'runs', 'scheduled', 'teams', 'coding runs'] },
  { id: 'files', label: 'Files', description: 'Artifacts, exports, diffs and research outputs.', includes: ['artifacts', 'files', 'exports', 'outputs', 'downloads'] },
  { id: 'models', label: 'Models', description: 'Downloaded models, model tests, backends and suitability.', includes: ['models', 'llm', 'image models', 'voice models', 'backends'] },
  { id: 'tools', label: 'Tools', description: 'The tools library, tool settings and connectors.', includes: ['tools', 'widgets', 'utilities', 'connectors', 'mcp', 'search settings'] },
  { id: 'settings', label: 'Settings', description: 'Preferences, memory, privacy, appearance, backup, diagnostics and advanced controls.', includes: ['settings', 'preferences', 'memory', 'privacy', 'appearance', 'backup', 'diagnostics'] },
];

/** Maps the shell destinations onto the nine homes. `more` is a menu, so it maps to Home. */
export const DESTINATION_HOME: Record<DestinationId, HomeId> = {
  home: 'home',
  chats: 'chats',
  projects: 'projects',
  agents: 'agents',
  artifacts: 'files',
  tools: 'tools',
  tasks: 'work',
  settings: 'settings',
  more: 'home',
};

export const homeArea = (id: HomeId): HomeArea => HOME_AREAS.find((area) => area.id === id)!;

/** The one home that owns a feature word or phrase, or undefined when none claims it. */
export function areaForFeature(feature: string): HomeArea | undefined {
  const wanted = feature.trim().toLowerCase();
  if (!wanted) return undefined;
  return HOME_AREAS.find((area) => area.includes.includes(wanted))
    ?? HOME_AREAS.find((area) => area.includes.some((word) => word.startsWith(wanted) || wanted.includes(word)));
}

/** Features claimed by more than one area; should stay empty so ownership is unambiguous. */
export function sharedFeatureWords(): string[] {
  const seen = new Map<string, HomeId>();
  const shared: string[] = [];
  for (const area of HOME_AREAS) {
    for (const word of area.includes) {
      const first = seen.get(word);
      if (first && first !== area.id) shared.push(word);
      else seen.set(word, area.id);
    }
  }
  return shared;
}
