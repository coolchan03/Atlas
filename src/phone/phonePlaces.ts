/**
 * The places a phone reaches from More: every destination that is not on the bottom bar, plus the screens a phone has
 * no bar room for (Models, Documents, Memory). Pure, so Easy Mode and custom bars are tested without a device.
 */
import type { NavItemId } from '../utils/navBar';

export interface PhonePlace {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** A bottom-bar tab inside Main. */
  tab?: string;
  /** A full-screen route in the root stack. */
  screen?: string;
  /** Starting values for the screen (for example the open Models hub tab). */
  params?: object;
  /** The bar item this place is, when it can be on the bar; it is left out of More while it is. */
  navId?: NavItemId;
}

export const PHONE_PLACES: PhonePlace[] = [
  { id: 'home', navId: 'home', tab: 'HomeTab', icon: 'home', title: 'Home', description: 'Recent chats, projects and quick starts' },
  { id: 'chats', navId: 'chats', tab: 'ChatsTab', icon: 'message-circle', title: 'Chats', description: 'All conversations' },
  { id: 'projects', navId: 'workspace', tab: 'ProjectsTab', icon: 'folder', title: 'Projects', description: 'Chats, files and instructions grouped by topic' },
  { id: 'agents', navId: 'agents', tab: 'AgentsTab', icon: 'users', title: 'Agents', description: 'Your agents, pals and the Atlas emergency agent' },
  { id: 'tools', navId: 'tools', tab: 'ToolsTab', icon: 'tool', title: 'Tools library', description: 'Mini apps, AI tools, skills and agents' },
  { id: 'artifacts', navId: 'artifacts', screen: 'Artifacts', icon: 'layers', title: 'Artifacts', description: 'Documents, code and widgets you made' },
  { id: 'tasks', navId: 'tasks', screen: 'TaskCenter', icon: 'check-square', title: 'Tasks', description: 'Scheduled and long-running tasks' },
  { id: 'documents', screen: 'DocumentsData', icon: 'file-text', title: 'Documents & data', description: 'Project documents, document tools, CSV editor and previews' },
  { id: 'files-folders', screen: 'FilesFolders', icon: 'folder', title: 'Files & folders', description: 'Files helper and folder helper' },
  { id: 'learning-memory', screen: 'LearningMemory', icon: 'book-open', title: 'Learning & memory', description: 'AI learning history, Teach the AI and learned facts' },
  { id: 'connections', screen: 'ConnectionsAutomation', icon: 'plug', title: 'Connections & automation', description: 'MCP servers, APIs and hooks' },
  { id: 'power-hub', screen: 'PowerHub', icon: 'cpu', title: 'Swarm & team hub', description: 'Swarm, plugins, channels, coding, artifacts, memory, spaces and trust' },
  { id: 'learn', screen: 'Learn', icon: 'book', title: 'Learn', description: 'Study planner, exam prep, tutor and travel languages' },
  { id: 'models', navId: 'models', tab: 'ModelsTab', icon: 'cpu', title: 'Models', description: 'Download and choose models' },
  { id: 'model-manager', screen: 'ModelHub', params: { tab: 'installed' }, icon: 'cpu', title: 'Installed models', description: 'Load, unload, test and change the tool budget in the Models hub' },
  { id: 'knowledge', screen: 'KnowledgeLibrary', icon: 'database', title: 'Knowledge & library', description: 'Your notes, saved facts, knowledge base and offline books' },
  { id: 'sync-conflicts', screen: 'SyncConflict', icon: 'git-merge', title: 'Sync conflicts', description: 'Compare two versions and choose what to keep' },
];

export const PHONE_SETTINGS: PhonePlace[] = [
  // Appearance and Diagnostics live inside Settings, so More keeps one Settings entry instead of listing them again.
  { id: 'settings', navId: 'settings', tab: 'SettingsTab', icon: 'settings', title: 'Settings', description: 'Appearance, models, privacy and more' },
];

/** The places not already one tap away on the bar. */
export function offBar(places: PhonePlace[], bar: NavItemId[]): PhonePlace[] {
  return places.filter((p) => !p.navId || !bar.includes(p.navId));
}

/** Filters places by a search typed on a phone page: title or description, any word, case-insensitive. */
export function matchPlaces<T extends { title: string; description?: string }>(places: T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return places;
  return places.filter((p) => {
    const text = `${p.title} ${p.description ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
