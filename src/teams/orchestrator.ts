/**
 * The round loop for review teams. The first member writes, the others review in turn, checks run before each review,
 * and the author answers every open finding. A finding from a check closes when the check passes on the revised draft,
 * with no vote. A model finding closes only when its reviewer lists it as resolved. The loop stops when nothing is open
 * or at the round limit; open findings are then returned for the person.
 *
 * Every member call goes through the run journal (journal.ts), so a resumed run reads completed turns from the saved
 * step cache instead of calling the model or running tools again. A checkpoint and the canonical deliverable are saved
 * as the run goes and at the end.
 */
import { runChecks } from './checks';
import { checkDraftClaims, type SourcePassage } from '../writing/claimCheck';
import { buildTeamDeliverable } from './deliverable';
import { createRunJournal, type RunJournal } from './journal';
import { parseJsonObject, TeamReplyError } from './jsonReply';
import type { CheckHit, Finding, MemberCall, Team, TeamMember, TeamPhase, TeamRunResult, TranscriptEntry } from './types';

export { TeamReplyError };

export interface RunTeamInput {
  team: Team;
  task: string;
  call: MemberCall;
  /** Names of the documents in the project, for the required-documents check. */
  documents?: string[];
  /** The passages a draft's claims are checked against. Unset = no claim check. */
  sources?: (draft: string) => Promise<SourcePassage[]>;
  /** Saved steps and live checkpoint sink. A new empty journal is made when unset. */
  journal?: RunJournal;
  /** True when the person pressed pause or stop. The run stops before the next member call. */
  isAborted?: () => boolean;
}

/** Thrown inside the loop when the run was paused, so the catch can return a paused result. */
class TeamPaused extends Error {}

/** A claim in the draft that the project's passages contradict. Unclear claims (no passage speaks of them) are not flagged. */
async function claimHits(draft: string, sources: RunTeamInput['sources']): Promise<CheckHit[]> {
  if (!sources) return [];
  const claims = checkDraftClaims(draft, await sources(draft));
  return claims
    .filter((c) => c.status === 'unsupported')
    .map((c) => ({ checkId: 'claims', key: `claim:${c.claim}`, passage: c.claim, issue: `Contradicted by ${c.source}: "${c.quote}"` }));
}

interface ReviewVerdict { resolved: string[]; findings: { passage: string; issue: string }[] }
interface ReviseVerdict { replies: { id: string; reply: string }[]; draft?: string }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** The JSON object in a model reply. A reply without one is an error, never a silent pass. */
export const parseJsonReply = (text: string): Record<string, unknown> => parseJsonObject(text);

export function parseReview(text: string): ReviewVerdict {
  const v = parseJsonReply(text);
  const findings = Array.isArray(v.findings) ? v.findings : [];
  return {
    resolved: strings(v.resolved),
    findings: findings
      .filter((f): f is { passage: string; issue: string } => !!f && typeof f === 'object' && typeof (f as Record<string, unknown>).passage === 'string' && typeof (f as Record<string, unknown>).issue === 'string')
      .map((f) => ({ passage: f.passage, issue: f.issue })),
  };
}

export function parseRevise(text: string): ReviseVerdict {
  const v = parseJsonReply(text);
  const replies = Array.isArray(v.replies) ? v.replies : [];
  return {
    replies: replies
      .filter((r): r is { id: string; reply: string } => !!r && typeof r === 'object' && typeof (r as Record<string, unknown>).id === 'string' && typeof (r as Record<string, unknown>).reply === 'string')
      .map((r) => ({ id: r.id, reply: r.reply })),
    draft: typeof v.draft === 'string' ? v.draft : undefined,
  };
}

interface JsonAsk { callStep: (key: string, member: TeamMember, prompt: string) => Promise<string>; step: string; member: TeamMember; prompt: string }

/** Small models often answer in plain words first. They are asked once more for the JSON; a second miss is an error, never a silent pass. */
async function askForJson<T>({ callStep, step, member, prompt }: JsonAsk, parse: (reply: string) => T): Promise<T> {
  const first = await callStep(step, member, prompt);
  try {
    return parse(first);
  } catch (e) {
    if (!(e instanceof TeamReplyError)) throw e;
    return parse(await callStep(`${step}:again`, member, `${prompt}\n\nYour last reply was not JSON. Reply with the JSON object only, with nothing before or after it.`));
  }
}

const draftPrompt = (task: string): string => `Task:\n${task}\n\nWrite the message now. Reply with the message only.`;

function reviewPrompt(draft: string, openModel: Finding[]): string {
  const open = openModel.length ? openModel.map((f) => `${f.id} "${f.passage}": ${f.issue}`).join('\n') : 'none';
  return [
    'Review the draft below against the task. Reply with JSON only, in this shape:',
    '{"resolved": ["<id of an open finding the draft now fixes>"], "findings": [{"passage": "<exact sentence from the draft>", "issue": "<what is wrong and why>"}]}',
    'Report only real problems. Each finding must quote a passage from the draft.',
    '',
    `Open findings:\n${open}`,
    '',
    `Draft:\n${draft}`,
  ].join('\n');
}

function revisePrompt(draft: string, open: Finding[]): string {
  const list = open.map((f) => `${f.id} "${f.passage}" (${f.source === 'check' ? 'check' : 'reviewer'}): ${f.issue}`).join('\n');
  return [
    'These findings were raised on your draft. Reply to each one once, saying whether you fixed it or why not.',
    'Then give the full revised draft. Reply with JSON only, in this shape:',
    '{"replies": [{"id": "<finding id>", "reply": "<one or two sentences>"}], "draft": "<the full revised message>"}',
    '',
    `Findings:\n${list}`,
    '',
    `Draft:\n${draft}`,
  ].join('\n');
}

const CHECKS = { id: 'checks', name: 'Checks' };

/** Opens a finding for each new check hit and closes check findings whose check no longer fires. */
function syncChecks(sync: { hits: CheckHit[]; findings: Finding[]; round: number; newId: () => string }): void {
  const { hits, findings, round, newId } = sync;
  const hitKeys = new Set(hits.map((h) => h.key));
  for (const f of findings) {
    if (f.source === 'check' && f.status === 'open' && !hitKeys.has(f.key ?? '')) {
      f.status = 'closed';
      f.closedBy = 'check';
    }
  }
  for (const h of hits) {
    if (!findings.some((f) => f.source === 'check' && f.status === 'open' && f.key === h.key)) {
      findings.push({ id: newId(), key: h.key, passage: h.passage, issue: h.issue, source: 'check', status: 'open', round });
    }
  }
}

interface RunState {
  findings: Finding[];
  transcript: TranscriptEntry[];
  seq: number;
  draft: string;
  rounds: number;
  revisions: number;
  claimHits: CheckHit[];
}

/** Saves the deliverable and checkpoint, then builds the returned result. */
function finishReview(args: {
  state: RunState;
  journal: RunJournal;
  team: Team;
  input: { task: string; documents?: string[] };
  end: { status: TeamRunResult['status']; rounds: number; error?: string; paused?: boolean };
}): TeamRunResult {
  const { state, journal, team, input, end } = args;
  const { findings, transcript, draft } = state;
  const paused = end.paused === true;
  const deliverable = buildTeamDeliverable({
    teamName: team.name, task: input.task, mode: 'review', draft, status: end.status,
    findings, checks: team.checks, documents: input.documents, claimHits: state.claimHits,
    revision: 1 + state.revisions, reviewerUsed: team.members.length > 1,
  });
  const phase: TeamPhase = paused ? 'paused' : end.status === 'error' ? 'failed' : 'done';
  journal.setFindings(findings, end.rounds);
  if (end.error) journal.setError(end.error);
  journal.setDeliverable(deliverable);
  journal.setPhase(phase, { round: end.rounds, deliverable, ...(end.error ? { error: end.error } : {}) });
  return {
    status: end.status,
    rounds: end.rounds,
    transcript,
    findings,
    openFindings: findings.filter((f) => f.status === 'open'),
    ...(end.error ? { error: end.error } : {}),
    deliverable,
    receipts: journal.snapshot().receipts,
    phase,
    ...(paused ? { paused: true } : {}),
  };
}

/** Runs one review round. Returns 'clean' or 'continue', or throws TeamPaused/TeamReplyError. */
async function runReviewRound(ctx: {
  state: RunState; team: Team; documents: string[]; sources?: RunTeamInput['sources'];
  callStep: (key: string, member: TeamMember, prompt: string) => Promise<string>;
  newId: () => string; journal: RunJournal; round: number; lastRound: boolean;
  say: (line: { round: number; speaker: { id: string; name: string }; kind: TranscriptEntry['kind']; text: string }) => void;
}): Promise<'clean' | 'continue'> {
  const { state, team, documents, sources, callStep, newId, journal, round, lastRound, say } = ctx;
  const [author, ...reviewers] = team.members;
  const reviewer = reviewers[(round - 1) % reviewers.length];
  const hits = [...runChecks(team.checks, state.draft, documents), ...(await claimHits(state.draft, sources))];
  state.claimHits = hits.filter((h) => h.checkId === 'claims');
  syncChecks({ hits, findings: state.findings, round, newId });
  journal.setFindings(state.findings, round);
  if (hits.length > 0) say({ round, speaker: CHECKS, kind: 'checks', text: `${hits.length} check ${hits.length === 1 ? 'finding' : 'findings'} on the draft.` });

  const openModel = state.findings.filter((f) => f.status === 'open' && f.source === 'model');
  const verdict = await askForJson({ callStep, step: `review:${round}`, member: reviewer, prompt: reviewPrompt(state.draft, openModel) }, parseReview);
  for (const id of verdict.resolved) {
    const f = openModel.find((x) => x.id === id);
    if (f) { f.status = 'closed'; f.closedBy = 'reviewer'; }
  }
  for (const n of verdict.findings) {
    if (state.findings.some((f) => f.status === 'open' && f.source === 'model' && f.passage === n.passage && f.issue === n.issue)) continue;
    state.findings.push({ id: newId(), passage: n.passage, issue: n.issue, source: 'model', status: 'open', round });
  }
  const summary = verdict.findings.length ? verdict.findings.map((n) => `"${n.passage}": ${n.issue}`).join('\n') : 'No new findings.';
  say({ round, speaker: reviewer, kind: 'review', text: summary });
  journal.setFindings(state.findings, round);
  if (state.findings.every((f) => f.status !== 'open')) return 'clean';
  if (lastRound) return 'continue';

  const revise = await askForJson({ callStep, step: `revise:${round}`, member: author, prompt: revisePrompt(state.draft, state.findings.filter((f) => f.status === 'open')) }, parseRevise);
  for (const r of revise.replies) {
    const f = state.findings.find((x) => x.id === r.id);
    if (f) say({ round, speaker: author, kind: 'reply', text: `Re "${f.passage}": ${r.reply}` });
  }
  const next = revise.draft?.trim();
  if (next && next !== state.draft) {
    state.draft = next;
    state.revisions += 1;
    say({ round, speaker: author, kind: 'revision', text: state.draft });
  }
  return 'continue';
}

export async function runTeam(input: RunTeamInput): Promise<TeamRunResult> {
  const { team, task, call, documents = [], sources } = input;
  const journal = input.journal ?? createRunJournal();
  const isAborted = input.isAborted ?? (() => false);
  const [author, ...reviewers] = team.members;
  const state: RunState = { findings: [], transcript: [], seq: 0, draft: '', rounds: 0, revisions: 0, claimHits: [] };
  const newId = (): string => `f${++state.seq}`;
  const say = (line: { round: number; speaker: { id: string; name: string }; kind: TranscriptEntry['kind']; text: string }): void => {
    const entry: TranscriptEntry = { id: `t${state.transcript.length + 1}`, round: line.round, speakerId: line.speaker.id, speakerName: line.speaker.name, kind: line.kind, text: line.text };
    state.transcript.push(entry);
    journal.addEntry(entry);
  };
  const callStep = async (key: string, member: TeamMember, prompt: string): Promise<string> => {
    if (isAborted()) throw new TeamPaused();
    journal.setActive({ memberId: member.id, tool: key === 'draft' ? 'draft' : key.split(':')[0] });
    const out = await journal.run(key, () => call(member, prompt));
    journal.setActive({ memberId: member.id, tool: null });
    return out;
  };
  const end = (status: TeamRunResult['status'], rounds: number, extra: { error?: string; paused?: boolean } = {}): TeamRunResult =>
    finishReview({ state, journal, team, input: { task, documents }, end: { status, rounds, ...extra } });

  if (!author || reviewers.length === 0) return end('error', 0, { error: 'A team needs at least two members.' });
  const limit = Math.max(1, Math.floor(team.roundLimit));
  try {
    journal.setPhase('thinking', { round: 0 });
    state.draft = (await callStep('draft', author, draftPrompt(task))).trim();
    say({ round: 0, speaker: author, kind: 'draft', text: state.draft });
    for (let round = 1; round <= limit; round++) {
      if (isAborted()) return end('open', round - 1, { paused: true });
      const verdict = await runReviewRound({ state, team, documents, sources, callStep, newId, journal, round, lastRound: round === limit, say });
      state.rounds = round;
      if (verdict === 'clean') return end('clean', round);
      if (round === limit) break;
      if (isAborted()) return end('open', round, { paused: true });
    }
    return end('open', limit, isAborted() ? { paused: true } : {});
  } catch (e) {
    if (e instanceof TeamPaused || isAborted()) return end('open', state.rounds, { paused: true });
    return end('error', state.rounds, { error: e instanceof Error ? e.message : String(e) });
  }
}
