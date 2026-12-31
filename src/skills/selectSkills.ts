/**
 * Which installed skill applies to a message, and the note that puts its instructions in the prompt. A skill applies when the
 * person calls it by name ("/summarize-notes ...") or when the message shares enough words with its name and description.
 * Only the best match is used and it is cut to fit the model's context (a small model has little room), so a skill never
 * crowds out the chat. Pure, so it is tested without a device.
 */
import type { Skill } from './skillsStore';
import { skillSteps } from './skillSteps';
import { analyzeSkillCapability, blockedSkillNote, shortCapabilityLabel } from './skillCapabilities';
import { skillActivationCheck } from './skillGate';
import { skillGapNote } from './skillGaps';

/** True only for a skill the person switched on and the gate allows in this session. */
const activeSkill = (skill: Skill): boolean => skill.enabled && skillActivationCheck(skill).allowed;

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'you', 'your', 'use', 'when', 'from', 'are', 'can', 'will', 'has', 'have', 'not', 'any', 'all', 'how', 'what', 'please', 'about', 'into', 'its', 'they', 'them', 'then', 'also', 'such', 'like', 'make', 'just', 'does', 'did']);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
/** A rough stem: the ending taken off, and a final e too, so style, styles and styled meet. */
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '').replace(/e$/, '') : w);

/** Short words people type for a skill whose real name is longer. */
const SKILL_ALIASES: Record<string, string> = { convert: 'bank-statement-to-csv', statement: 'bank-statement-to-csv', statements: 'bank-statement-to-csv', csv: 'bank-statement-to-csv' };

/** The skills a typed word can mean: the exact name, an alias, or the one skill whose name starts with it. */
function namedBy(word: string, skills: Skill[]): Skill | undefined {
  const callable = skills.filter((s) => activeSkill(s) && s.userInvocable);
  const exact = callable.find((s) => s.name === word) ?? callable.find((s) => s.name === SKILL_ALIASES[word]);
  if (exact) return exact;
  const starts = callable.filter((s) => s.name.startsWith(word));
  return starts.length === 1 ? starts[0] : undefined;
}

/** The skill named at the start of the message ("/name rest"), if it can be called that way. */
export function calledSkill(message: string, skills: Skill[]): Skill | undefined {
  // A pack skill that shares a curated name can be called by its qualified id, e.g. /bookkeeping/bank-reconciliation.
  const m = /^\s*\/([a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)?)(?![a-z0-9_\/-])/i.exec(message);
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

const CRITICAL_LINE = /\b(must|never|always|do not|don't|mandatory|critical|safety|refuse|must not|stop and ask|warning)\b/i;

/** Lines with mandatory or safety rules, in order, with repeats removed and short enough to survive truncation. Pure. */
export function criticalSkillRules(body: string, limit = 4): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*]\s+/, '').replace(/^\d{1,2}[.)]\s+/, '');
    if (!line || line.length > 220 || !CRITICAL_LINE.test(line)) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
    if (out.length >= limit) break;
  }
  return out;
}

/** The last step (or last paragraph) of a skill, so truncation never drops the final required action. Pure. */
export function finalSkillStep(body: string, limit = 240): string {
  const steps = skillSteps(body);
  const last = steps.length ? steps[steps.length - 1] : (body.trim().split(/\n\s*\n/).filter(Boolean).pop() ?? '');
  return last.trim().replace(/\s+/g, ' ').slice(0, limit);
}

/** The body cut to `room` characters, keeping mandatory safety rules, the final step and a clear note about what was left out. Pure. */
function truncatedBody(body: string, room: number, pages: number): string {
  const fallback = `\n[... the rest of this skill was left out to fit the model's memory]`;
  if (room <= fallback.length + 90) return `${body.slice(0, Math.max(0, room - fallback.length)).trimEnd()}${fallback}`;
  const suffix = `\n[... the rest of this skill was left out to fit the model's memory; page 1 of ${pages}.]`;
  const rules = criticalSkillRules(body);
  const rulesRoom = Math.min(Math.floor(room * 0.35), room - suffix.length - 120);
  let keptRules = '';
  if (rules.length && rulesRoom >= 70) {
    const label = '\n\nMANDATORY RULES (kept from the full skill):\n';
    keptRules = `${label}${rules.join('\n').slice(0, Math.max(0, rulesRoom - label.length)).trimEnd()}`;
  }
  const final = finalSkillStep(body);
  const finalRoom = Math.min(Math.floor(room * 0.25), room - suffix.length - keptRules.length - 60);
  let keptFinal = '';
  if (final && finalRoom >= 50) {
    const label = '\n\nFINAL STEP:\n';
    keptFinal = `${label}${final.slice(0, Math.max(0, finalRoom - label.length)).trimEnd()}`;
  }
  const headRoom = room - suffix.length - keptRules.length - keptFinal.length;
  const head = headRoom > 40 ? body.slice(0, headRoom).trimEnd() : '';
  const out = `${head}${keptRules}${keptFinal}${suffix}`;
  return out.length <= room ? out : `${out.slice(0, Math.max(0, room - suffix.length)).trimEnd()}${suffix}`;
}

/** A skill's body split into numbered pages for on-demand loading (none longer than about `size` characters). Pure. */
export function skillPages(skill: Skill, size = 1200): string[] {
  const pieces = referencePieces(skill.body, size);
  return pieces.length ? pieces : [skill.body];
}

/** One page of a long skill, loaded on demand so the model can read the rest without crowding the chat. Pure. */
export function skillPage(skill: Skill, page: number, size = 1200): string {
  const pages = skillPages(skill, size);
  const index = Math.min(Math.max(0, Math.floor(page) - 1), pages.length - 1);
  return `SKILL "${skill.name}" page ${index + 1} of ${pages.length}:\n${pages[index]}`;
}

/** A short structured summary: capability, steps, mandatory rules and reference files. Survives context cuts better than raw text. Pure. */
export function skillSummary(skill: Skill): string {
  const steps = skillSteps(skill.body);
  const rules = criticalSkillRules(skill.body);
  const capability = analyzeSkillCapability(skill);
  const lines = [
    `/${skill.name}: ${skill.description.replace(/\s+/g, ' ').slice(0, 160)}`,
    `Capability: ${shortCapabilityLabel(capability)}.`,
    steps.length ? `Steps (${steps.length}): ${steps.map((step, index) => `${index + 1}. ${step.slice(0, 80)}`).join(' ')}` : 'Not written as numbered steps; follow the text.',
    rules.length ? `Mandatory rules: ${rules.join(' | ')}` : '',
    skill.resources?.length ? `Reference files: ${skill.resources.map((r) => r.name).join(', ')}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}

/** Bounded instructions and only the reference passages relevant to this request. */
export function skillInstructions(skill: Skill, message: string, contextTokens: number): string {
  const room = skillBudgetChars(contextTokens);
  const files = skill.resources ?? [];
  const capability = analyzeSkillCapability(skill);
  const capNote = capability.blocked
    ? blockedSkillNote(capability)
    : capability.scriptHost === 'app'
      ? `[CAPABILITY: this skill has its own scripts, which run inside the app. To run one, call activate_skill with skill "${skill.name}", "script" (one of ${capability.scripts.join(', ')}), "arguments" (a list) and "files" (file name to text) for any input you make. Documents attached to this chat are already there under their own names. Report only output a run really gave.]\n`
    : capability.scriptHost === 'computer'
      ? `[CAPABILITY: this skill runs its own scripts on this computer. Call activate_skill with skill "${skill.name}" first: it puts the files in the work folder and says where. Then run them with run_shell, which asks the person before each command.]\n`
    : capability.instructionOnly
      ? '[CAPABILITY: instructions only - plain text, no scripts or extra tools needed.]\n'
      : `[CAPABILITY: instructions plus app tools (${capability.tools.join(', ') || capability.programs.join(', ')}). Use them only as the skill directs.]\n`;
  const gaps = skillGapNote(skill);
  const header = `SKILL "${skill.name}" (instructions the user enabled; follow them for this request):\n${capNote}${gaps}`;
  const bodyRoom = Math.max(120, (files.length ? Math.round(room * 0.65) : room) - capNote.length - gaps.length);
  const pages = skillPages(skill).length;
  const body = skill.body.length > bodyRoom ? truncatedBody(skill.body, bodyRoom, pages) : skill.body;
  const refs = files.length ? relevantReferences(message, files, Math.max(0, room - header.length - body.length)) : [];
  const references = refs.length ? `\n\nFROM THE SKILL'S REFERENCE FILES (${files.map((f) => f.name).join(', ')}; only the parts that match the request):\n${refs.join('\n\n')}` : '';
  const hint = skill.body.length > bodyRoom && skillSteps(skill.body).length >= 2 ? `\n[This skill is long. To do the whole job, call work_in_steps with skill "${skill.name}" and the job in the user's words.]` : '';
  return `${header}${body}${references}${hint}`;
}

/** The most skills listed in the prompt, so a large installed pack cannot crowd out the chat. */
export const SKILL_CATALOG_LIMIT = 40;

/** Extra weight for the skills an agent specialises in, so its own job wins over a loosely matching general skill. */
const SPECIALIST_BOOST = 4;

export interface SkillCatalogContext {
  /** The person's task message; skills that share words with it are listed first. */
  message?: string;
  /** Attachment names or short excerpts from this turn; skills that fit them are listed first. */
  attachments?: readonly string[];
  /** The agent's or project kind's specialty skills; they are listed first. */
  specialist?: readonly string[];
}

/** All enabled skills, with short descriptions and capability labels so the model can choose without loading every instruction file. */
export function skillCatalog(skills: Skill[], context: SkillCatalogContext = {}): string {
  // Show every enabled skill with an honest label. A blocked one is marked blocked instead of hidden.
  const enabled = skills.filter((s) => s.enabled);
  if (!enabled.length) return '';
  // Rank the skills that fit this turn before cutting the list, so a relevant skill past position 40 is still offered.
  const taskText = [context.message ?? '', ...(context.attachments ?? [])].join(' ').trim();
  const specialist = new Set(context.specialist ?? []);
  const ranked = enabled.map((skill, index) => ({
    skill, index,
    score: (taskText ? relevance(taskText, skill) : 0) + (specialist.has(skill.name) ? SPECIALIST_BOOST * 2 : 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index);
  const lines = ranked.slice(0, SKILL_CATALOG_LIMIT).map(({ skill: s }) => `- /${s.name}: ${s.description.replace(/\s+/g, ' ').slice(0, 48)} (${shortCapabilityLabel(analyzeSkillCapability(s))})`);
  const rest = enabled.length - lines.length;
  if (rest > 0) lines.push(`- and ${rest} more enabled skill${rest === 1 ? '' : 's'}`);
  return `\n\nEnabled skills (instructions the user installed; skills are not tools and need no permission. Read the matching skill and follow it automatically when it fits the request. If activate_skill is in your tools, use it to load the full instructions of a listed skill. A skill marked "blocked" needs a program, script, tool or MCP server that is not available: tell the person what is missing instead of claiming it ran):\n${lines.join('\n')}`;
}

/** Needs a clear match: a name word, or three description words. */
const MIN_SCORE = 3;

export function pickSkill(message: string, skills: Skill[], specialist: string[] = []): Skill | undefined {
  const on = skills.filter(activeSkill);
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
/** `limits` is the model's context size, or that and the skills the chosen agent specialises in and this turn's attachments. */
export function skillsNote(message: string, skills: Skill[], limits: number | { contextTokens: number; specialist?: string[]; approved?: Skill; attachments?: readonly string[] }): string {
  const { contextTokens, specialist = [], approved, attachments = [] } = typeof limits === 'number' ? { contextTokens: limits } : limits;
  // A skill matched by meaning counts when no keyword picked one. Skills are automatic; they need no tool switch.
  const candidate = pickSkill(message, skills, specialist) ?? approved;
  const skill = candidate && skillActivationCheck(candidate).allowed ? candidate : undefined;
  const selected = skill ? `\n\n${skillInstructions(skill, message, contextTokens)}` : '';
  // The catalog uses only the room the matching skill left, so a long skill never pushes the prompt past the model's memory.
  const roomLeft = Math.max(0, skillBudgetChars(contextTokens) - selected.length);
  const fullCatalog = skillCatalog(skills, { message, attachments, specialist });
  const catalog = fullCatalog.length <= roomLeft
    ? fullCatalog
    : roomLeft >= 120 ? `${fullCatalog.slice(0, roomLeft).trimEnd()}\n[... more skills were left out to fit the model's memory]` : '';
  return selected || catalog ? `${selected}${catalog}` : '';
}

/** The skills that match a "/prefix" the person is typing, for the chips above the composer. Empty unless the message is only "/" plus letters. */
export function skillSuggestions(message: string, skills: Skill[], limit = 5): Skill[] {
  const m = /^\/([a-z0-9-]*(?:\/[a-z0-9-]*)?)$/i.exec(message);
  if (!m) return [];
  const prefix = m[1].toLowerCase();
  return skills
    .filter((s) => activeSkill(s) && s.userInvocable && (s.name.startsWith(prefix) || (prefix.length > 0 && s.name === SKILL_ALIASES[prefix])))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit);
}
