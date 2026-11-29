/**
 * The rules of a story or game kept by code, so a small model only has to narrate: where the player is, what they carry, their health and
 * stats, the quests, and the facts that have been established. Dice are rolled here from a saved seed (the same story always rolls the same
 * numbers in the same order, so reloading cannot change a result) and every change is checked, so the model cannot give the player an item
 * twice, bring them back from zero health, or forget what happened three scenes ago.
 */
interface Quest { id: number; text: string; done: boolean }
export interface Story {
  title: string; premise: string; genre: string; turn: number; location: string; hp: number; maxHp: number;
  stats: Record<string, number>; inventory: string[]; flags: Record<string, string>; quests: Quest[]; log: string[]; seed: number; rolls: number;
}

const MAX_INVENTORY = 30;
const MAX_LOG = 25;

export function newStory(a: { title: string; premise: string; genre?: string; location?: string; stats?: Record<string, number>; maxHp?: number; seed?: number }): Story {
  const stats: Record<string, number> = {};
  for (const [k, v] of Object.entries(a.stats ?? {}).slice(0, 8)) stats[k.trim().toLowerCase().slice(0, 20)] = Math.min(10, Math.max(-5, Math.round(Number(v) || 0)));
  const maxHp = Math.min(100, Math.max(1, Math.round(a.maxHp ?? 10)));
  return { title: a.title.trim(), premise: a.premise.trim().slice(0, 500), genre: (a.genre ?? 'adventure').trim().slice(0, 30), turn: 0, location: (a.location ?? 'the start').trim().slice(0, 80), hp: maxHp, maxHp, stats, inventory: [], flags: {}, quests: [], log: [], seed: a.seed ?? Math.floor(Math.random() * 2 ** 31), rolls: 0 };
}

/** A small seeded generator (mulberry32): the n-th number depends only on the seed and n. */
function random(seed: number, n: number): number {
  let t = (seed + Math.imul(n + 1, 0x6d2b79f5)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export interface RollResult { die: number; sides: number; modifier: number; total: number; difficulty: number; outcome: 'critical success' | 'success' | 'failure' | 'critical failure'; story: Story }

/** Rolls one die (default 20) plus the named stat against a difficulty. A natural top number or 1 is critical on a d20-style die (6 sides or more). */
export function roll(s: Story, o: { sides?: number; stat?: string; difficulty?: number }): RollResult | { error: string } {
  const sides = Math.round(o.sides ?? 20);
  if (sides < 2 || sides > 100) return { error: 'sides must be between 2 and 100.' };
  const stat = o.stat?.trim().toLowerCase();
  if (stat && !(stat in s.stats)) return { error: `There is no stat "${stat}". The stats are: ${Object.keys(s.stats).join(', ') || '(none)'}.` };
  const die = Math.floor(random(s.seed, s.rolls) * sides) + 1;
  const modifier = stat ? s.stats[stat] : 0;
  const total = die + modifier;
  const difficulty = Math.round(o.difficulty ?? Math.ceil(sides / 2) + 1);
  const crit = sides >= 6;
  const outcome = crit && die === sides ? 'critical success' : crit && die === 1 ? 'critical failure' : total >= difficulty ? 'success' : 'failure';
  return { die, sides, modifier, total, difficulty, outcome, story: { ...s, rolls: s.rolls + 1 } };
}

export interface Changes { location?: string; hp?: number; addItems?: string[]; removeItems?: string[]; flags?: Record<string, string>; addQuests?: string[]; completeQuests?: number[]; note?: string; stats?: Record<string, number> }

type Fail = { error: string } | null;

function applyHealth(states: { from: Story; next: Story }, hp: number, notes: string[]): Fail {
  const { from, next } = states;
  if (from.hp === 0 && hp > 0) return { error: 'The player is down (0 health). Health cannot be restored in this scene: describe a rescue and set a flag, or start a new scene.' };
  next.hp = Math.min(from.maxHp, Math.max(0, from.hp + Math.round(hp)));
  if (next.hp === 0) notes.push('The player is down.');
  return null;
}

function applyItems(next: Story, c: Changes, notes: string[]): Fail {
  for (const item of c.removeItems ?? []) {
    const at = next.inventory.findIndex((i) => i.toLowerCase() === item.trim().toLowerCase());
    if (at < 0) return { error: `The player does not have "${item}". They carry: ${next.inventory.join(', ') || 'nothing'}.` };
    next.inventory.splice(at, 1);
  }
  for (const item of c.addItems ?? []) {
    if (next.inventory.some((i) => i.toLowerCase() === item.trim().toLowerCase())) { notes.push(`Already carrying ${item}.`); continue; }
    if (next.inventory.length >= MAX_INVENTORY) return { error: `The player cannot carry more than ${MAX_INVENTORY} items.` };
    next.inventory.push(item.trim().slice(0, 60));
  }
  return null;
}

function applyQuestsAndStats(next: Story, c: Changes): Fail {
  for (const [k, v] of Object.entries(c.stats ?? {})) { if (!(k.toLowerCase() in next.stats)) return { error: `There is no stat "${k}".` }; next.stats[k.toLowerCase()] = Math.min(10, Math.max(-5, Math.round(Number(v)))); }
  for (const text of c.addQuests ?? []) next.quests.push({ id: Math.max(0, ...next.quests.map((q) => q.id)) + 1, text: text.trim().slice(0, 120), done: false });
  for (const id of c.completeQuests ?? []) {
    const q = next.quests.find((x) => x.id === id);
    if (!q) return { error: `There is no quest ${id}.` };
    q.done = true;
  }
  return null;
}

/** Applies a set of changes. Everything is checked first, and a bad change leaves the story as it was. */
export function update(s: Story, c: Changes): { story: Story; notes: string[] } | { error: string } {
  const next: Story = { ...s, inventory: [...s.inventory], flags: { ...s.flags }, quests: s.quests.map((q) => ({ ...q })), log: [...s.log], stats: { ...s.stats } };
  const notes: string[] = [];
  if (c.location) next.location = c.location.trim().slice(0, 80);
  for (const fail of [c.hp ? applyHealth({ from: s, next }, c.hp, notes) : null, applyItems(next, c, notes)]) if (fail) return fail;
  for (const [k, v] of Object.entries(c.flags ?? {}).slice(0, 20)) next.flags[k.trim().toLowerCase().slice(0, 30)] = String(v).slice(0, 100);
  const bad = applyQuestsAndStats(next, c);
  if (bad) return bad;
  next.turn += 1;
  if (c.note) next.log = [...next.log, `${next.turn}. ${c.note.trim().slice(0, 200)}`].slice(-MAX_LOG);
  return { story: next, notes };
}

/** The whole state in a few lines, what the model is told at each step. */
export function brief(s: Story): string {
  const quests = s.quests.map((q) => `${q.done ? '[done]' : '[open]'} ${q.id}. ${q.text}`).join('; ') || 'none';
  const flags = Object.entries(s.flags).map(([k, v]) => `${k}=${v}`).join(', ') || 'none';
  return `${s.title} (${s.genre}), turn ${s.turn}. At: ${s.location}. Health ${s.hp}/${s.maxHp}. Stats: ${Object.entries(s.stats).map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v}`).join(', ') || 'none'}. Carrying: ${s.inventory.join(', ') || 'nothing'}. Quests: ${quests}. Known: ${flags}. Recent: ${s.log.slice(-5).join(' | ') || 'nothing yet'}`;
}
