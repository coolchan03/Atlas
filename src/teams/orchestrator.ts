/**
 * The round loop. The first member writes, the others review in turn, checks run before each review, and the author
 * answers every open finding. A finding from a check closes when the check passes on the revised draft, with no vote.
 * A model finding closes only when its reviewer lists it as resolved. The loop stops when nothing is open or at the
 * round limit; open findings are then returned for the person.
 */
import { runChecks } from './checks';
import { checkDraftClaims, type SourcePassage } from '../writing/claimCheck';
import type { CheckHit, Finding, MemberCall, Team, TeamMember, TeamRunResult, TranscriptEntry } from './types';

export interface RunTeamInput {
  team: Team;
  task: string;
  call: MemberCall;
  /** Names of the documents in the project, for the required-documents check. */
  documents?: string[];
  /** The passages a draft's claims are checked against. Unset = no claim check. */
  sources?: (draft: string) => Promise<SourcePassage[]>;
}

/** A claim in the draft that the project's passages contradict. Unclear claims (no passage speaks of them) are not flagged. */
async function claimHits(draft: string, sources: RunTeamInput['sources']): Promise<CheckHit[]> {
  if (!sources) return [];
  const claims = checkDraftClaims(draft, await sources(draft));
  return claims
    .filter((c) => c.status === 'unsupported')
    .map((c) => ({ checkId: 'claims', key: `claim:${c.claim}`, passage: c.claim, issue: `Contradicted by ${c.source}: "${c.quote}"` }));
}

export class TeamReplyError extends Error {}

interface ReviewVerdict { resolved: string[]; findings: { passage: string; issue: string }[] }
interface ReviseVerdict { replies: { id: string; reply: string }[]; draft?: string }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** The JSON object in a model reply. A reply without one is an error, never a silent pass. */
export function parseJsonReply(text: string): Record<string, unknown> {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new TeamReplyError('A reply had no JSON object.');
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TeamReplyError('A reply was not a JSON object.');
    return parsed as Record<string, unknown>;
  } catch (e) {
    if (e instanceof TeamReplyError) throw e;
    throw new TeamReplyError('A reply was not valid JSON.');
  }
}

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

export async function runTeam({ team, task, call, documents = [], sources }: RunTeamInput): Promise<TeamRunResult> {
  const [author, ...reviewers] = team.members as TeamMember[];
  const findings: Finding[] = [];
  const transcript: TranscriptEntry[] = [];
  let seq = 0;
  const newId = (): string => `f${++seq}`;
  const open = (): Finding[] => findings.filter((f) => f.status === 'open');
  const say = (line: { round: number; speaker: { id: string; name: string }; kind: TranscriptEntry['kind']; text: string }): void => {
    const { round, speaker, kind, text } = line;
    transcript.push({ id: `t${transcript.length + 1}`, round, speakerId: speaker.id, speakerName: speaker.name, kind, text });
  };
  const result = (status: TeamRunResult['status'], rounds: number, error?: string): TeamRunResult => ({
    status, rounds, transcript, findings, openFindings: open(), ...(error ? { error } : {}),
  });

  if (!author || reviewers.length === 0) return result('error', 0, 'A team needs at least two members.');
  const limit = Math.max(1, Math.floor(team.roundLimit));

  try {
    let draft = (await call(author, draftPrompt(task))).trim();
    say({ round: 0, speaker: author, kind: 'draft', text: draft });

    for (let round = 1; round <= limit; round++) {
      // 1. Deterministic checks first, then the claim check on this message. No model vote closes a check finding.
      const hits = [...runChecks(team.checks, draft, documents), ...(await claimHits(draft, sources))];
      syncChecks({ hits, findings, round, newId });
      if (hits.length > 0) say({ round, speaker: CHECKS, kind: 'checks', text: `${hits.length} check ${hits.length === 1 ? 'finding' : 'findings'} on the draft.` });

      // 2. One reviewer per round, in turn. It confirms model findings it sees resolved, and raises new ones.
      const reviewer = reviewers[(round - 1) % reviewers.length];
      const openModel = open().filter((f) => f.source === 'model');
      const verdict = parseReview(await call(reviewer, reviewPrompt(draft, openModel)));
      for (const id of verdict.resolved) {
        const f = openModel.find((x) => x.id === id);
        if (f) { f.status = 'closed'; f.closedBy = 'reviewer'; }
      }
      for (const n of verdict.findings) {
        if (open().some((f) => f.source === 'model' && f.passage === n.passage && f.issue === n.issue)) continue;
        findings.push({ id: newId(), passage: n.passage, issue: n.issue, source: 'model', status: 'open', round });
      }
      const summary = verdict.findings.length
        ? verdict.findings.map((n) => `"${n.passage}": ${n.issue}`).join('\n')
        : 'No new findings.';
      say({ round, speaker: reviewer, kind: 'review', text: summary });

      if (open().length === 0) return result('clean', round);
      if (round === limit) break;

      // 3. The author answers every open finding, then revises the draft.
      const revise = parseRevise(await call(author, revisePrompt(draft, open())));
      for (const r of revise.replies) {
        const f = findings.find((x) => x.id === r.id);
        if (f) say({ round, speaker: author, kind: 'reply', text: `Re "${f.passage}": ${r.reply}` });
      }
      const next = revise.draft?.trim();
      if (next && next !== draft) {
        draft = next;
        say({ round, speaker: author, kind: 'revision', text: draft });
      }
    }
    return result('open', limit);
  } catch (e) {
    return result('error', transcript.length ? transcript[transcript.length - 1].round : 0, e instanceof Error ? e.message : String(e));
  }
}
