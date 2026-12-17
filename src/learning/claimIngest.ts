import { citedNumbers, type EvidenceSource } from './evidenceGate';
import { checkSupport, claimSentences, closestPassage, compareClaim } from './claimText';
import type { LearningKnowledgeDb } from './knowledgeDb';
import { overrulesBy, type SourceProfile } from '../standards/profiles';
import type { AuthoritySource } from '../standards/authority';
import { guideOverrules, readGuide } from '../standards/guide';

export interface IngestInput {
  /** Limits duplicate/conflict checks to reports belonging to this learning subject/project. */
  subjectId?: string;
  topic: string;
  question: string;
  reportId: string;
  reportText: string;
  sources: EvidenceSource[];
  /** What the judge step decided about the whole report: a disputed report makes every new claim disputed. */
  reportStatus: 'candidate' | 'disputed';
  reportNote: string;
  /** The report answers a question made to settle a conflict: its claims are compared and stored, but never become new conflicts (that would be a loop). */
  settling?: boolean;
  /** The subject's source profile: which kind of source outranks which. Without one the tax rules apply, as before. */
  profile?: SourceProfile | 'federal-tax' | null;
  /** The person's words on how to use each document (standards/guide.ts): a document they call the newest wins over the others. */
  guide?: string;
}

export interface IngestSummary {
  added: number;
  /** Already known: the new source was added to the existing claim instead of storing it twice. */
  duplicates: number;
  /** Conflicts with a known claim: both are marked disputed and the pair is recorded. */
  contradictions: number;
  /** The cited passage does not contain what the claim states. */
  unsupported: number;
  /** Overruled an older claim from the textbooks because a standard-setter's own page says otherwise. */
  updates: number;
}

const withoutMarkers = (text: string) => text.replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Stores the claims of one report the way the learning cycle needs them: each claim checked against the passage it cites,
 * compared with what is already known, and saved as a new claim, an extra source for a known claim, or a recorded conflict.
 * Nothing here can mark a claim verified.
 */
type Match = { relation: string; matchId?: string; reason?: string };
/** What a new claim does to the ledger beside it: it replaces an older claim (an update), or it disputes it (a contradiction). */
/** Does the claim from `newer` sources replace the one from `older`? The person's guide (a document they call the newest) decides first, then the profile's ranking. */
function winsOver(input: IngestInput, newer: AuthoritySource[], older: AuthoritySource[]): boolean {
  const named = guideOverrules(readGuide(input.guide, [...newer, ...older].map((s) => s.title ?? '').filter(Boolean)), newer, older);
  return named ?? overrulesBy(input.profile, newer, older);
}

function recordOutcome(db: LearningKnowledgeDb, summary: IngestSummary, { id, match, updates }: { id: string; match: Match; updates: boolean }): void {
  if (updates && match.matchId) {
    db.supersedeClaim(match.matchId, id, match.reason ?? 'A newer official source says otherwise');
    summary.updates += 1;
  } else if (match.relation === 'contradicts' && match.matchId) {
    db.recordContradiction(id, match.matchId, match.reason ?? 'Conflicts with a known claim');
    db.flagDisputed(match.matchId, match.reason ?? 'Conflicts with a newer claim');
    summary.contradictions += 1;
  }
}

export function ingestClaims(db: LearningKnowledgeDb, input: IngestInput): IngestSummary {
  const summary: IngestSummary = { added: 0, duplicates: 0, contradictions: 0, unsupported: 0, updates: 0 };
  // The known claims are read once for the whole report (and kept up to date below), not once per sentence: with thousands of claims that read and its comparison were the slow part.
  // Newest claims, plus every older claim that shares a distinctive word with this report, so an old conflict is not missed.
  const byId = new Map([
    ...db.knownClaims(input.topic, 300, input.subjectId),
    ...db.knownClaimsSharing(input.topic, input.reportText, input.subjectId === undefined ? 2000 : { limit: 2000, subjectId: input.subjectId }),
  ].map((k) => [k.id, k]));
  let known = [...byId.values()];
  claimSentences(input.reportText).forEach((sentence, index) => {
    const id = `${input.reportId}:claim:${index + 1}`;
    const claim = withoutMarkers(sentence);
    const cited = citedNumbers(sentence);
    const citedSources = input.sources.filter((s) => cited.includes(s.n));
    const support = checkSupport(claim, citedSources.map((s) => s.passage ?? ''));
    const found = compareClaim(claim, known);
    const match = input.settling && found.relation === 'contradicts' ? { relation: 'new' as const } : found;

    if (match.relation === 'duplicate' && match.matchId) {
      citedSources.forEach((s) => db.addSupport(match.matchId!, { ...s, reportId: input.reportId }));
      summary.duplicates += 1;
      return;
    }
    let status = input.reportStatus;
    let note = input.reportNote;
    if (support.supported === false) {
      status = 'disputed';
      note = `The cited passage does not contain ${support.missingNumbers.length ? support.missingNumbers.join(', ') : 'enough of this claim'}. ${note}`.trim();
      summary.unsupported += 1;
    }
    // A higher source (under the subject's profile; by default a standard-setter's own page over textbooks and notes) overrules an older claim: that is an update, not a disagreement.
    const updates = match.relation === 'contradicts' && !!match.matchId && support.supported !== false && winsOver(input, citedSources, db.getClaimSources(match.matchId));
    if (match.relation === 'contradicts' && !updates) {
      status = 'disputed';
      note = `${match.reason}. ${note}`.trim();
    }
    if (updates) note = `Updates an older claim from the textbooks: ${match.reason}. ${note}`.trim();
    const context = cited.length ? undefined : closestPassage(claim, input.sources);
    db.saveCandidate({
      id, topic: input.topic, question: input.question, claimText: claim, reportId: input.reportId, status,
      uncertainty: note.slice(0, 600), sources: input.sources, citedNumbers: cited, contextNumbers: context ? [context] : [],
    });
    summary.added += 1;
    recordOutcome(db, summary, { id, match, updates });
    if (updates && match.matchId) known = known.filter((k) => k.id !== match.matchId); // an overruled claim is no longer compared against
    known = [...known, { id, text: claim } as (typeof known)[number]];
  });
  return summary;
}
