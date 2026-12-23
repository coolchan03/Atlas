/**
 * Projects inside projects (folders). A project can sit inside another with `parentId`; folder hierarchy is independent from the explicit
 * document-sharing permissions. Pure, so it is tested without a screen.
 */
export interface TreeNode { id: string; parentId?: string; shareDocumentsWithChildren?: boolean }

export const childrenOf = <T extends TreeNode>(projects: T[], id: string): T[] => projects.filter((p) => p.parentId === id);

/** The folders a project is inside, nearest first. Stops at a missing folder or a loop, so bad data cannot hang the app. */
export function ancestorsOf(projects: TreeNode[], id: string): string[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const out: string[] = [];
  let at = byId.get(id)?.parentId;
  while (at && byId.has(at) && !out.includes(at) && at !== id) { out.push(at); at = byId.get(at)?.parentId; }
  return out;
}

/** The project and folders that explicitly share their documents with descendants. */
export function scopeIds(projects: TreeNode[], id: string): string[] {
  const byId = new Map(projects.map((project) => [project.id, project]));
  return [id, ...ancestorsOf(projects, id).filter((ancestorId) => {
    const ancestor = byId.get(ancestorId);
    // Preserve sharing for existing folder trees. New projects always persist an explicit choice.
    return ancestor?.shareDocumentsWithChildren !== false;
  })];
}

/** Whether putting `id` inside `parentId` would make a loop (a folder inside itself or inside something it holds). */
export const wouldLoop = (projects: TreeNode[], id: string, parentId: string): boolean => parentId === id || ancestorsOf(projects, parentId).includes(id);

/** Every project inside a folder, at any depth. */
export function descendantsOf<T extends TreeNode>(projects: T[], id: string, seen = new Set<string>()): T[] {
  const out: T[] = [];
  for (const c of childrenOf(projects, id)) { if (seen.has(c.id)) continue; seen.add(c.id); out.push(c, ...descendantsOf(projects, c.id, seen)); }
  return out;
}

/** One project and all the folders above it, from the top-level folder down to the project itself. */
export function projectPath<T extends TreeNode>(projects: T[], id: string): T[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const self = byId.get(id);
  if (!self) return [];
  const parents = ancestorsOf(projects, id).reverse().map((ancestorId) => byId.get(ancestorId)).filter((p): p is T => !!p);
  return [...parents, self];
}

/** Folder names from the top level down to this project, with a plain fallback for an unnamed record. */
export function projectPathNames(projects: Array<TreeNode & { name?: string }>, id: string): string[] {
  return projectPath(projects, id).map((p) => (p.name ?? '').trim() || 'Untitled project');
}

export interface ProjectSearchHit<T> {
  project: T;
  /** Folder names from the top level down to this project. */
  path: string[];
  depth: number;
}

/**
 * Finds projects at any depth whose name, description or folder path matches every word in the query.
 * The flat result shows nested projects even while their folders are closed, so nothing stays hidden in a search.
 */
export function searchProjects<T extends TreeNode & { name?: string; description?: string }>(projects: T[], query: string): ProjectSearchHit<T>[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const out: ProjectSearchHit<T>[] = [];
  for (const project of projects) {
    const id = project.id;
    const path = projectPathNames(projects, id);
    const haystack = `${project.name ?? ''} ${project.description ?? ''} ${path.join(' ')}`.toLowerCase();
    if (!terms.every((term) => haystack.includes(term))) continue;
    out.push({ project, path, depth: Math.max(0, path.length - 1) });
  }
  return out.sort((a, b) => a.depth - b.depth
    || String(a.project.name ?? '').localeCompare(String(b.project.name ?? ''))
    || a.project.id.localeCompare(b.project.id));
}

/** How many projects sit directly inside a folder, and how many sit anywhere below it. */
export function folderCounts<T extends TreeNode>(projects: T[], id: string): { children: number; descendants: number } {
  return { children: childrenOf(projects, id).length, descendants: descendantsOf(projects, id).length };
}

export interface Row<T> { project: T; depth: number; folder: boolean; open: boolean }

/**
 * The list a person sees: the projects that are not inside another (a project whose folder is gone counts as top level), and under each
 * folder that is open the projects inside it, indented. `order` sorts each level.
 */
export function listRows<T extends TreeNode>(projects: T[], open: Set<string>, order: (a: T, b: T) => number): Row<T>[] {
  const ids = new Set(projects.map((p) => p.id));
  const out: Row<T>[] = [];
  const walk = (list: T[], depth: number, seen: Set<string>) => {
    for (const project of [...list].sort(order)) {
      if (seen.has(project.id)) continue;
      const kids = childrenOf(projects, project.id);
      const isOpen = open.has(project.id);
      out.push({ project, depth, folder: kids.length > 0, open: isOpen });
      if (kids.length && isOpen) walk(kids, depth + 1, new Set([...seen, project.id]));
    }
  };
  walk(projects.filter((p) => !p.parentId || !ids.has(p.parentId)), 0, new Set());
  return out;
}
