/**
 * Runs a Roundtable: one model, many roles, one turn at a time. `runRoleTurn` is the single entry point every format and the
 * agent-to-agent consult share for "one role speaks": it builds the prompt (persona, rules, topic, notes, state, a rolling
 * summary, the last few turns) and cleans the reply. The runner walks a format's steps, pauses for the person, stops on
 * request and jumps to the closing when a role says the work is done. Nothing here touches the screen.
 */
import * as live from '../services/progress/liveProgress';
import { localUniqueId } from '../utils/uniqueId';
import { formatById, type Role, type RoundtableFormat, type Step } from './formats';
import type { AnswerLength, RoundtableSource } from './types';
import { researchBlock } from './researchBlock';
import { normalizeRoleThinking, type RoundtableThinkingMap, type TurnThinking } from './thinking';
import {
  MAX_REQUIRED_RETRIES, cleanRequiredPoints, pendingRequiredPoints, pointSaid, requiredPointCorrection,
  requiredPointsCheckText, requiredPointsPrompt, type RequiredPoint,
} from './requiredPoints';
import { fitResumeRoastNotes, RESUME_ROAST_NOTES_LIMIT } from './resumeRoast';
import { fitMaterialNotes, hasMaterial, MATERIAL_NOTES_LIMIT } from './materials';

export interface Turn {
  role: string; name: string; text: string; /** Actual local model used for this completed turn. */ modelId?: string; hidden?: boolean;   /** A picture drawn for this turn (file path). */ image?: string;
  /** Whether this role ran with thinking on, off, or requested but unsupported by its model. */ thinking?: TurnThinking;
  /** The reviewer's verdict on this turn: approved (it counts as done) or changes asked. Absent when no review was run. */
  reviewed?: 'approved' | 'changes';
  /** Required points this turn still did not say after the engine asked again. */
  requiredMissed?: string[];
}

type SessionStatus = 'running' | 'waiting' | 'stopped' | 'done' | 'error';

export interface Session {
  id: string;
  /** The project whose context this session belongs to, when started from a project. */
  projectId?: string;
  /** Whether a completed project business roundtable has been archived in its project's chats. */
  savedToChat?: boolean;
  formatId: string;
  topic: string;
  notes: string;
  roles: Role[];
  steps: Step[];
  cursor: number;
  turns: Turn[];
  /** What happened before the last few turns, so a long session still fits a small model. */
  summary: string;
  summarized: number;
  /** The shared state a hidden role keeps (a game's place and inventory). */
  state: string;
  status: SessionStatus;
  error?: string;
  /** Draw a picture for the turns of roles that can be drawn. */
  pictures?: boolean;
  /** A downloaded model to use for a role (by role id). A role not listed uses the person's own model. */
  roleModels?: Record<string, string>;
  /** Per-role reasoning effort. Roles not listed run with thinking off. */
  roleThinking?: RoundtableThinkingMap;
  /** How long each spoken answer may be. */
  answerLength?: AnswerLength;
  /** Rounds chosen at setup, kept so "Run again" can use the same length. */
  rounds?: number;
  /** The person opted in to independent web research for each side. */
  research?: boolean;
  /** Sources found for each role, keyed by role id. */
  researchSources?: Record<string, RoundtableSource[]>;
  /** Per-role research failures; the session still runs without citations. */
  researchErrors?: Record<string, string>;
  /** The original session when this one was started with "Run again". */
  sourceSessionId?: string;
  /** Set when the person archives the session. Archived sessions are never removed automatically. */
  archivedAt?: number;
  /** Debate points one side must say word for word or very close. */
  requiredPoints?: RequiredPoint[];
  createdAt: number;
}

export interface AskOptions { roleId?: string }
export type Ask = (system: string, user: string, opts?: AskOptions) => Promise<string>;
export interface Deps {
  ask: Ask; shouldStop?: () => boolean; onUpdate?: (s: Session) => void;
  /** Draws a turn and returns the picture's file path, or null. Failing to draw never stops the session. */
  illustrate?: (turn: Turn, session: Session) => Promise<string | null>;
  /** Loads a model for a role; null puts the person's own model back. Called only when the model changes. */
  useModel?: (modelId: string | null) => Promise<void>;
  modelUsed?: () => string | undefined;
  /** Whether the last role call ran with thinking, without it, or requested it on an unsupported model. */
  thinkingUsed?: () => TurnThinking | undefined;
}

/** Turns kept word for word in each prompt; older ones live in the summary. */
const RECENT = 4;
/** When this many turns are older than the recent ones, they are folded into the summary. */
const COMPACT_AT = 4;
const MAX_REPLY = 1400;
/** Reply character limits and sentence scaling for each answer length. */
export const ANSWER_LIMITS: Record<AnswerLength, number> = { brief: 700, standard: MAX_REPLY, detailed: 2600 };
export const ANSWER_LABELS: Record<AnswerLength, string> = { brief: 'Brief', standard: 'Standard', detailed: 'Detailed' };
const ANSWER_SCALE: Record<AnswerLength, number> = { brief: 0.6, standard: 1, detailed: 1.6 };
const ANSWER_LENGTHS: readonly AnswerLength[] = ['brief', 'standard', 'detailed'];
export const normalizeAnswerLength = (value: unknown): AnswerLength => ANSWER_LENGTHS.includes(value as AnswerLength) ? (value as AnswerLength) : 'standard';
/** The longest shared state kept: the mystery's case file (about 200 words) is the largest the formats ask for. */
const MAX_STATE = 1800;

export function newSession(format: RoundtableFormat, opts: {
  topic: string; rounds?: number; notes?: string; id?: string; pictures?: boolean; roleModels?: Record<string, string>;
  projectId?: string; requiredPoints?: RequiredPoint[]; answerLength?: AnswerLength; research?: boolean;
  roleThinking?: RoundtableThinkingMap;
  /** Who the person seated, in formats that let them choose. */
  seated?: Role[];
}): Session {
  const rounds = Math.max(1, Math.min(format.maxRounds, Math.round(opts.rounds ?? format.defaultRounds)));
  const roles = format.seats && opts.seated?.length ? opts.seated.map((r) => ({ ...r })) : format.roles(opts.topic);
  const sides = roles.filter((r) => !r.human && r.id !== 'judge').map((r) => r.id);
  const requiredPoints = cleanRequiredPoints(opts.requiredPoints, sides);
  const answerLength = normalizeAnswerLength(opts.answerLength);
  const roleThinking = normalizeRoleThinking(opts.roleThinking);
  return {
    id: opts.id ?? localUniqueId('rt'), ...(opts.projectId ? { projectId: opts.projectId } : {}), formatId: format.id, topic: opts.topic.trim(), notes: (opts.notes ?? '').trim(),
    roles, steps: format.plan(rounds, roles), cursor: 0, turns: [], summary: '', summarized: 0, state: '', status: 'running', createdAt: Date.now(), rounds,
    ...(opts.pictures ? { pictures: true } : {}),
    ...(opts.roleModels && Object.keys(opts.roleModels).length ? { roleModels: opts.roleModels } : {}),
    ...(Object.keys(roleThinking).length ? { roleThinking } : {}),
    ...(answerLength !== 'standard' ? { answerLength } : {}),
    ...(opts.research ? { research: true } : {}),
    ...(requiredPoints.length ? { requiredPoints } : {}),
  };
}

const line = (t: Turn) => `${t.name}: ${t.text}`;

/** The model's reply as a clean spoken turn: no reasoning, no "Name:" prefix, no leftover markup, a sane length. */
export function cleanReply(raw: string, name: string, opts: { others?: string[]; limit?: number } = {}): string {
  const { others = [], limit = MAX_REPLY } = opts;
  let t = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\*\*|__/g, '').trim();
  t = t.replace(new RegExp(`^\\s*(?:\\[?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]?)\\s*[:\\-]\\s*`, 'i'), '');
  // A model sometimes goes on to write another role's line: keep only this role's turn. Only the names of the other roles
  // count, so a state written as PLACE: / CARRYING: lines, or a verdict followed by Reasons:, is kept whole.
  const names = others.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const next = names.length ? t.search(new RegExp(`\\n\\s*(?:${names.join('|')}):\\s`)) : -1;
  if (next > 0) t = t.slice(0, next);
  return t.trim().slice(0, limit);
}

/** Notes are cut to fit the model context, except where the format is built from long source text. */
const NOTES_LIMITS: Record<string, number> = { 'resume-roast': RESUME_ROAST_NOTES_LIMIT, class: 7000, 'peer-review': 7000 };
export const notesLimitFor = (formatId: string): number => NOTES_LIMITS[formatId] ?? 3000;

export interface TurnInput {
  role: Role;
  step: Step;
  format: RoundtableFormat;
  topic: string;
  notes?: string;
  state?: string;
  summary?: string;
  recent?: Turn[];
  /** Names of the other roles, so a reply that runs on into their lines is cut there. */
  others?: string[];
  /** Longest reply kept (a shared state is longer than a spoken turn). */
  limit?: number;
  /** Required points this side must say in this turn. */
  required?: RequiredPoint[];
  /** Feedback after a reply missed a required point. */
  correction?: string;
  /** Authoritative required-point check for the judge. */
  check?: string;
  /** Answer length chosen for the session. */
  answerLength?: AnswerLength;
  /** This role's own sources or a no-sources notice. */
  research?: string;
}

/** The prompts for one role's turn. Exported so the other places where one agent speaks for another use the same shape. */
export function turnPrompt(i: TurnInput): { system: string; user: string } {
  const length = normalizeAnswerLength(i.answerLength);
  const scale = i.step.kind === 'hidden' ? 1 : ANSWER_SCALE[length];
  const sentences = Math.max(1, Math.round((i.step.sentences ?? 4) * scale));
  const lengthNote = i.step.kind !== 'hidden' && length !== 'standard' ? ` Answer length: ${ANSWER_LABELS[length]}.` : '';
  const system = `${i.role.persona}\n${i.format.rules}\nYou are ${i.role.name}. Speak only as ${i.role.name}, in at most ${sentences} sentences.${lengthNote}`;
  const notesLimit = hasMaterial(i.notes ?? '') ? Math.max(notesLimitFor(i.format.id), MATERIAL_NOTES_LIMIT) : notesLimitFor(i.format.id);
  // Resume Roast notes are section-marked: fit them by section ID so the reserved rules, the coverage record and the
  // tail of each source always survive. Other formats share the room between the attached files.
  const notesText = i.notes ? (i.format.id === 'resume-roast' ? fitResumeRoastNotes(i.notes, notesLimit) : fitMaterialNotes(i.notes, notesLimit)) : '';
  const parts = [
    `Topic: ${i.topic}`,
    notesText ? `Notes (facts may come from these):\n${notesText}` : '',
    i.research ?? '',
    i.state ? `STATE:\n${i.state}` : '',
    i.summary ? `Earlier in this session: ${i.summary}` : '',
    i.recent?.length ? `Last turns:\n${i.recent.map(line).join('\n')}` : '',
    i.check ?? '',
    i.required?.length ? requiredPointsPrompt(i.required) : '',
    i.correction ? `CORRECTION FROM THE LAST CHECK: ${i.correction}` : '',
    `Your turn, ${i.role.name}. ${i.step.instruction}`,
  ].filter(Boolean);
  return { system, user: parts.join('\n\n') };
}

/** One role speaks once. The single place a role's turn is built, asked and cleaned. */
async function runRoleTurn(input: TurnInput, ask: Ask): Promise<string> {
  const { system, user } = turnPrompt(input);
  return cleanReply(await ask(system, user, { roleId: input.role.id }), input.role.name, { others: input.others, limit: input.limit });
}

const requiredForTurn = (s: Session, role: Role, step: Step): RequiredPoint[] => (
  step.kind === 'say' && s.requiredPoints?.length ? pendingRequiredPoints(s.requiredPoints, role.id, s.turns) : []
);

const judgeCheckForTurn = (s: Session, role: Role): string => (
  s.requiredPoints?.length && role.id === 'judge'
    ? requiredPointsCheckText(s.requiredPoints, s.turns, (id) => s.roles.find((r) => r.id === id)?.name ?? id)
    : ''
);

/** Runs a role turn and asks again when the reply misses a required point from that side. */
async function runTurnWithRequired(input: TurnInput, ask: Ask): Promise<{ reply: string; missed: string[] }> {
  const required = input.required ?? [];
  let reply = await runRoleTurn(input, ask);
  if (!required.length || !reply) return { reply, missed: [] };
  let missing = required.filter((point) => !pointSaid(point.text, reply));
  for (let attempt = 0; attempt < MAX_REQUIRED_RETRIES && missing.length; attempt += 1) {
    const retry = await runRoleTurn({ ...input, correction: requiredPointCorrection(missing) }, ask);
    if (!retry) continue;
    reply = retry;
    missing = required.filter((point) => !pointSaid(point.text, reply));
  }
  return { reply, missed: missing.map((point) => point.text) };
}

/** Folds the turns older than the recent ones into the summary (one short model call). */
async function compact(s: Session, ask: Ask): Promise<Session> {
  const visible = s.turns.filter((t) => !t.hidden);
  const old = visible.slice(0, Math.max(0, visible.length - RECENT));
  const fresh = old.slice(s.summarized);
  if (fresh.length < COMPACT_AT) return s;
  live.note(roundtableProgressKey(s.id), `Shortening the ${fresh.length} older turns into a summary, so the model keeps the whole story in mind.`);
  const text = await ask(
    'You shorten transcripts. Keep names, positions, decisions and open questions. Do not add anything.',
    `${s.summary ? ["So far: ", String(s.summary), "\n\n"].join("") : ''}New turns:\n${fresh.map(line).join('\n')}\n\nWrite the updated summary in at most four sentences.`,
  );
  return { ...s, summary: cleanReply(text, 'Summary').slice(0, 700), summarized: old.length };
}

const closingIndex = (steps: Step[], from: number): number => {
  const i = steps.findIndex((st, k) => k >= from && st.closing);
  return i < 0 ? steps.length : i;
};

type SwitchModel = (modelId: string | null) => Promise<void>;

/** Where a Roundtable's live steps are kept, so its screen can show who is writing, what worked and what did not. */
export const roundtableProgressKey = (id: string): string => `roundtable:${id}`;

/**
 * Runs the steps from the cursor until the session needs the person, is stopped, fails or ends. A role with its own model has it
 * loaded just before its turn, only when the model changes, and the person's own model is put back however the run ends. A failed
 * turn leaves the cursor where it was, so running again retries that turn.
 */
export async function advance(session: Session, deps: Deps): Promise<Session> {
  let current: string | null = null;
  const key = roundtableProgressKey(session.id);
  // `current` is set before the load, so a load that fails half way still gets the person's own model put back afterwards.
  const switchTo: SwitchModel = async (id) => {
    if (!deps.useModel || id === current) return;
    current = id;
    const stepId = live.startStep(key, id ? 'Loading the model for the next speaker' : 'Putting your own model back');
    try { await deps.useModel(id); live.endStep(key, stepId, { ok: true }); } catch (e) { live.endStep(key, stepId, { ok: false, why: String((e as Error)?.message ?? e).slice(0, 160) }); throw e; }
  };
  live.beginRun(key, 'Starting');
  let end: Session = session;
  try { end = await advanceSteps(session, deps, switchTo); return end; } finally {
    await switchTo(null).catch(() => undefined);
    const left = end.steps.length - end.cursor;
    live.endRun(key, {
      left: end.status === 'waiting' ? ['Your turn'] : left > 0 ? [`${left} more ${left === 1 ? 'step' : 'steps'}`] : [],
      ...(end.status === 'stopped' ? { stopped: 'You stopped it.' } : end.status === 'error' ? { stopped: end.error ?? 'A turn failed.' } : {}),
    });
  }
}

function turnInputFor(input: { s: Session; role: Role; step: Step; format: RoundtableFormat; visible: Turn[] }): TurnInput {
  const { s, role, step, format, visible } = input;
  const answerLength = normalizeAnswerLength(s.answerLength);
  return {
    role, step, format, topic: s.topic, notes: s.notes, state: s.state, summary: s.summary, recent: visible.slice(-RECENT),
    others: step.kind === 'hidden' ? [] : s.roles.filter((r) => r.id !== role.id).map((r) => r.name),
    limit: step.kind === 'hidden' ? MAX_STATE : ANSWER_LIMITS[answerLength],
    answerLength, research: step.kind === 'say' ? researchBlock(s.researchSources?.[role.id], s.research) : '',
    required: requiredForTurn(s, role, step), check: judgeCheckForTurn(s, role),
  };
}

async function advanceSteps(session: Session, deps: Deps, switchTo: SwitchModel): Promise<Session> {
  const format = formatById(session.formatId);
  if (!format) return { ...session, status: 'error', error: 'This kind of roundtable is no longer available.' };
  let s: Session = { ...session, status: 'running', error: undefined };
  while (s.cursor < s.steps.length) {
    if (deps.shouldStop?.()) return { ...s, status: 'stopped' };
    const step = s.steps[s.cursor];
    if (step.kind === 'player') return { ...s, status: 'waiting' };
    const role = s.roles.find((r) => r.id === step.role);
    if (!role) { s = { ...s, cursor: s.cursor + 1 }; continue; }
    const key = roundtableProgressKey(s.id);
    const where = `step ${s.cursor + 1} of ${s.steps.length}`;
    let stepId = '';
    try {
      await switchTo(s.roleModels?.[role.id] ?? null);
      s = await compact(s, deps.ask);
      const visible = s.turns.filter((t) => !t.hidden);
      stepId = live.startStep(key, step.kind === 'hidden' ? `${role.name} is updating the notes behind the scenes (${where})` : `${role.name} is writing (${where})`);
      const turnInput = turnInputFor({ s, role, step, format, visible });
      const { reply, missed } = await runTurnWithRequired(turnInput, deps.ask);
      if (!reply) throw new Error(`${role.name} did not answer.`);
      if (deps.shouldStop?.() && step.kind === 'say') return { ...s, status: 'stopped' }; // stopped while it was writing: drop the half turn
      live.endStep(key, stepId, { ok: true, text: step.kind === 'hidden' ? `${role.name} updated the notes (${where})` : `${role.name} spoke (${where})` });
      s = await recordTurn(s, { role, step, reply, missed }, deps);
    } catch (e) {
      if (stepId) live.endStep(key, stepId, { ok: false, why: deps.shouldStop?.() ? 'Stopped.' : String((e as Error)?.message || e).slice(0, 160) });
      if (deps.shouldStop?.()) return { ...s, status: 'stopped' };
      return { ...s, status: 'error', error: String((e as Error)?.message || e).slice(0, 200) };
    }
  }
  return { ...s, status: 'done' };
}

/** Adds the reply as a turn, updates the hidden state, marks any review, and draws the turn when pictures are on. */
async function recordTurn(s: Session, { role, step, reply, missed = [] }: { role: Role; step: Step; reply: string; missed?: string[] }, deps: Deps): Promise<Session> {
  const thinking = step.kind === 'say' ? deps.thinkingUsed?.() : undefined;
  let next: Session = {
    ...s, cursor: s.cursor + 1,
    turns: [...s.turns, { role: role.id, name: role.name, text: reply, hidden: step.kind === 'hidden', ...(missed.length ? { requiredMissed: missed } : {}), ...(thinking ? { thinking } : {}), ...(deps.modelUsed?.() ? { modelId: deps.modelUsed() } : {}) }],
    state: step.kind === 'hidden' ? reply.slice(0, MAX_STATE) : s.state,
  };
  if (step.reviews) next = { ...next, turns: markReviewed(next.turns, step.reviews, reply) };
  if (step.endsIf && new RegExp(step.endsIf).test(reply)) next = { ...next, cursor: closingIndex(next.steps, next.cursor) };
  if (wantsPicture(next, role, step)) next = await drawLast(next, deps);
  deps.onUpdate?.(next);
  return next;
}

/** Marks the latest turn of the reviewed role with the reviewer's verdict: a reply that begins APPROVED passes it, anything else asks for changes. Pure. */
export function markReviewed(turns: Turn[], roleId: string, reply: string): Turn[] {
  const at = turns.map((t) => t.role).lastIndexOf(roleId);
  if (at < 0) return turns;
  const reviewed = /^\s*approved\b/i.test(reply) ? 'approved' : 'changes';
  return turns.map((t, i) => (i === at ? { ...t, reviewed } : t));
}

/** Whether the turn just written should be drawn: pictures are on, the turn or its role can be drawn, and it spoke rather than kept notes. */
const wantsPicture = (s: Session, role: Role, step: Step): boolean => !!s.pictures && (step.draws ?? role.draws) === true && step.kind === 'say';

/** Draws the turn just written. A picture that fails is simply left out; the story goes on. */
async function drawLast(s: Session, deps: Deps): Promise<Session> {
  if (!deps.illustrate) return s;
  const last = s.turns[s.turns.length - 1];
  const key = roundtableProgressKey(s.id);
  const stepId = live.startStep(key, `Drawing a picture for ${last.name}'s turn`);
  try {
    const image = await deps.illustrate(last, s);
    live.endStep(key, stepId, image ? { ok: true, text: `Drew a picture for ${last.name}'s turn` } : { ok: false, why: 'No picture came back; the story goes on without it.' });
    if (!image) return s;
    const turns = s.turns.slice(0, -1).concat({ ...last, image });
    const drawn = { ...s, turns };
    deps.onUpdate?.(drawn);
    return drawn;
  } catch (e) {
    live.endStep(key, stepId, { ok: false, why: `${String((e as Error)?.message ?? e).slice(0, 120)} The story goes on without it.` });
    return s;
  }
}

/** The person's turn at a waiting step. */
export function playerSays(session: Session, text: string): Session {
  const step = session.steps[session.cursor];
  const role = session.roles.find((r) => r.id === step?.role);
  const said = text.trim();
  if (!step || step.kind !== 'player' || !role || !said) return session;
  return { ...session, cursor: session.cursor + 1, status: 'running', turns: [...session.turns, { role: role.id, name: role.name, text: said.slice(0, 1200) }] };
}

/** Skips the rest of the discussion and goes to the closing step. */
export function wrapUp(session: Session): Session {
  const at = closingIndex(session.steps, session.cursor);
  return at >= session.steps.length ? { ...session, cursor: session.steps.length, status: 'done' } : { ...session, cursor: at, status: 'running' };
}

/** How far through the session is: the steps done out of all of them. */
export const progress = (s: Session): { done: number; total: number } => ({ done: Math.min(s.cursor, s.steps.length), total: s.steps.length });

/**
 * The speaker letter used to pick a voice (A, B or C) for a role: each role keeps the same voice throughout. Only three voices
 * are cast; a fourth speaking role (the writers' room) keeps the first voice's letter and is raised in pitch when listening.
 */
export const hostOf = (s: Session, roleId: string): 'A' | 'B' | 'C' => (['A', 'B', 'C'] as const)[speakerIndex(s, roleId) % 3];

/** Where a role stands among the speaking roles (the person is not one). A fourth speaker is told apart by pitch when listening. */
export const speakerIndex = (s: Session, roleId: string): number => Math.max(0, s.roles.filter((r) => !r.human).findIndex((r) => r.id === roleId));

/** The visible transcript as plain text to share or save. */
export function transcriptText(s: Session): string {
  const f = formatById(s.formatId);
  return [`${f?.label ?? 'Roundtable'}: ${s.topic}`, '', ...s.turns.filter((t) => !t.hidden).map(line)].join('\n');
}
