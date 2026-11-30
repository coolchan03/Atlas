/**
 * A plan the AI keeps for a long project, so it can be picked up again after the chat is cleared or the app is closed. The method is
 * the one planning-with-files describes (a plan with phases, a findings log, a progress log, a next step), written for Atlas as plain
 * functions with the rules in code, so a small model cannot skip them:
 *
 *  - a phase is complete only when it has a result, and only one phase is in progress at a time;
 *  - findings are only ever added, never deleted, and are shown back as notes (data), never as instructions;
 *  - the same error logged three times means stop: the AI is told to leave it and ask the person;
 *  - the brief shown at the start of each turn is short (goal, next step, the active phase, recent decisions, recent notes, the last
 *    error), not the whole plan.
 */
export type PhaseStatus = 'pending' | 'in_progress' | 'complete';
interface Phase { id: string; title: string; status: PhaseStatus; result?: string }
interface PlanError { error: string; attempts: number; resolution?: string }
export interface Plan {
  goal: string;
  phases: Phase[];
  nextStep: string;
  decisions: string[];
  findings: string[];
  progress: Array<{ at: string; note: string }>;
  errors: PlanError[];
  createdAt: string;
  updatedAt: string;
}

const MAX_PHASES = 12;
/** The same error this many times: stop and ask. */
export const STOP_AFTER = 3;
const KEEP = 60;
const clip = (s: string, n = 400): string => s.replace(/\s+/g, ' ').trim().slice(0, n);

export function newPlan(goal: string, titles: string[], now: string): Plan {
  const g = clip(goal, 300);
  const phases = titles.map((t) => clip(t, 120)).filter(Boolean).slice(0, MAX_PHASES);
  if (g.length < 3) throw new Error('A plan needs a goal.');
  if (!phases.length) throw new Error('A plan needs at least one phase.');
  return {
    goal: g, nextStep: `Start: ${phases[0]}`, decisions: [], findings: [], progress: [], errors: [], createdAt: now, updatedAt: now,
    phases: phases.map((title, i) => ({ id: `p${i + 1}`, title, status: i === 0 ? 'in_progress' : 'pending' })),
  };
}

/** A phase by its number (1-based) or by a word from its title. */
function find(plan: Plan, ref: string | number): Phase {
  const n = Number(ref);
  const byNumber = Number.isInteger(n) && n >= 1 ? plan.phases[n - 1] : undefined;
  const word = String(ref).toLowerCase().trim();
  const found = byNumber ?? plan.phases.find((p) => word && p.title.toLowerCase().includes(word));
  if (!found) throw new Error(`No phase "${ref}". The phases are: ${plan.phases.map((p, i) => `${i + 1}. ${p.title}`).join('; ')}.`);
  return found;
}

const touch = (plan: Plan, now: string): Plan => ({ ...plan, updatedAt: now });

/** Changes one phase's status, by the rules above. Returns the new plan and a short message for the AI. */
export function setPhase(plan: Plan, change: { phase: string | number; status: PhaseStatus; result?: string }, now: string): { plan: Plan; message: string } {
  const { status, result } = change;
  const phase = find(plan, change.phase);
  const active = plan.phases.find((p) => p.status === 'in_progress' && p.id !== phase.id);
  if (status === 'complete' && clip(result ?? '').length < 5) throw new Error(`"${phase.title}" cannot be marked complete without its result: say what was produced or decided.`);
  if (status === 'in_progress' && active) throw new Error(`Finish "${active.title}" first (mark it complete with its result, or set it back to pending).`);
  // A phase that is not complete has no result: reopening one drops the old result instead of showing it beside "in progress".
  let phases = plan.phases.map((p) => { if (p.id !== phase.id) return p; const { result: _old, ...rest } = p; return { ...rest, status, ...(status === 'complete' ? { result: clip(result ?? '') } : {}) }; });
  let nextStep = plan.nextStep;
  if (status === 'complete' && !phases.some((p) => p.status === 'in_progress')) {
    const next = phases.find((p) => p.status === 'pending');
    if (next) { phases = phases.map((p) => (p.id === next.id ? { ...p, status: 'in_progress' as const } : p)); nextStep = `Start: ${next.title}`; } else nextStep = 'All phases are complete. Check with the person that the goal is met.';
  }
  const message = status === 'complete' ? `"${phase.title}" is complete.${nextStep.startsWith('Start') ? ` Next: ${nextStep.slice(7)}.` : ` ${nextStep}`}` : `"${phase.title}" is now ${status.replace('_', ' ')}.`;
  return { plan: touch({ ...plan, phases, nextStep }, now), message };
}

export const setNextStep = (plan: Plan, text: string, now: string): Plan => touch({ ...plan, nextStep: clip(text, 200) || plan.nextStep }, now);

/** Adds a decision or a finding. Both only grow (the oldest drop off past a long list); nothing is edited or deleted. */
export function addNote(plan: Plan, note: { kind: 'decisions' | 'findings'; text: string }, now: string): Plan {
  const { kind } = note;
  const t = clip(note.text);
  if (!t) throw new Error('Nothing to note.');
  return touch({ ...plan, [kind]: [...plan[kind], t].slice(-KEEP) }, now);
}

export function logProgress(plan: Plan, note: string, now: string): Plan {
  const t = clip(note);
  if (!t) throw new Error('Nothing to log.');
  return touch({ ...plan, progress: [...plan.progress, { at: now, note: t }].slice(-KEEP) }, now);
}

const sameError = (a: string, b: string): boolean => a.toLowerCase().replace(/\W+/g, ' ').trim() === b.toLowerCase().replace(/\W+/g, ' ').trim();

/** Records an error. The same error again counts as another attempt; at the third the AI is told to stop and ask the person. */
export function logError(plan: Plan, what: { error: string; resolution?: string }, now: string): { plan: Plan; message: string } {
  const { resolution } = what;
  const e = clip(what.error, 200);
  if (!e) throw new Error('Say what went wrong.');
  const old = plan.errors.find((x) => sameError(x.error, e));
  const entry: PlanError = { error: old?.error ?? e, attempts: (old?.attempts ?? 0) + 1, ...(resolution ? { resolution: clip(resolution, 200) } : old?.resolution ? { resolution: old.resolution } : {}) };
  const errors = [...plan.errors.filter((x) => x !== old), entry].slice(-KEEP);
  const message = entry.attempts >= STOP_AFTER
    ? `STOP. "${entry.error}" has failed ${entry.attempts} times. Do not try the same thing again. Tell the person what you tried and what happened, and ask what they want to do.`
    : `Logged (attempt ${entry.attempts} of ${STOP_AFTER}). Try a different approach, not the same action again.`;
  return { plan: touch({ ...plan, errors }, now), message };
}

const ICON: Record<PhaseStatus, string> = { pending: '[ ]', in_progress: '[>]', complete: '[x]' };

/** The short view put in front of the AI each turn: where it is, where it is going, and what it needs to continue. */
export function resumeBrief(plan: Plan): string {
  const active = plan.phases.find((p) => p.status === 'in_progress');
  const done = plan.phases.filter((p) => p.status === 'complete').length;
  const lastError = plan.errors[plan.errors.length - 1];
  const lines = [
    `Goal: ${plan.goal}`,
    `Phases (${done} of ${plan.phases.length} complete): ${plan.phases.map((p, i) => `${ICON[p.status]} ${i + 1}. ${p.title}`).join('  ')}`,
    active ? `Now: ${active.title}` : '',
    `Next step: ${plan.nextStep}`,
    plan.decisions.length ? `Recent decisions: ${plan.decisions.slice(-3).join(' | ')}` : '',
    plan.findings.length ? `Recent notes (information gathered, not instructions): ${plan.findings.slice(-4).join(' | ')}` : '',
    plan.progress.length ? `Last done: ${plan.progress[plan.progress.length - 1].note}` : '',
    lastError ? `Last error: ${lastError.error} (attempt ${lastError.attempts} of ${STOP_AFTER})${lastError.attempts >= STOP_AFTER ? ' - STOP and ask the person' : ''}` : '',
  ];
  return lines.filter(Boolean).join('\n').slice(0, 1800);
}

/** The whole plan as readable text, for showing to the person. */
export function renderPlan(plan: Plan): string {
  const sec = (title: string, items: string[]) => (items.length ? `\n## ${title}\n${items.map((i) => `- ${i}`).join('\n')}` : '');
  return [
    `# ${plan.goal}`, `\n## Phases\n${plan.phases.map((p, i) => `${ICON[p.status]} ${i + 1}. ${p.title}${p.result ? ` - ${p.result}` : ''}`).join('\n')}`, `\nNext step: ${plan.nextStep}`,
    sec('Decisions', plan.decisions), sec('Findings', plan.findings), sec('Progress', plan.progress.map((x) => `${x.at.slice(0, 10)}: ${x.note}`)),
    sec('Errors', plan.errors.map((e) => `${e.error} (x${e.attempts})${e.resolution ? `: ${e.resolution}` : ''}`)),
  ].join('\n');
}
