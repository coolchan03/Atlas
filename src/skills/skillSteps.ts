/**
 * A skill run in steps. A long skill does not fit a small model's memory whole (see skillBudgetChars), and a model given everything at once
 * skips or muddles parts. A skill written as steps (a numbered list, or sections under headings) is split at those steps; each step is then
 * done on its own with only that step, the result of the one before and the parts of the skill's reference files it is about.
 *
 * Nothing is dropped: the complete instructions stay in storage. The preamble, text between numbered steps and final requirements are kept
 * with the steps; numbered examples and fenced code blocks are never mistaken for executable steps; and source offsets are kept so every
 * step can be traced back to its range in the original text. Long step lists run in bounded batches through the workflow engine.
 * Pure, so it is tested without a device.
 */
import type { Skill } from './skillsStore';
import { analyzeSkillCapability } from './skillCapabilities';

export interface SkillStepSource {
  index: number;
  /** The complete step instruction (whitespace tidied, no length cut). */
  text: string;
  /** Start and end offsets of this step in the original body. */
  sourceStart: number;
  sourceEnd: number;
}

export interface ParsedSkillSteps {
  mode: 'numbered' | 'sections' | 'none';
  /** Instructions before the first step (kept with every step). */
  preamble: string;
  steps: SkillStepSource[];
  /** Non-step text found after each step before the next one (same index as steps). */
  between: string[];
  /** Final requirements after the last step. */
  tail: string;
  /** Numbered-looking lines that were inside examples or code blocks, not run as steps. */
  examplesSkipped: number;
  complete: true;
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

interface SourceLine { raw: string; text: string; start: number; end: number; blank: boolean; heading?: { level: number; title: string } }

function sourceLines(body: string): SourceLine[] {
  const out: SourceLine[] = [];
  let start = 0;
  for (const rawWithEnd of body.match(/[^\n]*(?:\n|$)/g) ?? []) {
    if (!rawWithEnd) break;
    const raw = rawWithEnd.endsWith('\n') ? rawWithEnd.slice(0, -1) : rawWithEnd;
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*$/.exec(text);
    out.push({
      raw, text, start, end: start + raw.length, blank: !text.trim(),
      ...(heading ? { heading: { level: heading[1].length, title: heading[2].trim() } } : {}),
    });
    start += rawWithEnd.length;
    if (!rawWithEnd.endsWith('\n')) break;
  }
  return out;
}

/** Lines inside fenced code blocks and example regions: their numbered items are examples, not executable steps. */
// eslint-disable-next-line complexity -- one pass tracks fences, example headings and inline example labels.
function markExamples(lines: SourceLine[]): { example: boolean[]; fence: boolean[]; fences: boolean[]; skippedNumbered: number } {
  const example = lines.map(() => false);
  const fence = lines.map(() => false);
  const fences = lines.map(() => false);
  let fenceChar: string | null = null;
  let exampleLevel: number | null = null;
  let inlineExample = false;
  let skippedNumbered = 0;
  const NUMBERED = /^\s{0,3}\d{1,3}[.)]\s+\S/;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMatch = /^\s*(```+|~~~+)/.exec(line.text);
    if (fenceMatch) {
      fences[i] = true;
      if (fenceChar === null) fenceChar = fenceMatch[1][0];
      else if (fenceMatch[1][0] === fenceChar) fenceChar = null;
      // The fence markers and everything inside are part of the surrounding text, never step starts.
      if (fenceChar !== null) fence[i] = true;
      if (NUMBERED.test(line.text)) skippedNumbered += 1;
      continue;
    }
    if (fenceChar !== null) {
      fence[i] = true;
      if (NUMBERED.test(line.text)) skippedNumbered += 1;
      continue;
    }
    if (line.heading) {
      const isExampleHeading = /\bexamples?\b/i.test(line.heading.title);
      if (isExampleHeading) exampleLevel = line.heading.level;
      else if (exampleLevel !== null && line.heading.level <= exampleLevel) exampleLevel = null;
      inlineExample = false;
    } else if (exampleLevel === null && /^(?:\*\*)?(?:examples?|for example|e\.g\.)(?:\*\*)?\s*:?\s*$/i.test(line.text.trim())) {
      inlineExample = true;
    } else if (inlineExample && !line.blank && !NUMBERED.test(line.text) && !/^\s/.test(line.text) && !line.heading) {
      inlineExample = false;
    }
    const inExample = exampleLevel !== null || inlineExample;
    example[i] = inExample;
    if (inExample && NUMBERED.test(line.text)) skippedNumbered += 1;
  }
  return { example, fence, fences, skippedNumbered };
}

/** Reads a skill body into complete steps plus the preamble, between-step notes and final requirements. Pure. */
export function parseSkillSteps(body: string): ParsedSkillSteps {
  const source = String(body ?? '');
  const lines = sourceLines(source);
  const flags = markExamples(lines);
  const NUMBERED = /^\s{0,3}\d{1,3}[.)]\s+\S/;
  const numberedStarts = (line: SourceLine, i: number): boolean => !flags.fence[i] && !flags.fences[i] && !flags.example[i] && NUMBERED.test(line.text);
  const starts = lines.filter((line, i) => numberedStarts(line, i));
  if (starts.length >= 2) return parseNumbered(lines, flags);

  const sectionStarts = lines.filter((line, i) => !!line.heading && line.heading.level >= 2 && line.heading.level <= 4
    && !flags.fence[i] && !flags.example[i] && !/\bexamples?\b/i.test(line.heading.title));
  if (sectionStarts.length >= 2) return parseSections(lines, flags);
  return { mode: 'none', preamble: '', steps: [], between: [], tail: '', examplesSkipped: flags.skippedNumbered, complete: true };
}

function parseNumbered(lines: SourceLine[], flags: ReturnType<typeof markExamples>): ParsedSkillSteps {
  const NUMBERED = /^\s{0,3}(\d{1,3})[.)]\s+/;
  const steps: SkillStepSource[] = [];
  const between: string[] = [];
  let preambleParts: string[] = [];
  let gapParts: string[] = [];
  let current: { lines: string[]; start: number; end: number } | null = null;
  let blank = false;
  const flushCurrent = () => {
    if (!current) return;
    const text = tidy(current.lines.join(' '));
    if (text) steps.push({ index: steps.length, text, sourceStart: current.start, sourceEnd: current.end });
    current = null;
    blank = false;
  };
  const flushGap = (asTail: boolean) => {
    const text = tidy(gapParts.join(' '));
    gapParts = [];
    if (!text) return;
    if (asTail) return;
    if (steps.length) between[steps.length - 1] = text;
    else preambleParts.push(text);
  };
  let tail = '';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.blank) { blank = true; continue; }
    const code = flags.fence[i] || flags.fences[i];
    // A heading (such as "## Steps") is a label, not a step or preamble. Example lines outside a step are examples only.
    if (line.heading && !flags.fence[i]) { flushCurrent(); blank = false; continue; }
    if (flags.example[i] && !current) continue;
    const isStart = !code && !flags.example[i] && NUMBERED.test(line.text);
    if (isStart) {
      flushCurrent();
      flushGap(false);
      const text = line.text.replace(NUMBERED, '');
      current = { lines: [text], start: line.start, end: line.end };
      blank = false;
      continue;
    }
    const continuation = current && (!blank || /^\s/.test(line.raw) || code || flags.example[i]);
    if (continuation && current) {
      current.lines.push(line.text.trim());
      current.end = line.end;
      blank = false;
      continue;
    }
    flushCurrent();
    if (steps.length === 0 && gapParts.length === 0) preambleParts.push(line.text.trim());
    else gapParts.push(line.text.trim());
    blank = false;
  }
  flushCurrent();
  tail = tidy(gapParts.join(' '));
  return { mode: 'numbered', preamble: tidy(preambleParts.join(' ')), steps, between, tail, examplesSkipped: flags.skippedNumbered, complete: true };
}

function parseSections(lines: SourceLine[], flags: ReturnType<typeof markExamples>): ParsedSkillSteps {
  const isSectionHeading = (line: SourceLine, i: number): boolean => !!line.heading && line.heading.level >= 2 && line.heading.level <= 4
    && !flags.fence[i] && !flags.example[i] && !/\bexamples?\b/i.test(line.heading.title);
  const steps: SkillStepSource[] = [];
  const preambleParts: string[] = [];
  let tailParts: string[] = [];
  let current: { lines: string[]; start: number; end: number } | null = null;
  const flush = () => {
    if (!current) return;
    const text = tidy(current.lines.join(' '));
    if (text) steps.push({ index: steps.length, text, sourceStart: current.start, sourceEnd: current.end });
    current = null;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (isSectionHeading(line, i)) {
      flush();
      current = { lines: [line.heading!.title], start: line.start, end: line.end };
      continue;
    }
    if (line.heading && !flags.fence[i]) {
      // A top-level title or a level-5/6 heading closes the open section; later text is outside the steps.
      flush();
      if (steps.length === 0) preambleParts.push(line.text.trim());
      else tailParts.push(line.text.trim());
      continue;
    }
    if (!line.blank) {
      if (current) { current.lines.push(line.text.trim()); current.end = line.end; }
      else if (steps.length === 0) preambleParts.push(line.text.trim());
      else tailParts.push(line.text.trim());
    }
  }
  flush();
  return { mode: 'sections', preamble: tidy(preambleParts.join(' ')), steps, between: [], tail: tidy(tailParts.join(' ')), examplesSkipped: flags.skippedNumbered, complete: true };
}

/**
 * The complete instruction for each step: the step itself, with the preamble kept as overall instructions, notes that sat
 * between numbered steps kept with the step before them, and final requirements kept with the last step. Pure.
 */
export function buildSkillStepTexts(parsed: ParsedSkillSteps): string[] {
  return parsed.steps.map((step, index) => {
    const parts = [step.text];
    if (parsed.preamble) parts.push(`Overall instructions:\n${parsed.preamble}`);
    if (parsed.between[index]) parts.push(`Notes after this step:\n${parsed.between[index]}`);
    if (index === parsed.steps.length - 1 && parsed.tail) parts.push(`Final requirements:\n${parsed.tail}`);
    return tidyWithBreaks(parts.join('\n\n'));
  });
}

const tidyWithBreaks = (text: string): string => text.split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** The full step instructions (never cut to a fixed count or length). Pure. */
export function skillSteps(body: string): string[] {
  return buildSkillStepTexts(parseSkillSteps(body));
}

/** The id the skill's job has among the helpers' jobs (a helper's job id is its id with `custom-` in front). */
export const skillJobId = (name: string): string => `custom-skill-${name}`;

export interface SkillHelperDraft {
  id: string; title: string; summary: string; help: string; steps: string; createdAt: number;
  resources?: Skill['resources'];
  /** App tools the skill's text names; these run through the real tool executor. */
  tools?: string[];
  /** True only when the skill needs no tool, program, script or MCP server. */
  textOnly?: boolean;
  /** Where each step came from in the original body. */
  sourceRanges?: Array<{ start: number; end: number }>;
  sourceLength?: number;
  examplesSkipped?: number;
  skillName?: string;
}

/**
 * The skill as a helper the step runner can run, or null when it has fewer than two steps. Every step is kept complete, with
 * the preamble, notes between steps and final requirements. Steps are one line each for the helper parser.
 */
export function skillHelper(skill: Skill): SkillHelperDraft | null {
  const parsed = parseSkillSteps(skill.body);
  const texts = buildSkillStepTexts(parsed);
  if (texts.length < 2) return null;
  const capability = analyzeSkillCapability(skill);
  return {
    id: `skill-${skill.name}`, title: `/${skill.name}`, summary: skill.description,
    help: `Paste or type what the ${skill.name} skill should work on. It has ${texts.length} step${texts.length === 1 ? '' : 's'} and keeps the full instructions.`,
    steps: texts.map((text, index) => `${index + 1}. ${text.replace(/\s+/g, ' ').trim()}`).join('\n'),
    createdAt: skill.addedAt, resources: skill.resources,
    tools: capability.tools,
    textOnly: capability.instructionOnly,
    sourceRanges: parsed.steps.map((step) => ({ start: step.sourceStart, end: step.sourceEnd })),
    sourceLength: skill.body.length,
    examplesSkipped: parsed.examplesSkipped,
    skillName: skill.name,
  };
}
