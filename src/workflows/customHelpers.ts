/**
 * Multi-step helpers you write yourself. A helper is a title plus a few lines in plain text, one step per line:
 *   field: Tone | Friendly, Formal     a choice asked before it starts (leave out the choices for a typed answer)
 *   ask: Keep it short? | Yes, No      a choice asked part-way through (choices are needed)
 *   ai: Write a reply in that tone.    one AI step: it follows the instruction using the text and your answers
 *   1. Write a reply in that tone.     the same, written as a numbered step ("Step 2: ..." works too): a helper can be just its steps
 *   calc: Total | {Price} * {Qty}      one exact calculation done by code, not the AI (see calc.ts); {Name} is a field or an earlier calc
 * The last AI result is shown for approval, then saved as a note. Intermediate drafts are kept only when asked. The AI never sees
 * anything beyond what you give it. Instructions and AI results are never cut to a fixed length: the complete output is kept and
 * later steps get a bounded excerpt.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { InputField, Workflow, WorkflowPreview, WorkflowStepPreview } from './engine';
import { compileCalc, readNumber, showNumber } from './calc';
import { TEXT_OPERATIONS, runTextTool, type TextOperation } from './textTools';
import { digestText, fitsWhole } from './longText';
import { relevantReferences } from '../skills/selectSkills';
import { currentStepBudget, STEP_SYSTEM, stepPrompt } from './stepPrompt';
import { defaultToolExecutor, findRequiredTools, runStepTools, type SkillToolExecutor, type ToolEvidence } from './skillStepTools';

export interface CustomHelper {
  /** Text files that came with a skill run as a helper: the parts a step is about are shown to it. */
  resources?: Array<{ name: string; text: string }>;
  id: string; title: string; summary: string; help: string; steps: string; createdAt: number;
  /** Made by the chat AI (make_helper), so the list can say so. */
  madeByAi?: boolean;
  /** Keep every intermediate draft in the saved note (off by default: the approved final output is saved). */
  keepDrafts?: boolean;
  /** App tools the instructions name; these run through the real tool executor. */
  tools?: string[];
  /** True only for plain text instructions with no tools. */
  textOnly?: boolean;
  /** Stable source offsets in the original skill body, when this helper came from a skill. */
  sourceRanges?: Array<{ start: number; end: number }>;
  sourceLength?: number;
  examplesSkipped?: number;
  skillName?: string;
}
interface State { helpers: CustomHelper[]; save: (h: Omit<CustomHelper, 'createdAt'>) => void; remove: (id: string) => void }
export const useCustomHelpers = create<State>()(persist((set) => ({
  helpers: [], save: (h) => set((s) => ({ helpers: [{ ...h, createdAt: s.helpers.find((x) => x.id === h.id)?.createdAt ?? Date.now() }, ...s.helpers.filter((x) => x.id !== h.id)].slice(0, 30) })),
  remove: (id) => set((s) => ({ helpers: s.helpers.filter((x) => x.id !== id) })),
}), { name: 'atlas-custom-helpers', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ helpers: s.helpers }) }));

export interface SourceRange { start: number; end: number }
type ParsedStep = (
  | { kind: 'ask' | 'ai'; text: string; options?: string[] }
  | { kind: 'calc'; text: string; label: string; expression: string }
  | { kind: 'text'; text: string; label: string; operation: TextOperation; fields: string[] }
) & { condition?: { field: string; equals: string }; line?: number; range?: SourceRange };
export interface ParsedSteps {
  fields: InputField[];
  steps: ParsedStep[];
  errors: string[];
  /** Source offsets of each parsed step line (same order as steps). */
  ranges: SourceRange[];
  /** True when the helper has many or long steps and deserves a look before it starts. */
  ambiguous: boolean;
}

/** The most choices shown on one page. All choices are kept; the screen pages through them. */
export const CHOICE_PAGE_SIZE = 8;
/** Choices are never silently dropped: every non-empty choice is kept, in order. */
const choices = (v: string): string[] => v.split(',').map((x) => x.trim()).filter(Boolean);

/** One page of choices for the screen. Pure. */
export function paginateOptions(options: string[], page: number, size = CHOICE_PAGE_SIZE): { items: string[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(options.length / size));
  const safe = Math.min(Math.max(0, Math.floor(page)), pages - 1);
  return { items: options.slice(safe * size, safe * size + size), page: safe, pages };
}

function firstDuplicate(values: string[]): string | undefined {
  const seen = new Set<string>();
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) return value;
    seen.add(key);
  }
  return undefined;
}

/** Reads the step lines. Anything that is not a step is reported, so a typo is never silently dropped. Pure. */
// eslint-disable-next-line complexity -- one pure parser validates every helper line kind with a plain message.
export function parseSteps(source: string): ParsedSteps {
  const out: ParsedSteps = { fields: [], steps: [], errors: [], ranges: [], ambiguous: false };
  let offset = 0;
  const rawLines = source.split('\n');
  for (let index = 0; index < rawLines.length; index += 1) {
    const rawLine = rawLines[index];
    const line = rawLine.trim();
    const lineStart = offset + rawLine.indexOf(line);
    const lineEnd = lineStart + line.length;
    offset += rawLine.length + 1;
    const lineNo = index + 1;
    if (!line) continue;
    const addStep = (step: ParsedStep) => {
      step.line = lineNo;
      step.range = { start: lineStart, end: lineEnd };
      out.steps.push(step);
      out.ranges.push({ start: lineStart, end: lineEnd });
    };
    const conditional = /^when:\s*([^|]+)\|([^|]+)\|\s*ai:\s*(.+)$/i.exec(line);
    if (conditional) {
      const label = conditional[1].trim();
      const field = out.fields.find((f) => f.label.toLowerCase() === label.toLowerCase());
      const equals = conditional[2].trim();
      const instruction = conditional[3].trim();
      if (!field || !equals || !instruction) { out.errors.push(`Line ${lineNo}: choose an earlier field, a value, and an AI instruction.`); continue; }
      if (field.options && !field.options.some((v) => v.toLowerCase() === equals.toLowerCase())) { out.errors.push(`Line ${lineNo}: condition must match a field choice.`); continue; }
      addStep({ kind: 'ai', text: instruction, condition: { field: field.id, equals } });
      continue;
    }
    // A plain numbered line ("1. Do this", "Step 2: Do that") is an instruction for the AI, so a helper can be written as just its steps.
    const numbered = /^(?:step\s*)?(\d{1,3})\s*[.):-]\s*(.+)$/i.exec(line);
    const m = numbered ? ['', 'ai', numbered[2]] : /^(field|ask|ai|calc|text)\s*:\s*(.+)$/i.exec(line);
    if (!m) { out.errors.push(`Line ${lineNo} must be a numbered step ("1. Do this") or start with field:, ask:, ai:, calc:, text: or when:`); continue; }
    const kind = m[1].toLowerCase();
    const [head, rest] = m[2].split('|').map((x) => x.trim());
    if (kind === 'field') {
      if (!head) { out.errors.push(`Line ${lineNo}: a field needs a name.`); continue; }
      if (head.length > 60) { out.errors.push(`Line ${lineNo}: field names must be 60 characters or less.`); continue; }
      if (out.fields.some((f) => f.label.toLowerCase() === head.toLowerCase())) { out.errors.push(`Line ${lineNo}: the field "${head}" is defined twice.`); continue; }
      const options = rest ? choices(rest) : undefined;
      if (options) {
        const duplicate = firstDuplicate(options);
        if (duplicate) { out.errors.push(`Line ${lineNo}: the choice "${duplicate}" is listed twice.`); continue; }
      }
      out.fields.push({ id: `f${out.fields.length}`, label: head, placeholder: head, ...(options ? { options } : {}) });
    } else if (kind === 'ask') {
      if (!head) { out.errors.push(`Line ${lineNo}: an ask: step needs a question.`); continue; }
      if (head.length > 200) { out.errors.push(`Line ${lineNo}: ask: questions must be 200 characters or less.`); continue; }
      const options = choices(rest ?? '');
      if (options.length < 2) { out.errors.push(`Line ${lineNo}: an ask: step needs two or more choices after a |`); continue; }
      const duplicate = firstDuplicate(options);
      if (duplicate) { out.errors.push(`Line ${lineNo}: the choice "${duplicate}" is listed twice.`); continue; }
      addStep({ kind: 'ask', text: head, options });
    } else if (kind === 'calc') parseCalcLine(m[2], lineNo, { out, addStep });
    else if (kind === 'text') parseTextLine(m[2], lineNo, { out, addStep });
    else addStep({ kind: 'ai', text: m[2].trim() });
  }
  if (!out.steps.some((s) => s.kind === 'ai' || s.kind === 'calc' || s.kind === 'text')) out.errors.push('Add at least one ai: or calc: step (or a text: tool).');
  out.ambiguous = out.steps.length > 12 || out.steps.some((s) => s.kind === 'ai' && s.text.length > 600);
  return out;
}

interface StepSink { out: ParsedSteps; addStep: (step: ParsedStep) => void }
function parseTextLine(rest: string, lineNo: number, { out, addStep }: StepSink): void {
  const [label, name, ...fieldNames] = rest.split('|').map((x) => x.trim());
  const operation = name?.toLowerCase() as TextOperation;
  const fields = fieldNames.map((n) => out.fields.find((f) => f.label.toLowerCase() === n.toLowerCase())?.id);
  if (!label || label.length > 40 || !TEXT_OPERATIONS.includes(operation) || fields.some((f) => !f) || (operation === 'compare' ? fields.length !== 2 : fields.length > 1)) {
    out.errors.push(`Line ${lineNo}: use text: Label (40 characters or less) | ${TEXT_OPERATIONS.join(', ')}. Compare needs two earlier fields after |.`); return;
  }
  addStep({ kind: 'text', text: label, label, operation, fields: fields as string[] });
}

/** "calc: Total | {Price} * {Qty}": a label and an expression; every {Name} must be a field or a calc written above it. */
function parseCalcLine(rest: string, lineNo: number, { out, addStep }: StepSink): void {
  const bar = rest.indexOf('|');
  const label = (bar < 0 ? '' : rest.slice(0, bar)).trim();
  const expression = (bar < 0 ? '' : rest.slice(bar + 1)).trim();
  if (!label || !expression) { out.errors.push(`Line ${lineNo}: a calc: step looks like "calc: Total | {Price} * {Qty}"`); return; }
  if (label.length > 40) { out.errors.push(`Line ${lineNo}: calc labels must be 40 characters or less.`); return; }
  const compiled = compileCalc(expression);
  if (!compiled.ok) { out.errors.push(`Line ${lineNo}: ${compiled.error}`); return; }
  const known = new Set([...out.fields.map((f) => f.label.toLowerCase()), ...out.steps.flatMap((s) => (s.kind === 'calc' ? [s.label.toLowerCase()] : []))]);
  const unknown = compiled.names.find((n) => !known.has(n));
  if (unknown) { out.errors.push(`Line ${lineNo}: {${unknown}} is not a field or a calc written above this line`); return; }
  addStep({ kind: 'calc', text: rest.trim(), label, expression });
}

interface ToolEvidenceLine extends ToolEvidence { step: number }
interface Ctx {
  /** The text of a long input, read in parts and written down as notes, once, for the steps to work from. */ digest?: string;
  text: string; fields: Record<string, string>; fieldLabels: string[]; answers: string[]; outputs: string[];
  /** Results of calc: steps, as "Label: value" lines, and the same as numbers for the calcs after them. */ calcs: string[]; values: Record<string, number>;
  note?: string;
  /** Real results of app tools that skill steps asked for. */
  toolEvidence?: ToolEvidenceLine[];
}

export interface ApprovedOutput {
  calcs: string[];
  /** The results that will be approved and saved: only the last one unless drafts were requested. */
  results: string[];
  resultText: string;
  calcLines: string;
  toolLines: string;
  /** What the review pane shows. */
  preview: string;
  /** The body of the saved note (under the title). */
  noteBody: string;
}

function renderStepResults(all: string[], results: string[]): string {
  if (!results.length) return '';
  if (results.length === 1) return results[0];
  const first = all.length - results.length;
  return results.map((result, index) => `## Step ${first + index + 1}\n${result}`).join('\n\n');
}

/** One immutable output used by both the approval preview and the saved note. Intermediate drafts are opt-in. Pure. */
export function approvedOutput(ctx: Ctx, keepDrafts = false): ApprovedOutput {
  const calcs = [...ctx.calcs];
  const results = keepDrafts ? [...ctx.outputs] : ctx.outputs.slice(-1);
  const resultText = renderStepResults(ctx.outputs, results);
  const calcLines = calcs.join('\n');
  const toolLines = (ctx.toolEvidence ?? []).map((item) => `- Step ${item.step}: ${item.tool}: ${item.detail}`).join('\n');
  const preview = [calcLines, resultText, toolLines ? `Tools:\n${toolLines}` : ''].filter(Boolean).join('\n\n');
  const noteBody = [calcs.length ? `## Calculations\n${calcs.map((c) => `- ${c}`).join('\n')}` : '', resultText, toolLines ? `Tools:\n${toolLines}` : ''].filter(Boolean).join('\n\n');
  return { calcs, results, resultText, calcLines, toolLines, preview, noteBody };
}

function previewFor(parsed: ParsedSteps, h: CustomHelper): WorkflowPreview {
  const tools = h.tools ?? [];
  const steps: WorkflowStepPreview[] = parsed.steps.map((s, index) => {
    if (s.kind !== 'ai') return { index, label: `${s.kind.toUpperCase()}: ${s.text.slice(0, 80)}`, kind: s.kind };
    const required = findRequiredTools(s.text, tools);
    return { index, label: s.text.slice(0, 80), kind: 'ai', tools: required, textOnly: required.length === 0 };
  });
  const aiSteps = steps.filter((s) => s.kind === 'ai');
  const usedTools = [...new Set(aiSteps.flatMap((s) => s.tools ?? []))];
  const textOnly = (h.textOnly === true || (aiSteps.length > 0 && aiSteps.every((s) => s.textOnly === true))) && usedTools.length === 0;
  const note = usedTools.length
    ? `Uses app tools through the real tool executor: ${usedTools.join(', ')}.`
    : textOnly ? 'Text-only instructions: the model follows them as guidance; no app tool or script is run.' : undefined;
  return {
    steps, tools: usedTools, textOnly, ambiguous: parsed.ambiguous || parsed.steps.length > 12,
    ...(note ? { note } : {}),
  };
}

/** Turns a written helper into a workflow the engine can run. Complete outputs are kept; later steps get a bounded excerpt. */
export function toWorkflow(h: CustomHelper, options: { executeTool?: SkillToolExecutor } = {}): Workflow<Ctx> {
  const parsed = parseSteps(h.steps);
  if (parsed.errors.length) throw new Error(parsed.errors.join(' '));
  const toolList = h.tools ?? [];
  const executeTool = options.executeTool ?? defaultToolExecutor();
  const steps: Workflow<Ctx>['steps'] = parsed.steps.map((s, i) => (s.kind === 'text'
    ? { kind: 'code' as const, id: `text${i}`, title: s.label, run: (ctx: Ctx) => ({ outputs: [...ctx.outputs, `${s.label}:\n${runTextTool(s.operation, s.fields.length ? ctx.fields[s.fields[0]] ?? '' : ctx.text, s.fields.length === 2 ? ctx.fields[s.fields[1]] ?? '' : undefined)}`] }) }
    : s.kind === 'calc'
    ? calcStep(s, i, parsed.fields)
    : s.kind === 'ask'
    ? { kind: 'ask' as const, id: `ask${i}`, title: s.text, questions: () => [{ id: 'q', text: s.text, options: s.options }], apply: (ctx, a) => ({ answers: [...ctx.answers, `${s.text} ${a.q ?? ''}`] }) }
    : { kind: 'model' as const, id: `ai${i}`, title: s.text.slice(0, 50), ...(s.condition ? { when: (ctx: Ctx) => (ctx.fields[s.condition!.field] ?? '').trim().toLowerCase() === s.condition!.equals.toLowerCase() } : {}), run: async (ctx, ask) => {
      const budget = currentStepBudget();
      const required = findRequiredTools(s.text, toolList);
      const fields: Record<string, string> = {};
      parsed.fields.forEach((field, k) => { const value = ctx.fields[field.id] ?? ctx.fields[`f${k}`] ?? ''; if (value) fields[field.label] = value; });
      const before = required.length
        ? await runStepTools({ step: i + 1, tools: required, phase: 'before', instruction: s.text, request: ctx.text, fields, execute: executeTool, budget })
        : { evidence: [] as ToolEvidence[], context: '' };
      const known = [...ctx.fieldLabels.map((label, k) => `${label}: ${ctx.fields['f'.concat(String(k))] ?? ''}`), ...ctx.answers, ...ctx.calcs].filter(Boolean).join('\n');
      // A text too long for one prompt is read in parts first (once); every step then works from the notes.
      const digest = ctx.digest ?? (fitsWhole(ctx.text, budget) ? undefined : await digestText(jobOf(h.title, parsed.steps), ctx.text, { budget, ask: (system, user) => ask(system, user) }));
      const reply = await ask(STEP_SYSTEM,
        stepPrompt({
          instruction: s.text, text: digest ?? ctx.text, known, results: ctx.outputs, budget,
          references: h.resources?.length ? relevantReferences(`${s.text} ${h.summary}`, h.resources, Math.round(budget * 0.25)) : [],
          toolContext: before.context || undefined,
        }));
      const result = reply.trim();
      if (!result) throw new Error('The AI gave no answer. Try again.');
      const after = required.length
        ? await runStepTools({ step: i + 1, tools: required, phase: 'after', instruction: s.text, request: ctx.text, fields, content: result, execute: executeTool, budget })
        : { evidence: [] as ToolEvidence[], context: '' };
      const evidence: ToolEvidenceLine[] = [...before.evidence, ...after.evidence];
      return {
        outputs: [...ctx.outputs, result],
        ...(evidence.length ? { toolEvidence: [...(ctx.toolEvidence ?? []), ...evidence] } : {}),
        ...(digest ? { digest } : {}),
      };
    } }));
  const keepDrafts = h.keepDrafts === true;
  return {
    id: `custom-${h.id}`, title: h.madeByAi ? `${h.title} (made by the AI)` : h.title, summary: h.summary || 'A helper you made.',
    input: { help: h.help || 'Paste or type what this helper should work on.', minChars: parsed.steps.some((x) => x.kind === 'ai') ? 1 : 0, fields: parsed.fields,
      make: (t, f) => ({ text: t, fields: f, fieldLabels: parsed.fields.map((x) => x.label), answers: [], outputs: [], calcs: [], values: {} }) },
    steps: [...steps,
      { kind: 'confirm', id: 'review', title: 'Review', summary: (ctx) => approvedOutput(ctx, keepDrafts).preview },
      { kind: 'code', id: 'note', title: 'Make the note', run: (ctx) => ({ note: `# ${h.title}\n\n${approvedOutput(ctx, keepDrafts).noteBody}\n` }) }],
    source: JSON.stringify({ title: h.title, summary: h.summary, steps: h.steps, keepDrafts, tools: toolList, textOnly: h.textOnly === true }),
    ...(parsed.steps.length > 12 ? { batchSize: 12 } : {}),
    preview: previewFor(parsed, h),
  };
}

/** One exact calculation: reads the numbers typed into the fields (and earlier calcs), works the expression out in code and keeps the result. */
function calcStep(s: Extract<ParsedStep, { kind: 'calc' }>, index: number, fields: InputField[]): Workflow<Ctx>['steps'][number] {
  const compiled = compileCalc(s.expression);
  return { kind: 'code', id: `calc${index}`, title: s.label, run: (ctx) => {
    if (!compiled.ok) throw new Error(compiled.error);
    const vars: Record<string, number> = { ...ctx.values };
    for (const name of compiled.names) {
      if (name in vars) continue;
      const k = fields.findIndex((f) => f.label.toLowerCase() === name);
      const raw = ctx.fields[`f${k}`] ?? '';
      const n = readNumber(raw);
      if (n === null) throw new Error(needsNumber(fields[k]?.label ?? name, raw));
      vars[name] = n;
    }
    const value = compiled.evaluate(vars);
    return { calcs: [...ctx.calcs, `${s.label}: ${showNumber(value)}`], values: { ...ctx.values, [s.label.toLowerCase()]: value } };
  } };
}

const needsNumber = (label: string, raw: string): string => {
  const typed = raw.trim();
  const detail = typed ? `(you typed "${typed}")` : '(it is empty)';
  return `"${label}" needs a number ${detail}.`;
};

/** What a helper is for, in a line, for the notes made from a long text: its name and its instructions. */
const jobOf = (title: string, steps: ParsedStep[]): string => `${title}: ${steps.flatMap((x) => (x.kind === 'ai' ? [x.text] : [])).join(' ')}`.slice(0, 400);
