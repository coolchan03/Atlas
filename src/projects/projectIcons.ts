/** The icons a project or folder can use in lists, headers and previews. */
import type { Project } from '../types';

export interface ProjectIconOption { id: string; label: string }

export const PROJECT_ICON_OPTIONS: readonly ProjectIconOption[] = [
  { id: 'folder', label: 'Folder' },
  { id: 'book', label: 'Book' },
  { id: 'book-open', label: 'Reading' },
  { id: 'briefcase', label: 'Work' },
  { id: 'code', label: 'Code' },
  { id: 'dollar-sign', label: 'Money' },
  { id: 'heart', label: 'Health' },
  { id: 'home', label: 'Home' },
  { id: 'star', label: 'Star' },
  { id: 'flag', label: 'Goal' },
  { id: 'map', label: 'Travel' },
  { id: 'globe', label: 'World' },
  { id: 'music', label: 'Music' },
  { id: 'camera', label: 'Photos' },
  { id: 'coffee', label: 'Food' },
  { id: 'activity', label: 'Fitness' },
  { id: 'clipboard', label: 'Plans' },
  { id: 'compass', label: 'Explore' },
  { id: 'cpu', label: 'AI' },
  { id: 'file-text', label: 'Documents' },
  { id: 'key', label: 'Private' },
  { id: 'layers', label: 'Collection' },
  { id: 'send', label: 'Outreach' },
  { id: 'shield', label: 'Security' },
  { id: 'shopping-cart', label: 'Shopping' },
  { id: 'terminal', label: 'Coding' },
  { id: 'tool', label: 'Tools' },
  { id: 'trending-up', label: 'Business' },
  { id: 'users', label: 'People' },
  { id: 'zap', label: 'Fast' },
];

const ICON_IDS = new Set(PROJECT_ICON_OPTIONS.map((option) => option.id));

/** True when the saved value is one of the offered Feather icon names. */
export const isProjectIcon = (value: unknown): value is string => typeof value === 'string' && ICON_IDS.has(value);

/** The chosen icon for a project or folder; folders fall back to a folder icon, projects to their first letter (null). */
export function projectIconName(
  project: Pick<Project, 'iconName' | 'pinVerifier'>,
  isFolder = false,
): string | null {
  if (project.pinVerifier) return 'lock';
  if (isProjectIcon(project.iconName)) return project.iconName;
  return isFolder ? 'folder' : null;
}
