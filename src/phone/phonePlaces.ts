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
  /** The bar item this place is, when it can be on the bar; it is left out of More while it is. */
  navId?: NavItemId;
}

export const PHONE_PLACES: PhonePlace[] = [
  { id: 'home', navId: 'home', tab: 'HomeTab', icon: 'home', title: 'Home', description: 'Recent chats, projects and quick starts' },
  { id: 'chats', navId: 'chats', tab: 'ChatsTab', icon: 'message-circle', title: 'Chats', description: 'All conversations' },
  { id: 'projects', navId: 'workspace', tab: 'ProjectsTab', icon: 'folder', title: 'Projects', description: 'Chats, files and instructions grouped by topic' },
  { id: 'agents', navId: 'agents', tab: 'AgentsTab', icon: 'users', title: 'Agents', description: 'Your agents, pals and the Atlas emergency agent' },
  { id: 'tools', navId: 'tools', tab: 'ToolsTab', icon: 'tool', title: 'Tools and widgets', description: 'Widgets, offline tools and what the model may use' },
  { id: 'artifacts', navId: 'artifacts', screen: 'Artifacts', icon: 'layers', title: 'Artifacts', description: 'Documents, code and widgets you made' },
  { id: 'tasks', navId: 'tasks', screen: 'TaskCenter', icon: 'check-square', title: 'Tasks', description: 'Scheduled and long-running tasks' },
  { id: 'documents', screen: 'PhoneDocuments', icon: 'file-text', title: 'Documents', description: 'Project documents, and asking about a file' },
  { id: 'models', navId: 'models', tab: 'ModelsTab', icon: 'cpu', title: 'Models', description: 'Download and choose models' },
  { id: 'model-manager', screen: 'ModelManager', icon: 'sliders', title: 'Model manager', description: 'Which models are loaded, and freeing up space' },
  { id: 'knowledge', screen: 'MemoryCenter', icon: 'database', title: 'Memory and knowledge', description: 'What the assistant remembers and your notes' },
];

export const PHONE_SETTINGS: PhonePlace[] = [
  { id: 'settings', navId: 'settings', tab: 'SettingsTab', icon: 'settings', title: 'Settings', description: 'Appearance, models, privacy and more' },
  { id: 'appearance', screen: 'Appearance', icon: 'droplet', title: 'Appearance', description: 'Theme, chat look and layout' },
  { id: 'diagnostics', screen: 'SelfCheck', icon: 'activity', title: 'Diagnostics', description: 'Check that everything works' },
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
