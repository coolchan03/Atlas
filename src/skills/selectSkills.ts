/**
 * Which installed skill applies to a message, and the note that puts its instructions in the prompt. A skill applies when the
 * person calls it by name ("/summarize-notes ...") or when the message shares enough words with its name and description.
 * Only the best match is used and it is cut to fit the model's context (a small model has little room), so a skill never
 * crowds out the chat. Pure, so it is tested without a device.
 */
import type { Skill } from './skillsStore';
import { skillSteps } from './skillSteps';

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'you', 'your', 'use', 'when', 'from', 'are', 'can', 'will', 'has', 'have', 'not', 'any', 'all', 'how', 'what', 'please', 'about', 'into', 'its', 'they', 'them', 'then', 'also', 'such', 'like', 'make', 'just', 'does', 'did']);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
/** A rough stem: the ending taken off, and a final e too, so style, styles and styled meet. */
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '').replace(/e$/, '') : w);

/** Short words people type for a skill whose real name is longer. */
const SKILL_ALIASES: Record<string, string> = { convert: 'bank-statement-to-csv', statement: 'bank-statement-to-csv', statements: 'bank-statement-to-csv', csv: 'bank-statement-to-csv' };

/** The skills a typed word can mean: the exact name, an alias, or the one skill whose name starts with it. */
function namedBy(word: string, skills: Skill[]): Skill | undefined {
  const callable = skills.filter((s) => s.enabled && s.userInvocable);
  const exact = callable.find((s) => s.name === word) ?? callable.find((s) => s.name === SKILL_ALIASES[word]);
  if (exact) return exact;
  const starts = callable.filter((s) => s.name.startsWith(word));
  return starts.length === 1 ? starts[0] : undefined;
}

/** The skill named at the start of the message ("/name rest"), if it can be called that way. */
export function calledSkill(message: string, skills: Skill[]): Skill | undefined {
  const m = /^\s*\/([a-z0-9-]+)\b/i.exec(message);
  return m ? namedBy(m[1].toLowerCase(), skills) : undefined;
}

/** Words shared between the message and a skill, name words counting triple. */
export function relevance(message: string, skill: Skill): number {
  const have = new Set(words(message).map(stem));
  const name = new Set(words(skill.name.replace(/-/g, ' ')).map(stem));
  const description = new Set(words(skill.description).map(stem));
  let score = 0;
  for (const w of have) score += (name.has(w) ? 3 : 0) + (description.has(w) ? 1 : 0);
  return score;
}

/** Skill text that fits: the model's context decides how much room there is. */
export const skillBudgetChars = (contextTokens: number) => (contextTokens <= 4096 ? 1500 : contextTokens <= 8192 ? 3500 : 6000);

/** Bounded instructions and only the reference passages relevant to this request. */
export function skillInstructions(skill: Skill, message: string, contextTokens: number): string {
  const room = skillBudgetChars(contextTokens);
  const files = skill.resources ?? [];
  const bodyRoom = files.length ? Math.round(room * 0.65) : room;
  const body = skill.body.length > bodyRoom ? `${skill.body.slice(0, bodyRoom).trimEnd()}\n[... the rest of this skill was left out to fit the model's memory]` : skill.body;
  const refs = files.length ? relevantReferences(message, files, room - body.length) : [];
  const references = refs.length ? `\n\nFROM THE SKILL'S REFERENCE FILES (${files.map((f) => f.name).join(', ')}; only the parts that match the request):\n${refs.join('\n\n')}` : '';
  const hint = skill.body.length > bodyRoom && skillSteps(skill.body).length >= 2 ? `\n[This skill is long. To do the whole job, call work_in_steps with skill "${skill.name}" and the job in the user's words.]` : '';
  return `SKILL "${skill.name}" (instructions the user enabled; follow them for this request):\n${body}${references}${hint}`;
}

/** The most skills listed in the prompt, so a large installed pack cannot crowd out the chat. */
export const SKILL_CATALOG_LIMIT = 40;

/** All enabled skills, with short descriptions so the model can choose without loading every instruction file. */
export function skillCatalog(skills: Skill[]): string {
  const enabled = skills.filter((s) => s.enabled);
  if (!enabled.length) return '';
  const lines = enabled.slice(0, SKILL_CATALOG_LIMIT).map((s) => `- /${s.name}: ${s.description.replace(/\s+/g, ' ').slice(0, 48)}`);
  const rest = enabled.length - lines.length;
  if (rest > 0) lines.push(`- and ${rest} more enabled skill${rest === 1 ? '' : 's'}`);
  return `\n\nEnabled skills (instructions the user installed; skills are not tools and need no permission. Read the matching skill and follow it automatically when it fits the request. If activate_skill is in your tools, use it to load the full instructions of a listed skill):\n${lines.join('\n')}`;
}

/** Needs a clear match: a name word, or three description words. */
const MIN_SCORE = 3;

/** Extra weight for the skills an agent specialises in, so its own job wins over a loosely matching general skill. */
const SPECIALIST_BOOST = 4;

export function pickSkill(message: string, skills: Skill[], specialist: string[] = []): Skill | undefined {
  const on = skills.filter((s) => s.enabled);
  const named = calledSkill(message, on);
  if (named) return named;
  // The boost only helps a skill the message already has something to do with; it never makes an unrelated skill apply.
  const ranked = on.map((s) => { const rel = relevance(message, s); return { s, score: rel > 0 && specialist.includes(s.name) ? rel + SPECIALIST_BOOST : rel }; }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (best && best.score >= MIN_SCORE) return best.s;
  // An agent with exactly one specialty always works that way, even when the message is short ("here it is").
  return specialist.length === 1 ? on.find((s) => s.name === specialist[0]) : undefined;
}

/** A reference file cut into pieces: one or more for each section (a heading and what follows it), none longer than `size` characters. Pure. */
export function referencePieces(text: string, size = 600): string[] {
  const pieces: string[] = [];
  for (const section of text.split(/\n(?=#{1,4} )/)) {
    let current = '';
    for (const block of section.split(/\n\s*\n/)) {
      const part = block.trim();
      if (!part) continue;
      if (current && current.length + part.length + 2 > size) { pieces.push(current); current = ''; }
      if (part.length > size) { for (let i = 0; i < part.length; i += size) pieces.push(part.slice(i, i + size)); } else current = current ? `${current}\n\n${part}` : part;
    }
    if (current) pieces.push(current);
  }
  return pieces;
}

/** The pieces of a skill's reference files that share the most words with the request, best first, up to `room` characters; none when nothing matches. Pure. */
export function relevantReferences(message: string, resources: Array<{ name: string; text: string }>, room: number): string[] {
  const have = new Set(words(message).map(stem));
  const scored = resources.flatMap((r) => referencePieces(r.text).map((text) => ({ name: r.name, text, score: [...new Set(words(text).map(stem))].filter((w) => have.has(w)).length })));
  const out: string[] = [];
  let used = 0;
  for (const piece of scored.filter((p) => p.score >= 2).sort((a, b) => b.score - a.score)) {
    const line = `[${piece.name}]\n${piece.text}`;
    if (used + line.length > room) continue;
    out.push(line); used += line.length;
  }
  return out;
}

/** The note added under the chat's instructions, or '' when no skill applies. */
/** `limits` is the model's context size, or that and the skills the chosen agent specialises in. */
export function skillsNote(message: string, skills: Skill[], limits: number | { contextTokens: number; specialist?: string[]; approved?: Skill }): string {
  const { contextTokens, specialist = [], approved } = typeof limits === 'number' ? { contextTokens: limits } : limits;
  // A skill matched by meaning counts when no keyword picked one. Skills are automatic; they need no tool switch.
  const skill = pickSkill(message, skills, specialist) ?? approved;
  const selected = skill ? `\n\n${skillInstructions(skill, message, contextTokens)}` : '';
  // The catalog uses only the room the matching skill left, so a long skill never pushes the prompt past the model's memory.
  const roomLeft = Math.max(0, skillBudgetChars(contextTokens) - selected.length);
  const fullCatalog = skillCatalog(skills);
  const catalog = fullCatalog.length <= roomLeft
    ? fullCatalog
    : roomLeft >= 120 ? `${fullCatalog.slice(0, roomLeft).trimEnd()}\n[... more skills were left out to fit the model's memory]` : '';
  return selected || catalog ? `${selected}${catalog}` : '';
}

/** The skills that match a "/prefix" the person is typing, for the chips above the composer. Empty unless the message is only "/" plus letters. */
export function skillSuggestions(message: string, skills: Skill[], limit = 5): Skill[] {
  const m = /^\/([a-z0-9-]*)$/i.exec(message);
  if (!m) return [];
  const prefix = m[1].toLowerCase();
  return skills
    .filter((s) => s.enabled && s.userInvocable && (s.name.startsWith(prefix) || (prefix.length > 0 && s.name === SKILL_ALIASES[prefix])))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit);
}
