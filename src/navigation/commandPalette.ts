/**
 * Command palette matching: a fuzzy match over screen names and actions. Every query character must appear in the label in order;
 * matches score higher when they are contiguous, start a word, or start the label. Pure, so it is tested without a device.
 */

export interface PaletteItem {
  id: string;
  label: string;
  /** 'screen' opens a route, 'action' runs a named action; 'chat', 'project' and 'artifact' open that item (ids `kind:id`). */
  kind: 'screen' | 'action' | 'chat' | 'project' | 'artifact';
  /** Second line, such as the project a chat is in. */
  detail?: string;
  /** Extra words that match too (e.g. 'settings' for the Settings screen). */
  keywords?: string[];
}

/** Score for a label against a query, or `null` when the query does not match. Higher is better. */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLocaleLowerCase();
  const t = text.toLocaleLowerCase();
  if (!q) return 0;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 500 - t.length * 0.01;
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return null;
    // Contiguous runs and word starts (after space, dash or underscore) earn more than scattered letters.
    const wordStart = found === 0 || /[\s\-_/]/.test(t[found - 1]);
    score += found === prev + 1 ? 8 : 1;
    if (wordStart) score += 5;
    score -= (found - ti) * 0.1;
    prev = found;
    ti = found + 1;
  }
  return score;
}

/** The items that match the query, best first. Ties keep the original order. An empty query returns every item in order. */
export function rankPaletteItems(items: PaletteItem[], query: string, limit = 20): PaletteItem[] {
  if (!query.trim()) return items.slice(0, limit);
  const scored: { item: PaletteItem; score: number; index: number }[] = [];
  items.forEach((item, index) => {
    const candidates = [item.label, ...(item.keywords ?? [])]
      .map((text) => fuzzyScore(query, text))
      .filter((s): s is number => s !== null);
    if (candidates.length) scored.push({ item, score: Math.max(...candidates), index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map((s) => s.item);
}

export const KIND_LABELS: Record<PaletteItem['kind'], string> = { screen: 'Screen', action: 'Action', chat: 'Chat', project: 'Project', artifact: 'Artifact' };

/** Chats, projects and artifacts as palette entries, so the palette also finds things by name. Newest chats first, capped. */
export function itemEntries(
  { chats, projects, artifacts }: {
    chats: Array<{ id: string; title: string; updatedAt: string }>;
    projects: Array<{ id: string; name: string }>;
    artifacts: Array<{ id: string; title: string }>;
  },
  limit = 40,
): PaletteItem[] {
  const recent = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
  return [
    ...recent.map((c) => ({ id: `chat:${c.id}`, label: c.title || 'New chat', kind: 'chat' as const })),
    ...projects.slice(0, limit).map((p) => ({ id: `project:${p.id}`, label: p.name, kind: 'project' as const })),
    ...artifacts.slice(0, limit).map((a) => ({ id: `artifact:${a.id}`, label: a.title, kind: 'artifact' as const })),
  ];
}

/** Moves the highlighted row with the arrow keys, wrapping at the ends. */
export const stepSelection = (index: number, count: number, step: 1 | -1): number => (count ? (index + step + count) % count : 0);
