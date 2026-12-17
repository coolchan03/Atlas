/**
 * The Atlantis home screen's sections (UI/UX spec part 12): which blocks it shows, in what order, and what goes in the
 * new ones (recent projects, agents, unfinished tasks). The person can hide and reorder sections; the defaults keep Home
 * useful and uncluttered, and the long list of tools starts folded. Pure, so the rules are tested without rendering.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type HomeSectionId = 'models' | 'chats' | 'continue' | 'projects' | 'agents' | 'tasks' | 'pinned' | 'favorites' | 'artifacts' | 'shortcuts' | 'reminders' | 'tools';

export interface HomeSectionDef { id: HomeSectionId; title: string; hint: string }

/** Default order. Starting a conversation is not a section: it is always at the top. */
export const HOME_SECTIONS: HomeSectionDef[] = [
  { id: 'models', title: 'Model status', hint: 'Which models are loaded, and a tap to change them' },
  { id: 'chats', title: 'Recent conversations', hint: 'Pick up where you left off' },
  { id: 'tasks', title: 'Unfinished tasks', hint: 'Running, waiting and failed jobs' },
  { id: 'pinned', title: 'Pinned tools', hint: 'Tools you pinned to Home, ready to use here' },
  { id: 'favorites', title: 'Favorite tools', hint: 'Your starred and recently used tools' },
  { id: 'projects', title: 'Recent projects', hint: 'The projects you worked in last' },
  { id: 'agents', title: 'Agents', hint: 'Who answers, and a tap to switch' },
  { id: 'artifacts', title: 'Recent artifacts', hint: 'Documents and code you made lately' },
  { id: 'continue', title: 'Continue learning', hint: 'Your course or lesson in progress' },
  { id: 'shortcuts', title: 'Shortcuts', hint: 'Home widgets and shortcuts you made' },
  { id: 'reminders', title: 'Reminders', hint: 'Reviews due and backup reminders' },
  { id: 'tools', title: 'Tools', hint: 'Everything else Atlantis can do, folded until you open it' },
];

const ALL = HOME_SECTIONS.map((s) => s.id);

export interface HomeLayout { order?: HomeSectionId[]; hidden?: HomeSectionId[]; toolsOpen?: boolean }

/** The sections to draw, in order: the person's order first, sections added later in their default place. */
export function arrangeHomeSections(layout: HomeLayout = {}): HomeSectionId[] {
  const known = (layout.order ?? []).filter((id, i, a) => ALL.includes(id) && a.indexOf(id) === i);
  const order = [...known];
  ALL.forEach((id, i) => {
    if (order.includes(id)) return;
    // A section the saved order does not know goes after its default predecessor, so new sections appear where they belong.
    const before = ALL.slice(0, i).reverse().find((p) => order.includes(p));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  });
  const hidden = new Set(layout.hidden ?? []);
  return order.filter((id) => !hidden.has(id));
}

export function setHomeSectionShown(layout: HomeLayout, id: HomeSectionId, shown: boolean): HomeLayout {
  const hidden = new Set(layout.hidden ?? []);
  if (shown) hidden.delete(id); else hidden.add(id);
  return { ...layout, hidden: ALL.filter((x) => hidden.has(x)) };
}

/** Moves a section one place up (-1) or down (+1) among all sections, shown or not. */
export function moveHomeSection(layout: HomeLayout, id: HomeSectionId, dir: -1 | 1): HomeLayout {
  const order = arrangeHomeSections({ order: layout.order });
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return layout;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...layout, order };
}

interface LayoutState { layout: HomeLayout; setLayout: (next: HomeLayout) => void; reset: () => void }
export const useHomeLayout = create<LayoutState>()(persist((set) => ({
  layout: {},
  setLayout: (layout) => set({ layout }),
  reset: () => set({ layout: {} }),
}), { name: 'atlantis-home-layout', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ layout: s.layout }) }));

interface Dated { id: string; updatedAt: string }

/** The projects worked in most recently: a project counts as touched when it or one of its chats changed. */
export function recentProjects<P extends Dated & { name: string; githubFolder?: boolean }>(
  projects: P[], conversations: Array<{ projectId?: string | null; updatedAt: string }>, limit = 4,
): P[] {
  const last = new Map<string, number>();
  for (const c of conversations) {
    if (!c.projectId) continue;
    const t = Date.parse(c.updatedAt) || 0;
    if (t > (last.get(c.projectId) ?? 0)) last.set(c.projectId, t);
  }
  const touched = (p: P) => Math.max(Date.parse(p.updatedAt) || 0, last.get(p.id) ?? 0);
  return projects.filter((p) => !p.githubFolder).sort((a, b) => touched(b) - touched(a)).slice(0, limit);
}

/** Tasks worth a look from Home: running or queued, failed, or cut off. Finished and cancelled ones are left out. */
export function unfinishedTasks<T extends { status: string; updatedAt: number }>(tasks: T[], limit = 3): T[] {
  const rank: Record<string, number> = { running: 0, queued: 1, failed: 2, interrupted: 3 };
  return tasks.filter((t) => t.status in rank)
    .sort((a, b) => rank[a.status] - rank[b.status] || b.updatedAt - a.updatedAt)
    .slice(0, limit);
}

/** The agents Home offers: the active one first, then working agents (no specialists or pals), Atlas last. */
export function homeAgents<A extends { id: string; name: string; hidden?: boolean; kind?: string }>(
  agents: A[], { activeId, isListed, limit = 5 }: { activeId: string | null | undefined; isListed: (a: A) => boolean; limit?: number },
): A[] {
  const active = agents.find((a) => a.id === activeId);
  const rest = agents.filter((a) => a.id !== activeId && a.id !== 'atlas' && isListed(a)).sort((a, b) => a.name.localeCompare(b.name));
  const atlas = agents.find((a) => a.id === 'atlas' && a.id !== activeId);
  const list = [...(active ? [active] : []), ...rest];
  return [...list.slice(0, atlas ? limit - 1 : limit), ...(atlas ? [atlas] : [])];
}

/** The newest artifacts by their latest revision, leaving out ones that belong to a locked project. */
export function recentArtifacts<A extends { id: string; source?: { projectId?: string }; revisions: Array<{ createdAt: number }> }>(
  artifacts: A[], lockedProjectIds: Set<string>, limit = 3,
): A[] {
  const latest = (a: A) => a.revisions.reduce((m, r) => Math.max(m, r.createdAt), 0);
  return artifacts.filter((a) => !(a.source?.projectId && lockedProjectIds.has(a.source.projectId)))
    .sort((a, b) => latest(b) - latest(a)).slice(0, limit);
}
