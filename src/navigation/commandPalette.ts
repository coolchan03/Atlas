/**
 * Command palette matching: a fuzzy match over screens, actions, chats, projects, artifacts, agents, skills, tools,
 * models and settings. Every query character must appear in the label in order; matches score higher when they are
 * contiguous, start a word, or start the label. Pure, so it is tested without a device.
 */

export type PaletteKind = 'screen' | 'action' | 'chat' | 'project' | 'artifact' | 'agent' | 'skill' | 'tool' | 'model' | 'setting';

export interface PaletteItem {
  id: string;
  label: string;
  /** Kinds open a route or run an action; chats, projects, artifacts, agents, models and settings open that item. */
  kind: PaletteKind;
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

export const KIND_LABELS: Record<PaletteKind, string> = {
  screen: 'Screen', action: 'Action', chat: 'Chat', project: 'Project', artifact: 'Artifact',
  agent: 'Agent', skill: 'Skill', tool: 'Tool', model: 'Model', setting: 'Setting',
};

export type PaletteScope = 'all' | PaletteKind;

/** Scope filters shown as chips in the palette. "All" keeps the old mixed list. */
export const PALETTE_SCOPES: Array<{ id: PaletteScope; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'screen', label: 'Screens' },
  { id: 'action', label: 'Actions' },
  { id: 'chat', label: 'Chats' },
  { id: 'project', label: 'Projects' },
  { id: 'artifact', label: 'Files' },
  { id: 'agent', label: 'Agents' },
  { id: 'skill', label: 'Skills' },
  { id: 'tool', label: 'Tools' },
  { id: 'model', label: 'Models' },
  { id: 'setting', label: 'Settings' },
];

/** Keeps only items of the chosen scope ("all" keeps everything). */
export const filterByScope = (items: PaletteItem[], scope: PaletteScope): PaletteItem[] =>
  scope === 'all' ? items : items.filter((item) => item.kind === scope);

/** Encodes a settings page (and its params, when it needs one) into a palette id that runPaletteItem can decode. */
export function settingPaletteId(route: string, params?: object): string {
  return params && Object.keys(params).length > 0
    ? `setting:${encodeURIComponent(JSON.stringify({ route, params }))}`
    : `setting:${route}`;
}

/** Decodes a setting palette id back to its route and params, or null when it is malformed. */
export function parseSettingPaletteId(itemId: string): { route: string; params?: object } | null {
  if (!itemId) return null;
  if (itemId.startsWith('{') || itemId.startsWith('%7B')) {
    let decoded: string;
    try {
      decoded = itemId.startsWith('{') ? itemId : decodeURIComponent(itemId);
    } catch {
      return null;
    }
    try {
      const parsed = JSON.parse(decoded) as { route?: unknown; params?: unknown };
      if (typeof parsed.route === 'string' && parsed.route) {
        return { route: parsed.route, params: typeof parsed.params === 'object' && parsed.params ? parsed.params : undefined };
      }
    } catch {
      return null;
    }
    return null;
  }
  return { route: itemId };
}

export interface PaletteEntrySources {
  chats: Array<{ id: string; title: string; updatedAt: string }>;
  projects: Array<{ id: string; name: string; kind?: string; pinVerifier?: string }>;
  artifacts: Array<{ id: string; title: string }>;
  agents?: Array<{ id: string; name: string; hidden?: boolean }>;
  skills?: Array<{ name: string }>;
  tools?: Array<{ id: string; displayName: string }>;
  models?: Array<{ id: string; name?: string }>;
  settings?: Array<{ label: string; route: string; params?: object }>;
}

/** The parts of a business a person jumps to from anywhere. */
const BUSINESS_PLACES = [['today', 'Today'], ['records', 'Records'], ['clients', 'Clients'], ['leads', 'Lead queue'], ['calendar', 'Social calendar'], ['profile', 'Business profile']] as const;

/** Chats, projects, artifacts, agents, skills, tools, models and settings as palette entries. Newest chats first, capped. */
export function itemEntries(
  { chats, projects, artifacts, agents = [], skills = [], tools = [], models = [], settings = [] }: PaletteEntrySources,
  limit = 40,
): PaletteItem[] {
  const recent = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
  return [
    ...recent.map((c) => ({ id: `chat:${c.id}`, label: c.title || 'New chat', kind: 'chat' as const })),
    ...projects.slice(0, limit).map((p) => ({ id: `project:${p.id}`, label: p.name, kind: 'project' as const })),
    ...projects.filter((p) => p.kind === 'business' && !p.pinVerifier).slice(0, 5).flatMap((p) => BUSINESS_PLACES.map(([tab, label]) => (
      { id: `business:${p.id}:${tab}`, label: `${p.name}: ${label}`, kind: 'project' as const, keywords: ['business', label.toLowerCase()] }
    ))),
    ...artifacts.slice(0, limit).map((a) => ({ id: `artifact:${a.id}`, label: a.title, kind: 'artifact' as const })),
    ...agents.filter((a) => !a.hidden && a.name.trim()).slice(0, limit).map((a) => ({ id: `agent:${a.id}`, label: a.name, kind: 'agent' as const, detail: 'Agent' })),
    ...skills.filter((s) => s.name.trim()).slice(0, limit).map((s) => ({ id: `skill:${s.name}`, label: s.name, kind: 'skill' as const, detail: 'Skill' })),
    ...tools.slice(0, limit).map((t) => ({ id: `tool:${t.id}`, label: t.displayName || t.id, kind: 'tool' as const, detail: 'Tool' })),
    ...models.slice(0, limit).map((m) => ({ id: `model:${m.id}`, label: m.name || m.id, kind: 'model' as const, detail: 'Model' })),
    ...settings.slice(0, limit).map((s) => ({ id: settingPaletteId(s.route, s.params), label: s.label, kind: 'setting' as const, detail: 'Setting' })),
  ];
}

/** Moves the highlighted row with the arrow keys, wrapping at the ends. */
export const stepSelection = (index: number, count: number, step: 1 | -1): number => (count ? (index + step + count) % count : 0);
