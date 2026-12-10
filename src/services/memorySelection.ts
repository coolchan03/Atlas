export type MemoryMode = 'all' | 'relevant' | 'off';
export type MemoryRule = 'always' | 'relevant' | 'paused';
export type MemoryRules = Record<string, MemoryRule>;
export type MemorySelection = { facts: string[]; query?: string; mode: MemoryMode; rules?: MemoryRules; maxChars: number };

export function memoryMode(value: unknown): MemoryMode {
  return value === 'relevant' || value === 'off' ? value : 'all';
}
export function memoryRule(value: unknown): MemoryRule | undefined {
  return value === 'always' || value === 'relevant' || value === 'paused' ? value : undefined;
}
const STOP = new Set('about after again also always and are before can could does for from have how into like may more most not our please should some than that the their them these they this those very was were what when where which who will with would you your'.split(' '));
const words = (s: string) => new Set((s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => w.length >= 3 && !STOP.has(w)).map(w => w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w));

export function pruneMemoryRules(facts: string[], rules: unknown): MemoryRules {
  if (!rules || typeof rules !== 'object') return {};
  const raw = rules as Record<string, unknown>;
  return Object.fromEntries(facts.flatMap(f => {
    const rule = Object.prototype.hasOwnProperty.call(raw, f) ? memoryRule(raw[f]) : undefined;
    return rule ? [[f, rule]] : [];
  }));
}

/** Limit optional remembered facts, leaving room for the actual task, system instructions and reply. */
export function memoryCharBudget(contextTokens: number): number {
  const context = Number.isFinite(contextTokens) && contextTokens > 0 ? contextTokens : 4096;
  return Math.max(0, Math.min(3200, Math.floor(context * 0.6)));
}

/** Deterministic, bounded, local lexical matching. No inference of new facts or cross-chat scans. */
export function selectMemories(input: MemorySelection): string[] {
  if (input.mode === 'off' || !Number.isFinite(input.maxChars) || input.maxChars <= 0) return [];
  const q = words(input.query ?? '');
  const selected: Array<{ fact: string; index: number; score: number }> = [];
  input.facts.forEach((fact, index) => {
    if (!fact.trim()) return;
    const rule = input.rules && Object.prototype.hasOwnProperty.call(input.rules, fact) ? input.rules[fact] : undefined;
    if (rule === 'paused') return;
    const overlap = [...words(fact)].filter(w => q.has(w)).length;
    const relevantOnly = rule === 'relevant' || (rule !== 'always' && input.mode === 'relevant');
    if (relevantOnly && !overlap) return;
    selected.push({ fact, index, score: rule === 'always' ? 100000 : overlap });
  });
  selected.sort((a, b) => b.score - a.score || b.index - a.index);
  const kept: typeof selected = [];
  const seen = new Set<string>();
  let room = input.maxChars;
  for (const item of selected) {
    const key = item.fact.toLowerCase().trim();
    const cost = item.fact.length + 16;
    if (seen.has(key) || cost > room) continue;
    room -= cost; seen.add(key); kept.push(item);
  }
  // Stable presentation order improves reuse of an unchanged prompt prefix.
  return kept.sort((a, b) => a.index - b.index).map(x => x.fact);
}
