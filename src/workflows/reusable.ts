/** Turns a successful workflow run into an editable reusable skill without secrets or private file paths. */
export interface WorkflowRunLike { workflowId: string; title?: string; status?: string; input?: { text?: string; fields?: Record<string, string> }; outputs?: string[]; answers?: string[]; files?: string[] }
export interface ReusableSkillDraft { id: string; title: string; summary: string; instructions: string; inputs: string[]; permissions: string[]; redactions: number }

const SECRET_PATTERNS: RegExp[] = [
  /(?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*["']?[^\s"']+/gi,
  /\b(?:sk-|ghp_|gho_|xoxb-|xoxp-)[A-Za-z0-9_-]{8,}\b/g,
  /Bearer\s+[A-Za-z0-9._-]{8,}/g,
];
const PRIVATE_PATH_PATTERNS: RegExp[] = [
  /[A-Za-z]:\\Users\\[^\\\s]+\\[^\s,;]*/g,
  /\/Users\/[^/\s]+\/[^\s,;]*/g,
  /\/home\/[^/\s]+\/[^\s,;]*/g,
  /\/workspace\/chats\/[^/\s]+\/[^\s,;]*/g,
];

export function stripSecretsAndPrivatePaths(text: string): { text: string; redactions: number } {
  let redactions = 0;
  let out = text;
  for (const re of [...SECRET_PATTERNS, ...PRIVATE_PATH_PATTERNS]) {
    out = out.replace(re, () => { redactions += 1; return '[redacted]'; });
  }
  return { text: out, redactions };
}

export function convertRunToSkill(run: WorkflowRunLike): ReusableSkillDraft {
  if (run.status && run.status !== 'done') throw new Error('Only a finished run can become a skill.');
  const rawInput = run.input?.text ?? '';
  const fields = Object.entries(run.input?.fields ?? {});
  const inputNames = ['input', ...fields.map(([key]) => key)];
  const body = [
    `Run: ${run.title ?? run.workflowId}`,
    `Task: ${rawInput || '{{input}}'}`,
    ...fields.map(([key, value]) => `${key}: ${value || `{{${key}}}`}`),
    ...(run.answers ?? []).map((a) => `Answer: ${a}`),
    ...(run.outputs ?? []).map((o, i) => `Step ${i + 1}:\n${o}`),
  ].join('\n\n');
  const cleaned = stripSecretsAndPrivatePaths(body);
  const title = stripSecretsAndPrivatePaths(run.title ?? `Skill from ${run.workflowId}`).text.replace(/\[redacted\]/g, '').trim() || 'Reusable skill';
  return {
    id: `skill-${run.workflowId}`,
    title,
    summary: 'Editable skill made from a finished run. Review the steps and inputs before use.',
    instructions: cleaned.text.replace(new RegExp(escapeRegex(rawInput), 'g'), '{{input}}'),
    inputs: [...new Set(inputNames)],
    permissions: ['read_input', 'model_call'],
    redactions: cleaned.redactions,
  };
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Every run must pass the current permission policy again; a missing permission blocks the run. */
export function recheckSkillPermissions(required: string[], allowed: string[]): { ok: boolean; missing: string[] } {
  const set = new Set(allowed);
  const missing = required.filter((p) => !set.has(p));
  return { ok: missing.length === 0, missing };
}

export interface HelperDraftLike {
  id: string; title: string; summary: string; instructions: string; inputs: string[]; permissions: string[]; redactions?: number;
}

/** Converts an edited reusable skill into a saved custom helper draft (field steps plus plain AI steps). */
export function reusableSkillToHelper(draft: HelperDraftLike, id?: string): { id: string; title: string; summary: string; help: string; steps: string } {
  const fields = draft.inputs.filter((name) => name && name !== 'input').map((name) => `field: ${name}`);
  const text = draft.instructions.replace(/\s+/g, ' ').trim();
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 12);
  const steps = sentences.length
    ? sentences.map((sentence) => `ai: ${sentence.slice(0, 600)}`).join('\n')
    : 'ai: Use the input text and return a short, useful result.';
  return {
    id: id ?? draft.id,
    title: draft.title.trim() || 'Reusable helper',
    summary: draft.summary.trim() || 'Made from a finished helper run.',
    help: 'Paste or type the text for this helper. You can edit these steps before you run it.',
    steps: [...fields, steps].join('\n'),
  };
}
