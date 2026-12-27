/**
 * Automatic skill improvement, based on Hermes Agent's skill patch flow: after a skill was used, a short model pass
 * names concrete lessons from the work just done (a missing step, an order fix, a check to add). The lessons are
 * appended to a "Lessons learned" section of the existing skill without removing what it already says. The updated
 * skill is checked with the same rules as a saved skill, shown to the person, and only saved after they say yes.
 * Reference files and the on/off switch are kept. Text only: nothing in a skill is run and it gives no new tools.
 */
import type { ToolDefinition } from '../services/tools/types';
import { parseSkill, skillSlug, SkillFormatError, type ParsedSkill } from './parseSkill';
import { reviewSkill } from './skillReview';
import { useSkills, type Skill } from './skillsStore';
import { confirm } from '../atlasTools/deviceTools';

export const LESSONS_HEADING = '## Lessons learned';
export const MAX_LESSONS = 5;
export const MAX_LESSON_CHARS = 200;
const MAX_BODY_LINES = 500;
const MIN_LESSON_CHARS = 8;

export const IMPROVE_SKILL_TOOL_SPECS: ToolDefinition[] = [{
  id: 'improve_skill',
  name: 'improve_skill',
  displayName: 'Improve a skill',
  icon: 'edit-2',
  description: 'Improve an installed skill by adding short lessons from the work just done. Use after a task shows a better way to follow a skill the person switched on. Give the skill name and the lessons to add, or leave lessons empty and the assistant writes them from this conversation. The person sees the updated skill and must agree before it is saved. Text only: a skill cannot run programs or gain tools.',
  parameters: {
    skill: { type: 'string', description: 'Name of the installed skill to improve, such as weekly-bookkeeping', required: true },
    lessons: { type: 'string', description: 'Optional lessons to add, one per line. Leave empty to write them from this chat.' },
  },
}];

/** One short lesson: no bullet or quote marks, whitespace folded, capped. Pure. */
export function normalizeLesson(raw: string): string {
  const text = String(raw ?? '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, MAX_LESSON_CHARS).trim();
}

const NO_LESSON_LINE = /^(none|no lessons?|nothing( to add)?|n\/a)[.!]?$/i;
const BULLET_LINE = /^\s*(?:[-*•]|\d+[.)])\s+/;

/** Reads a model reply into short lessons: bullet lines (or plain lines when there are no bullets), deduplicated. Pure. */
export function parseLessons(reply: string): string[] {
  const lines = String(reply ?? '').replace(/\r\n?/g, '\n').split('\n');
  const usable = (line: string): boolean => {
    const text = line.trim();
    return !!text && !text.startsWith('#') && !text.startsWith('```') && !NO_LESSON_LINE.test(text);
  };
  const bullets = lines.filter((line) => BULLET_LINE.test(line) && usable(line));
  const source = bullets.length ? bullets : lines.filter((line) => usable(line) && !line.trim().endsWith(':'));
  return uniqueLessons(source);
}

function uniqueLessons(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw) {
    const lesson = normalizeLesson(line);
    const key = lesson.toLowerCase();
    if (lesson.length < MIN_LESSON_CHARS || seen.has(key)) continue;
    seen.add(key);
    out.push(lesson);
    if (out.length >= MAX_LESSONS) break;
  }
  return out;
}

/** Header blocks Atlas does not read (metadata, allowed-tools...), kept as written with their indented lines. Pure. */
function extraHeaderLines(frontmatter: string | undefined): string[] {
  if (!frontmatter) return [];
  const kept: Array<{ key: string; lines: string[] }> = [];
  for (const raw of frontmatter.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const key = /^([A-Za-z0-9_-]+)\s*:/.exec(line)?.[1]?.toLowerCase();
    if (key) {
      kept.push({ key, lines: [line] });
    } else if (kept.length && line.trim()) {
      kept[kept.length - 1].lines.push(line);
    }
  }
  const known = new Set(['name', 'description', 'user-invocable']);
  return kept.filter((block) => !known.has(block.key)).flatMap((block) => block.lines);
}

/** The skill as a full SKILL.md text: name, description, the invocable line, and any other header keys kept. Pure. */
export function skillText(skill: Pick<ParsedSkill, 'name' | 'description' | 'body' | 'userInvocable' | 'frontmatter'>): string {
  const invocable = skill.userInvocable ? '' : 'user-invocable: false\n';
  const extras = extraHeaderLines(skill.frontmatter);
  const extraText = extras.length ? `${extras.join('\n')}\n` : '';
  return `---\nname: ${skill.name}\ndescription: ${skill.description}\n${invocable}${extraText}---\n\n${skill.body.trim()}\n`;
}

interface LessonsSection { before: string[]; after: string[]; section: string[]; existing: string[] }

/** Splits a skill body around its "Lessons learned" heading, if it has one. Pure. */
function splitLessonsSection(body: string): LessonsSection {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line) => new RegExp(`^##\\s+${LESSONS_HEADING.replace('## ', '')}\\s*$`, 'i').test(line.trim()));
  if (start < 0) return { before: lines, after: [], section: [], existing: [] };
  let end = start + 1;
  while (end < lines.length && !/^#{1,2}\s/.test(lines[end].trim())) end++;
  const section = lines.slice(start + 1, end);
  const existing = section.filter((line) => BULLET_LINE.test(line)).map(normalizeLesson).filter((l) => l.length >= MIN_LESSON_CHARS);
  return { before: lines.slice(0, start), after: lines.slice(end), section, existing };
}

const trimBlankEdges = (lines: string[]): string[] => {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b);
};

/** The body with the lessons appended (or added to the existing Lessons learned section). Pure. */
function bodyWithLessons(existing: ParsedSkill, added: string[]): string {
  const { before, after, section } = splitLessonsSection(existing.body);
  const kept = trimBlankEdges(section);
  const bullets = added.map((lesson) => `- ${lesson}`);
  const block = [...kept, ...bullets].join('\n');
  const top = trimBlankEdges(before).join('\n');
  const bottom = trimBlankEdges(after).join('\n');
  const parts = [top, `${LESSONS_HEADING}\n${block}`, bottom].filter((part) => part.length > 0);
  return parts.join('\n\n');
}

export interface ImprovedSkill {
  text: string;
  parsed: ParsedSkill;
  /** True when at least one new lesson was added. */
  changed: boolean;
  /** The lessons that were added, after duplicates and limits. */
  added: string[];
}

function introducedFailures(original: string, improved: string): string[] {
  const before = reviewSkill(original).filter((check) => !check.ok).map((check) => check.id);
  return reviewSkill(improved).filter((check) => !check.ok && !before.includes(check.id)).map((check) => check.reason);
}

/**
 * Adds lessons to an existing skill and checks the result. Throws a plain sentence when the changed skill would
 * break a skill rule it passed before (for example a credential in the text, or too many lines). Pure.
 */
export function buildImprovedSkill(existing: ParsedSkill, lessons: string[]): ImprovedSkill {
  const original = skillText(existing);
  const { existing: current } = splitLessonsSection(existing.body);
  const known = new Set(current.map((lesson) => lesson.toLowerCase()));
  const candidates = uniqueLessons(lessons).filter((lesson) => !known.has(lesson.toLowerCase()));
  if (candidates.length === 0) return { text: original, parsed: existing, changed: false, added: [] };

  const added = [...candidates];
  let body = bodyWithLessons(existing, added);
  while (body.split('\n').length > MAX_BODY_LINES && added.length > 0) {
    added.pop();
    body = added.length ? bodyWithLessons(existing, added) : existing.body;
  }
  if (added.length === 0) return { text: original, parsed: existing, changed: false, added: [] };

  const next = { ...existing, body };
  const text = skillText(next);
  const failures = introducedFailures(original, text);
  if (failures.length) throw new Error(`The improved skill breaks these rules: ${failures.join(' ')}`);
  try {
    return { text, parsed: parseSkill(text), changed: true, added };
  } catch (error) {
    if (error instanceof SkillFormatError) throw new Error(error.message);
    throw error;
  }
}

export interface ChatTurn { role: string; content: string }

/** The recent turns as short lines for the model: the last turns, cut to fit. Pure. */
export function extractTranscript(messages: ChatTurn[], maxChars = 6000): string {
  const lines: string[] = [];
  for (const turn of messages ?? []) {
    if (turn?.role !== 'user' && turn?.role !== 'assistant') continue;
    const text = String(turn.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    if (!text) continue;
    lines.push(`${turn.role === 'user' ? 'Person' : 'Assistant'}: ${text}`);
  }
  const all = lines.join('\n');
  return all.length > maxChars ? `[earlier turns left out]\n${all.slice(-maxChars)}` : all;
}

/** What the model is asked to suggest better lessons for a skill. Pure. */
export function lessonsPrompt(skill: Pick<ParsedSkill, 'name' | 'description' | 'body'>, transcript: string): { system: string; user: string } {
  const system = [
    'You improve instruction skills after they were used.',
    'Read the skill and the conversation. Name at most 3 concrete lessons that would make the skill work better next time: a missing step, an order fix, a check, or a fact to ask about.',
    'Reply with one lesson per line, each line starting with "- ". Each lesson must be under 200 characters.',
    'Do not repeat anything the skill already says. Do not include names, private data, passwords or keys. Do not add tools the assistant does not have.',
    'If nothing new would help, reply with the single word none.',
  ].join(' ');
  const user = `SKILL /${skill.name}\nDescription: ${skill.description}\n\nINSTRUCTIONS:\n${skill.body.slice(0, 6000)}\n\nCONVERSATION:\n${transcript || '(no turns given)'}`;
  return { system, user };
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export type ImprovementStatus = 'saved' | 'declined' | 'no-lessons' | 'no-change' | 'not-found' | 'invalid' | 'skipped';

export interface ImprovementOutcome {
  saved: boolean;
  status: ImprovementStatus;
  skill?: ParsedSkill;
  note: string;
}

export interface ImproveDeps {
  /** Asks the loaded model to name lessons. Called as ask(system, user). */
  ask?: (system: string, user: string) => Promise<string>;
  /** Replaces the app's yes/no dialog, for tests or other hosts. */
  confirm?: (title: string, message: string, ok?: string) => Promise<boolean>;
  /** Lessons written already. When given, the model is not asked. */
  lessons?: string[] | string;
}

const previewOf = (parsed: ParsedSkill): string => {
  const body = parsed.body.length > 1200 ? `${parsed.body.slice(0, 1200)}\n...` : parsed.body;
  return `/${parsed.name}\n${parsed.description}\n\n${body}`;
};

/** Shows the suggested lessons and the updated skill, then saves or leaves the skill unchanged. */
export async function proposeSkillImprovement(existing: Skill, messages: ChatTurn[], deps: ImproveDeps = {}): Promise<ImprovementOutcome> {
  let raw: LessonsSource;
  if (deps.lessons !== undefined) raw = deps.lessons;
  else raw = await lessonsFromModel(existing, messages, deps.ask);
  if (raw === null) return { saved: false, status: 'skipped', note: 'No model is available to write lessons for this skill.' };
  if (raw instanceof Error) return { saved: false, status: 'invalid', note: `The skill was not changed: ${messageOf(raw)}` };

  const lessons = Array.isArray(raw) ? uniqueLessons(raw) : parseLessons(raw);
  if (lessons.length === 0) {
    if (raw.length === 0 && deps.lessons === undefined) return { saved: false, status: 'no-lessons', note: 'There is no conversation to learn from yet.' };
    return { saved: false, status: 'no-lessons', note: 'The assistant found no new lessons for this skill.' };
  }

  let improved: ImprovedSkill;
  try { improved = buildImprovedSkill(existing, lessons); } catch (error) {
    return { saved: false, status: 'invalid', note: `The skill was not changed: ${messageOf(error)}` };
  }
  if (!improved.changed) return { saved: false, status: 'no-change', note: `The skill /${existing.name} already covers these lessons.` };

  const added = improved.added.map((lesson) => `- ${lesson}`).join('\n');
  const ask = deps.confirm ?? confirm;
  const ok = await ask(
    `Update the skill /${existing.name}?`,
    `The assistant used this skill and suggests these additions:\n\n${added}\n\nThe updated skill:\n\n${previewOf(improved.parsed)}\n\nA skill is instructions only. It does not run programs or gain tools.`,
    'Update',
  );
  if (!ok) return { saved: false, status: 'declined', note: 'The person did not allow the change. The skill is unchanged.' };

  const saved: ParsedSkill = existing.resources?.length ? { ...improved.parsed, resources: existing.resources } : improved.parsed;
  useSkills.getState().add(saved);
  const count = improved.added.length;
  const off = existing.enabled ? '' : ' It is still switched off in Skills; turn it on there to use it.';
  return {
    saved: true, status: 'saved', skill: improved.parsed,
    note: `Updated the skill /${existing.name} with ${count} lesson${count === 1 ? '' : 's'}.${off}`,
  };
}

type LessonsSource = string[] | string | Error | null;

async function lessonsFromModel(skill: Skill, messages: ChatTurn[], ask?: (system: string, user: string) => Promise<string>): Promise<LessonsSource> {
  if (!ask) return null;
  const transcript = extractTranscript(messages);
  if (!transcript) return [];
  const prompt = lessonsPrompt(skill, transcript);
  try { return await ask(prompt.system, prompt.user); } catch (error) { return new Error(messageOf(error)); }
}

/** Tool handler: improves the named installed skill and returns a short sentence for the chat. */
export async function runImproveSkillTool(args: Record<string, unknown>, deps: ImproveDeps & { messages?: ChatTurn[] } = {}): Promise<string> {
  const name = skillSlug(String(args.skill ?? args.name ?? ''));
  if (!name) throw new Error('Choose an installed skill to improve.');
  const existing = useSkills.getState().skills.find((skill) => skill.name === name);
  if (!existing) return `There is no installed skill called "/${name}", so nothing was changed.`;
  const written = typeof args.lessons === 'string' ? args.lessons.trim() : '';
  const outcome = await proposeSkillImprovement(existing, deps.messages ?? [], {
    ask: deps.ask,
    confirm: deps.confirm,
    lessons: written || deps.lessons,
  });
  return outcome.note;
}
