/**
 * Writing a skill with the AI: the person says what they want in plain words, the model drafts a SKILL.md, code checks it is a valid skill
 * (the same reader that loads any skill), and the person tries it on example requests before adding it. The trial uses the same note the
 * chat adds when a skill applies, so what is tested is what will happen.
 */
import { parseSkill, SkillFormatError, type ParsedSkill } from './parseSkill';
import { skillsNote } from './selectSkills';
import type { Skill } from './skillsStore';

type Message = { role: 'system' | 'user'; content: string };

export function draftMessages(description: string): Message[] {
  return [
    { role: 'system', content: 'You write skills: short sets of instructions that tell an AI assistant how to do one kind of task. Answer with the skill file only, no commentary.' },
    { role: 'user', content: [
      `Write a skill for this: ${description.trim().slice(0, 800)}`,
      'Use exactly this format:',
      '---\nname: short-name-with-hyphens\ndescription: One sentence saying when to use this skill.\n---\nThe instructions: what to do, in clear numbered steps, what to include in the answer, and what to avoid. Keep it under 250 words.',
      'Do not wrap it in a code block.',
    ].join('\n\n') },
  ];
}

/** Reads the model's answer as a skill. Returns a sentence the person can act on when it is not one. */
export function parseDraft(answer: string): { skill: ParsedSkill; text: string } | { error: string } {
  const text = answer.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^\s*```(?:markdown|md|yaml)?\s*\n/i, '').replace(/\n```\s*$/, '').trim();
  const start = text.indexOf('---');
  if (start < 0) return { error: 'The AI did not write a skill in the right format. Try again, or describe the task in more detail.' };
  try {
    const clean = text.slice(start);
    return { skill: parseSkill(clean), text: clean };
  } catch (e) {
    return { error: e instanceof SkillFormatError ? `The draft is not a valid skill: ${e.message}` : 'The draft could not be read.' };
  }
}

/** Example requests typed one per blank-line-separated block (or one per line), at most three, each short. */
export const splitExamples = (text: string): string[] => {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const parts = blocks.length > 1 ? blocks : text.split('\n').map((l) => l.trim()).filter(Boolean);
  return parts.slice(0, 3).map((p) => p.slice(0, 500));
};

/** What the chat would send for this example if the skill were installed. */
export function trialMessages(skill: ParsedSkill, example: string): Message[] {
  const installed: Skill = { ...skill, enabled: true, addedAt: 0 };
  const note = skillsNote(`/${skill.name} ${example}`, [installed], 4096);
  return [
    { role: 'system', content: `You are a helpful assistant.${note}` },
    { role: 'user', content: example },
  ];
}
