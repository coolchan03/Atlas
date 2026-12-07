/**
 * The story continuity check: a new chapter is read against what the project's story documents already say about the characters,
 * places and timeline, and anything that contradicts them is listed before the chapter is saved. The prompt and the reading of the
 * answer are pure (tested without a model); the tool in continuityTool.ts gathers the documents and asks the model.
 */
import { fitPrompt } from '../services/llmJobQueue';

export interface StoryPart { name: string; text: string }

/** How much of the story the model reads: the whole chapter, and the most recent story text that fits. */
export const STORY_CHARS = 6000;
export const CHAPTER_CHARS = 4000;

export const CONTINUITY_SYSTEM = [
  'You check a story for continuity. Use ONLY the story text given. Never invent facts.',
  'Reply with lines in exactly these forms, and nothing else:',
  'FACT: <character, place or timeline fact the story has established>',
  'PROBLEM: <one thing in the NEW CHAPTER that contradicts an established fact, quoting the story text it conflicts with>',
  'If the new chapter agrees with the story, reply with a single line: PROBLEM: none',
].join('\n');

/** The question for one chapter: the story so far, then the chapter to check. Long text is cut to fit, keeping its start and end. */
export function continuityQuestion(story: StoryPart[], chapter: string): string {
  const so = story.map((s) => `[${s.name}]\n${s.text}`).join('\n\n');
  return `STORY SO FAR:\n${fitPrompt(so || '(no story documents yet)', STORY_CHARS)}\n\nNEW CHAPTER:\n${fitPrompt(chapter.trim(), CHAPTER_CHARS)}\n\nCheck the new chapter against the story so far.`;
}

export interface ContinuityReport { facts: string[]; problems: string[] }

/** Reads the model's reply into the facts it found and the problems it reported. "PROBLEM: none" is no problem. */
export function parseContinuity(reply: string): ContinuityReport {
  const facts: string[] = [];
  const problems: string[] = [];
  for (const raw of reply.split('\n')) {
    const line = raw.replace(/^[-*\s]+/, '').trim();
    const fact = /^FACT\s*:\s*(.+)$/i.exec(line);
    if (fact) { facts.push(fact[1].trim()); continue; }
    const problem = /^PROBLEM\s*:\s*(.+)$/i.exec(line);
    if (problem && !/^none\.?$/i.test(problem[1].trim())) problems.push(problem[1].trim());
  }
  return { facts, problems };
}

/** What the person is told: the problems first, or that nothing was found. */
export function continuityText(report: ContinuityReport): string {
  if (report.problems.length === 0) return 'No contradictions found with the story so far. Check the chapter yourself before you save it.';
  return `Possible continuity problems (check each before saving):\n${report.problems.map((p) => '- '.concat(String(p))).join('\n')}`;
}
