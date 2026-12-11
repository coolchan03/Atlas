/**
 * Tools that give the agents the drafting helpers: chapter word budgets, a book export, slide outlines from a lesson, a pass-rate
 * gate for role results, a candidate coding rule from a review comment, and a step plan with progress. Each takes its input as
 * JSON or plain text and returns plain text. Nothing here saves a file or changes app state.
 */
import { ToolDefinition } from './types';
import { checkBudgets, ChapterText } from '../../writing/wordBudget';
import { toMarkdown, ExportDocument } from '../../writing/bookExport';
import { lessonSlides, LessonPoint } from '../../writing/slideOutline';
import { passRateGates, RoleResults } from '../../learning/passRateGate';
import { draftCandidateRule, ReviewComment } from '../../coding/reviewRules';
import { createStepPlan, setStepState, planProgress, nextPendingStep, StepState } from '../../tasks/stepPlan';
import { planBuildGate } from '../../coding/buildGate';

export const DRAFTING_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'check_chapter_budgets',
    name: 'check_chapter_budgets',
    displayName: 'Chapter word budgets',
    icon: 'clock',
    description: 'Count the words in each chapter and say how long it takes to read, and flag any chapter over its word limit. Give chapters as a JSON array of {"title", "text", "limit"} where limit is a number of words.',
    parameters: { chapters: { type: 'string', description: 'JSON array of chapters', required: true } },
  },
  {
    id: 'export_book',
    name: 'export_book',
    displayName: 'Export book',
    icon: 'file-text',
    description: 'Put several documents together as one Markdown book with a table of contents. Give documents as a JSON array of {"title", "markdown"}.',
    parameters: {
      title: { type: 'string', description: 'Book title', required: true },
      documents: { type: 'string', description: 'JSON array of documents', required: true },
    },
  },
  {
    id: 'lesson_slides',
    name: 'lesson_slides',
    displayName: 'Lesson slides',
    icon: 'layers',
    description: 'Turn a lesson into slide outlines, one slide per point. Give the lesson as JSON {"title", "source", "points": [{"heading", "bullets": []}]}.',
    parameters: { lesson: { type: 'string', description: 'JSON lesson', required: true } },
  },
  {
    id: 'check_pass_rates',
    name: 'check_pass_rates',
    displayName: 'Role pass rates',
    icon: 'check-circle',
    description: 'Work out each role\'s pass rate from its checks and say whether it passes, fails, or has too few checks to judge. Give results as a JSON array of {"role", "passed", "total"}. Optional: threshold (0 to 1, default 0.8) and minChecks (default 5).',
    parameters: {
      results: { type: 'string', description: 'JSON array of role results', required: true },
      threshold: { type: 'string', description: 'Pass rate needed, 0 to 1', required: false },
      minChecks: { type: 'string', description: 'Checks needed before judging', required: false },
    },
  },
  {
    id: 'draft_coding_rule',
    name: 'draft_coding_rule',
    displayName: 'Draft coding rule',
    icon: 'edit-3',
    description: 'Turn one review comment into a short candidate rule for the project rules file. Nothing is saved until the person approves it. Give the comment text and, when it has one, the file path.',
    parameters: {
      comment: { type: 'string', description: 'The review comment', required: true },
      path: { type: 'string', description: 'File the comment is about', required: false },
    },
  },
  {
    id: 'build_gate_plan',
    name: 'build_gate_plan',
    displayName: 'Build and test plan',
    icon: 'terminal',
    description: 'List the build and test commands, in order, that the PC worker must run before a change is called done. The phone cannot run them; it only writes the plan. Give the project name, the build command (optional), and the test command.',
    parameters: {
      project: { type: 'string', description: 'Project name', required: true },
      build: { type: 'string', description: 'Build command', required: false },
      test: { type: 'string', description: 'Test command', required: true },
    },
  },
  {
    id: 'step_plan',
    name: 'step_plan',
    displayName: 'Step plan',
    icon: 'list',
    description: 'Make a numbered plan from step titles and say which step is next. Give titles as a JSON array of strings. Optional: done as a JSON array of step numbers already finished (counting from 1).',
    parameters: {
      titles: { type: 'string', description: 'JSON array of step titles', required: true },
      done: { type: 'string', description: 'JSON array of finished step numbers', required: false },
    },
  },
];

export const DRAFTING_TOOL_IDS: ReadonlySet<string> = new Set(DRAFTING_TOOL_SPECS.map((s) => s.id));

const parseJson = (raw: unknown, what: string): unknown => {
  try { return JSON.parse(String(raw ?? '')); } catch { throw new Error(`${what} must be valid JSON.`); }
};

const numberOr = (raw: unknown, fallback: number): number => {
  const n = Number(raw);
  return raw === undefined || raw === '' || !Number.isFinite(n) ? fallback : n;
};

function budgetsTool(raw: unknown): string {
  const list = parseJson(raw, 'Chapters') as ChapterText[];
  if (!Array.isArray(list) || !list.length) throw new Error('Chapters must be a non-empty JSON array.');
  return checkBudgets(list).map((r) => {
    const over = r.flagged ? ` (over the ${r.limit}-word limit)` : '';
    return `${r.title}: ${r.words} words, about ${r.minutes} min${over}`;
  }).join('\n');
}

function exportTool(title: unknown, raw: unknown): string {
  const docs = parseJson(raw, 'Documents') as ExportDocument[];
  if (!Array.isArray(docs) || !docs.length) throw new Error('Documents must be a non-empty JSON array.');
  return toMarkdown(String(title ?? 'Untitled'), docs);
}

function slidesTool(raw: unknown): string {
  const lesson = parseJson(raw, 'The lesson') as { title: string; source: string; points: LessonPoint[] };
  if (!lesson || !Array.isArray(lesson.points)) throw new Error('The lesson needs a points array.');
  return lessonSlides({ title: String(lesson.title ?? ''), source: String(lesson.source ?? ''), points: lesson.points })
    .map((s, i) => [`Slide ${i + 1}: ${s.title}`, ...s.bullets.map((b) => `- ${b}`), `Source: ${s.source}`].join('\n'))
    .join('\n\n');
}

function passRateTool(args: Record<string, unknown>): string {
  const results = parseJson(args.results, 'Results') as RoleResults[];
  if (!Array.isArray(results)) throw new Error('Results must be a JSON array.');
  return passRateGates(results, numberOr(args.threshold, 0.8), numberOr(args.minChecks, 5))
    .map((g) => {
      const rate = g.passRate === null ? '' : ` (${Math.round(g.passRate * 100)}%)`;
      return `${g.role}: ${g.status}${rate}`;
    }).join('\n');
}

function ruleTool(args: Record<string, unknown>): string {
  const comment: ReviewComment = { id: `c${Date.now()}`, body: String(args.comment ?? ''), path: args.path ? String(args.path) : undefined };
  if (!comment.body.trim()) throw new Error('The comment is empty.');
  return `Candidate rule (not saved until approved): ${draftCandidateRule(comment).text}`;
}

function buildGateTool(args: Record<string, unknown>): string {
  const test = String(args.test ?? '').trim();
  if (!test) throw new Error('A test command is needed.');
  const plan = planBuildGate(String(args.project ?? 'project'), { build: args.build ? String(args.build) : undefined, test });
  return [`Build and test plan for ${plan.project} (run on the PC worker, in order; stop at the first failure):`,
    ...plan.steps.map((s, i) => `${i + 1}. ${s.name}: ${s.command}`)].join('\n');
}

function planTool(args: Record<string, unknown>): string {
  const titles = parseJson(args.titles, 'Titles') as string[];
  if (!Array.isArray(titles) || !titles.length) throw new Error('Titles must be a non-empty JSON array.');
  const doneRaw = args.done ? parseJson(args.done, 'Done') as number[] : [];
  let plan = createStepPlan(titles.map(String));
  for (const n of Array.isArray(doneRaw) ? doneRaw : []) {
    const step = plan.steps[Number(n) - 1];
    if (step) plan = setStepState(plan, step.id, 'done' as StepState);
  }
  const next = nextPendingStep(plan);
  const progress = planProgress(plan);
  const lines = plan.steps.map((s, i) => `${i + 1}. [${s.state}] ${s.title}`);
  return [...lines, `Progress: ${progress.done} of ${progress.total} done.`, next ? `Next: ${next.title}` : 'All steps are done.'].join('\n');
}

export function runDraftingTool(name: string, args: Record<string, unknown>): string {
  if (name === 'check_chapter_budgets') return budgetsTool(args.chapters);
  if (name === 'export_book') return exportTool(args.title, args.documents);
  if (name === 'lesson_slides') return slidesTool(args.lesson);
  if (name === 'check_pass_rates') return passRateTool(args);
  if (name === 'draft_coding_rule') return ruleTool(args);
  if (name === 'step_plan') return planTool(args);
  if (name === 'build_gate_plan') return buildGateTool(args);
  throw new Error(`Unknown drafting tool: ${name}`);
}
