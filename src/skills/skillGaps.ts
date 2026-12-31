/**
 * What a skill asks for that this app does not have: tools named the way another app names them, and files the skill
 * mentions but does not carry. The model is told, so it works around them and never says it used them. Pure.
 */
import type { Skill } from './skillsStore';

const OTHER_APP_TOOLS: Array<[RegExp, string]> = [
  [/\bAskUserQuestion\b/, 'AskUserQuestion means: ask the person in your reply and wait.'],
  [/`(?:Read|Write|Edit)`(?: tool)?|\b(?:use|call|run) the `?(?:Read|Write|Edit)`? tool/, 'Read, Write and Edit mean the file tools you have here.'],
  [/`Skill`(?: tool)?|\b(?:use|call|run) the `?Skill`? tool/, 'The Skill tool means activate_skill.'],
];
const FILE_MENTION = /(?:^|[\s(`"'[])((?:\.\/)?(?:scripts|references|assets|templates|resources|rules|examples)\/[\w\-./]+\.[a-z0-9]+)/g;

export function missingSkillFiles(skill: Skill): string[] {
  const have = (skill.resources ?? []).map((file) => file.name);
  const named = [...skill.body.matchAll(FILE_MENTION)].map((match) => match[1].replace(/^\.\//, ''));
  return [...new Set(named)].filter((path) => !have.some((name) => name.endsWith(path) || path.endsWith(name)));
}

/** A short note for the model, or an empty string when the skill has everything it mentions. */
export function skillGapNote(skill: Skill): string {
  const lines = OTHER_APP_TOOLS.filter(([pattern]) => pattern.test(skill.body)).map(([, meaning]) => meaning);
  const missing = missingSkillFiles(skill).slice(0, 4);
  if (missing.length) lines.push(`These files it mentions are not included: ${missing.join(', ')}. Make your own or say that step cannot be done.`);
  return lines.length ? `[NOTE: ${lines.join(' ')}]\n` : '';
}
