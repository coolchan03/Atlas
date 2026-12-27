/**
 * The Tools library's list, built from what the app already has: widgets and utilities from the widget host, the tools
 * agents use in chats, installed skills and agents. Pure, so the screen and its tests share one answer. The four kinds
 * stay apart on screen because they work differently: a widget or utility you use yourself, an agent tool runs inside a
 * chat, a skill is thinking and writing guidance for the model, and an agent is someone to talk to.
 */
import type { ToolCategory } from '../widgets/host/types';

export type LibraryKind = 'widget' | 'utility' | 'background' | 'skill' | 'agent';

export interface LibraryItem {
  id: string;
  kind: LibraryKind;
  title: string;
  description: string;
  icon: string;
  /** Widgets and utilities only: the library group they sit in. */
  category?: ToolCategory;
  /** Why it can't be used here, when it can't. */
  unavailable?: string;
}

export type LibraryFilter = 'all' | 'mini-app' | 'background' | 'skill' | 'agent';

export const KIND_LABELS: Record<LibraryKind, string> = {
  widget: 'Mini App',
  utility: 'Mini App',
  background: 'AI Tool',
  skill: 'Skill',
  agent: 'Agent',
};

export const KIND_FILTERS: Array<{ id: LibraryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mini-app', label: 'Mini Apps' },
  { id: 'background', label: 'AI Tools' },
  { id: 'skill', label: 'Skills' },
  { id: 'agent', label: 'Agents' },
];

/** Things you open and use yourself, which can be favorites, pinned and listed as recently used. */
export const isUsable = (item: LibraryItem): boolean => item.kind === 'widget' || item.kind === 'utility';

/** Tools most people never need: kept together under "Unusual tools" instead of the main groups. */
export const UNUSUAL_ROUTES: readonly string[] = ['FieldGuides', 'TimeCapsule', 'Journal', 'People', 'DrugReference'];
export const isUnusual = (item: LibraryItem): boolean => UNUSUAL_ROUTES.some((route) => item.id === `app:${route}`);

interface Sources {
  widgets: Array<{ id: string; title: string; description: string; icon: string; category: ToolCategory; kind: 'widget' | 'utility'; unavailable?: () => string | undefined }>;
  agentTools: Array<{ id: string; displayName: string; description: string; icon: string; hidden?: boolean }>;
  skills: Array<{ name: string; description: string; enabled: boolean }>;
  agents: Array<{ id: string; name: string; description: string; hidden?: boolean }>;
}

export function buildCatalog({ widgets, agentTools, skills, agents }: Sources): LibraryItem[] {
  return [
    ...widgets.map((w): LibraryItem => ({
      id: w.id, kind: w.kind, title: w.title, description: w.description, icon: w.icon, category: w.category, unavailable: w.unavailable?.(),
    })),
    ...agentTools.filter((t) => !t.hidden).map((t): LibraryItem => ({
      id: `tool:${t.id}`, kind: 'background', title: t.displayName, description: t.description, icon: t.icon,
    })),
    ...skills.map((s): LibraryItem => ({
      id: `skill:${s.name}`, kind: 'skill', title: s.name, description: s.description, icon: 'list',
      unavailable: s.enabled ? undefined : 'Switched off in Skills',
    })),
    ...agents.filter((a) => !a.hidden).map((a): LibraryItem => ({
      id: `agent:${a.id}`, kind: 'agent', title: a.name, description: a.description, icon: a.id === 'atlas' ? 'life-buoy' : 'user',
    })),
  ];
}

/** Matches every word of the query against the title and description, in any order. */
export function filterCatalog(items: LibraryItem[], { query = '', kind = 'all' }: { query?: string; kind?: LibraryFilter }): LibraryItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const kindOk = (i: LibraryItem) => kind === 'all' || (kind === 'mini-app' ? isUsable(i) : i.kind === kind);
  return items.filter((i) => kindOk(i)
    && words.every((w) => `${i.title} ${i.description}`.toLowerCase().includes(w)));
}

/** Items in the order of the ids given (favorites, recently used), skipping ids that no longer exist. */
export const pickByIds = (items: LibraryItem[], ids: string[]): LibraryItem[] =>
  ids.map((id) => items.find((i) => i.id === id)).filter((i): i is LibraryItem => !!i);

/** Widgets and utilities grouped by category in the library's category order, empty groups left out. */
export function groupByCategory(items: LibraryItem[], order: Array<{ id: ToolCategory; label: string }>): Array<{ id: ToolCategory; label: string; items: LibraryItem[] }> {
  return order
    .map((c) => ({ ...c, items: items.filter((i) => isUsable(i) && !isUnusual(i) && i.category === c.id).sort((a, b) => a.title.localeCompare(b.title)) }))
    .filter((g) => g.items.length > 0);
}
