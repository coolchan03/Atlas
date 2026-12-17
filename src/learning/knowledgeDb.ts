/**
 * Atlas's non-destructive claim/evidence ledger.
 * Independent from rag.db and atlas-learning AsyncStorage. Nothing here updates
 * model weights or the existing project documents, lesson files or reports.
 */
import type { ClaimStatus, EvidenceSource } from './evidenceGate';
import { claimSentences } from './claimText';

declare const require: (id: string) => any;

type Params = Array<string | number | null>;
export interface SqlAdapter {
  executeSync(sql: string, params?: Params): { rows?: unknown[]; insertId?: number };
}

const KNOWLEDGE_DB_NAME = 'atlas_learning_knowledge.db';
/** Legacy/global learning remains available to the built-in General subject after migration. */
export const LEARNING_GLOBAL_SUBJECT_ID = '__no-agent__';
/** 2 adds contradictions, mastery and exam items. 3 adds the playbook. 4 scopes procedural memory by learning subject. */
export const KNOWLEDGE_SCHEMA_VERSION = 4;

export const KNOWLEDGE_DDL = [
  `CREATE TABLE IF NOT EXISTS atlas_sources (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, url TEXT,
    source_type TEXT NOT NULL, authority TEXT NOT NULL DEFAULT 'unknown',
    publication_date TEXT, retrieved_at TEXT NOT NULL, version_hash TEXT,
    effective_from TEXT, effective_to TEXT, tax_year INTEGER,
    schema_version INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS atlas_claims (
    id TEXT PRIMARY KEY, topic TEXT NOT NULL, question TEXT NOT NULL,
    claim_text TEXT NOT NULL, report_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('candidate','verified','disputed','superseded','rejected')),
    uncertainty TEXT, confidence REAL, created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL, schema_version INTEGER NOT NULL DEFAULT 1)`,
  `CREATE INDEX IF NOT EXISTS idx_atlas_claims_status ON atlas_claims(status, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_atlas_claims_report ON atlas_claims(report_id)`,
  `CREATE TABLE IF NOT EXISTS atlas_evidence (
    id TEXT PRIMARY KEY, claim_id TEXT NOT NULL, source_id TEXT NOT NULL,
    citation_number INTEGER NOT NULL, passage TEXT, locator TEXT,
    stance TEXT NOT NULL DEFAULT 'cited' CHECK(stance IN ('cited','supporting','contradicting','context')),
    retrieved_at TEXT NOT NULL, FOREIGN KEY(claim_id) REFERENCES atlas_claims(id),
    FOREIGN KEY(source_id) REFERENCES atlas_sources(id))`,
  `CREATE INDEX IF NOT EXISTS idx_atlas_evidence_claim ON atlas_evidence(claim_id)`,
  `CREATE TABLE IF NOT EXISTS atlas_claim_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT, claim_id TEXT NOT NULL,
    old_status TEXT NOT NULL, new_status TEXT NOT NULL,
    actor TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL,
    FOREIGN KEY(claim_id) REFERENCES atlas_claims(id))`,
  `CREATE TABLE IF NOT EXISTS atlas_report_archive (
    id TEXT PRIMARY KEY, subject_id TEXT NOT NULL, question TEXT NOT NULL,
    report_text TEXT NOT NULL, source_text TEXT NOT NULL,
    source_list_json TEXT NOT NULL, original_timestamp INTEGER NOT NULL,
    judge_status TEXT NOT NULL, judge_score REAL, judge_reason TEXT,
    archived_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS atlas_experience (
    id TEXT PRIMARY KEY, topic TEXT NOT NULL, attempt TEXT NOT NULL,
    outcome TEXT NOT NULL, correction TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS atlas_procedures (
    id TEXT PRIMARY KEY, topic TEXT NOT NULL, method TEXT NOT NULL,
    verification_status TEXT NOT NULL, provenance TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS atlas_exam_results (
    id TEXT PRIMARY KEY, benchmark_version TEXT NOT NULL,
    mode TEXT NOT NULL, metrics_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS atlas_contradictions (
    id TEXT PRIMARY KEY, claim_a TEXT NOT NULL, claim_b TEXT NOT NULL, reason TEXT NOT NULL,
    detected_at TEXT NOT NULL, resolved_at TEXT, resolution TEXT,
    FOREIGN KEY(claim_a) REFERENCES atlas_claims(id), FOREIGN KEY(claim_b) REFERENCES atlas_claims(id))`,
  `CREATE TABLE IF NOT EXISTS atlas_mastery (
    concept_id TEXT PRIMARY KEY, subject_id TEXT NOT NULL, topic TEXT NOT NULL, question TEXT NOT NULL,
    strength REAL NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
    last_at TEXT, next_review TEXT NOT NULL, last_outcome TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_atlas_mastery_due ON atlas_mastery(subject_id, next_review)`,
  `CREATE TABLE IF NOT EXISTS atlas_exam_items (
    id TEXT PRIMARY KEY, subject_id TEXT NOT NULL, topic TEXT NOT NULL, question TEXT NOT NULL,
    expected_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  // Lessons the learner reads before each report, scored by outcomes (see playbook.ts). Plain text: any model can read them.
  `CREATE TABLE IF NOT EXISTS atlas_playbook (
    id TEXT PRIMARY KEY, topic TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
    helpful INTEGER NOT NULL DEFAULT 0, harmful INTEGER NOT NULL DEFAULT 0, uses INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active', source TEXT NOT NULL, author_model TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_used_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_atlas_playbook_topic ON atlas_playbook(topic, status)`,
];

export interface ReliabilityClaim {
  id: string; question: string; claim: string; topic: string; status: ClaimStatus;
  agentId: string | null; citations: number; sourcePassages: number; updatedAt: string;
}
/** What a subject gained since the person last looked. */
export interface SubjectDigest {
  reports: { pass: number; fail: number; waiting: number };
  facts: Record<string, number>;
  replaced: number;
  open: number;
  newest: string[];
  sources: string[];
}

export interface ReliabilitySnapshot {
  counts: Record<ClaimStatus, number>;
  recent: ReliabilityClaim[];
}

const safeJson = (text: unknown): EvidenceSource[] => { try { const v = JSON.parse(String(text)); return Array.isArray(v) ? v : []; } catch { return []; } };

export interface StoredReport {
  id: string; q: string; text: string; sources: string; at: number;
  sourceList?: EvidenceSource[];
  status: 'waiting' | 'pass' | 'fail';
  score?: number; why?: string;
}

export interface OpenContradiction { id: string; reason: string; a: { id: string; text: string }; b: { id: string; text: string } }

export interface CandidateClaim {
  id: string;
  topic: string;
  question: string;
  claimText: string;
  reportId: string;
  status: Extract<ClaimStatus, 'candidate' | 'disputed'>;
  uncertainty: string;
  sources: EvidenceSource[];
  citedNumbers: number[];
  /** Sources the claim does not cite but that share its words: kept as context for a reviewer, never as support. */
  contextNumbers?: number[];
}

const isoNow = (): string => new Date().toISOString();
const nonblank = (s: string, label: string): string => {
  if (!s || !s.trim()) throw new Error(`${label} is required`);
  return s.trim();
};

export class LearningKnowledgeDb {
  private db: SqlAdapter | null = null;
  constructor(private readonly openDb: () => SqlAdapter) {}

  ensureReady(): void {
    if (this.db) return;
    const db = this.openDb();
    const versionRows = db.executeSync('PRAGMA user_version').rows ?? [];
    const version = Number((versionRows[0] as {user_version?: number} | undefined)?.user_version ?? 0);
    if (version > KNOWLEDGE_SCHEMA_VERSION) throw new Error('Knowledge database is newer than this app; refusing to downgrade');
    db.executeSync('PRAGMA foreign_keys = ON');
    db.executeSync('PRAGMA secure_delete = ON');
    // All changes are additive. Do not drop or replace existing tables.
    db.executeSync('BEGIN');
    try {
      for (const ddl of KNOWLEDGE_DDL) db.executeSync(ddl);
      // Old procedural rows were shared globally, so preserve that behavior without assigning them to a project by topic.
      if (version < 4) {
        for (const table of ['atlas_experience', 'atlas_procedures', 'atlas_playbook']) {
          db.executeSync(`ALTER TABLE ${table} ADD COLUMN subject_id TEXT NOT NULL DEFAULT '${LEARNING_GLOBAL_SUBJECT_ID}'`);
        }
      }
      db.executeSync('CREATE INDEX IF NOT EXISTS idx_atlas_experience_subject_topic ON atlas_experience(subject_id, topic, created_at)');
      db.executeSync('CREATE INDEX IF NOT EXISTS idx_atlas_procedures_subject_topic ON atlas_procedures(subject_id, topic, created_at)');
      db.executeSync('CREATE INDEX IF NOT EXISTS idx_atlas_playbook_subject_topic ON atlas_playbook(subject_id, topic, status)');
      db.executeSync(`PRAGMA user_version = ${KNOWLEDGE_SCHEMA_VERSION}`);
      db.executeSync('COMMIT');
    } catch (error) { db.executeSync('ROLLBACK'); throw error; }
    this.db = db;
  }

  /** Runs one statement. The mastery and exam stores are built on this, so the schema lives in one place. */
  sql(sql: string, params: Params = []): { rows?: unknown[]; insertId?: number } {
    this.ensureReady();
    return this.db!.executeSync(sql, params);
  }

  archiveReport(subjectId: string, r: StoredReport): void {
    nonblank(subjectId, 'subjectId');
    nonblank(r.id, 'report id');
    // INSERT OR IGNORE preserves the earliest original report verbatim.
    this.sql(`INSERT OR IGNORE INTO atlas_report_archive
      (id, subject_id, question, report_text, source_text, source_list_json,
       original_timestamp, judge_status, judge_score, judge_reason, archived_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [
      r.id, subjectId, r.q, r.text, r.sources, JSON.stringify(r.sourceList ?? []),
      r.at, r.status, r.score ?? null, r.why ?? null, isoNow(),
    ]);
  }

  /** Records the judge's ruling on an archived report (the report's own words are never changed). */
  setArchivedVerdict(id: string, v: { status: string; score?: number; why?: string }): void {
    this.sql('UPDATE atlas_report_archive SET judge_status = ?, judge_score = ?, judge_reason = ? WHERE id = ?', [v.status, v.score ?? null, v.why ?? null, id]);
  }

  /** How many reports a subject has written (all of them, not only the ones the screen keeps). */
  reportCount(subjectId: string): number {
    return Number(((this.sql('SELECT COUNT(*) AS n FROM atlas_report_archive WHERE subject_id = ?', [subjectId]).rows ?? [])[0] as { n?: number } | undefined)?.n) || 0;
  }

  /** What a subject gained since a moment (milliseconds): reports and how they were judged, new facts by status, facts an official source replaced, the newest facts, the sources used most, and the disagreements still open. */
  digestSince(subjectId: string, since: number): SubjectDigest {
    const iso = new Date(since).toISOString();
    const rows = (q: string, params: Array<string | number>): Array<Record<string, any>> => (this.sql(q, params).rows ?? []) as Array<Record<string, any>>;
    const reports = { pass: 0, fail: 0, waiting: 0 };
    for (const r of rows('SELECT judge_status AS s, COUNT(*) AS n FROM atlas_report_archive WHERE subject_id = ? AND original_timestamp > ? GROUP BY judge_status', [subjectId, since])) {
      reports[(['pass', 'fail'].includes(String(r.s)) ? String(r.s) : 'waiting') as keyof typeof reports] += Number(r.n) || 0;
    }
    const facts: Record<string, number> = {};
    for (const r of rows('SELECT c.status AS s, COUNT(*) AS n FROM atlas_claims c JOIN atlas_report_archive a ON a.id = c.report_id WHERE a.subject_id = ? AND c.created_at > ? GROUP BY c.status', [subjectId, iso])) facts[String(r.s)] = Number(r.n) || 0;
    const num = (q: string, params: Array<string | number>): number => Number(rows(q, params)[0]?.n) || 0;
    const replaced = num("SELECT COUNT(*) AS n FROM atlas_claim_history h JOIN atlas_claims c ON c.id = h.claim_id JOIN atlas_report_archive a ON a.id = c.report_id WHERE a.subject_id = ? AND h.new_status = 'superseded' AND h.at > ?", [subjectId, iso]);
    const open = num("SELECT COUNT(*) AS n FROM atlas_claims c JOIN atlas_report_archive a ON a.id = c.report_id WHERE a.subject_id = ? AND c.status = 'disputed'", [subjectId]);
    const newest = rows("SELECT c.claim_text AS t FROM atlas_claims c JOIN atlas_report_archive a ON a.id = c.report_id WHERE a.subject_id = ? AND c.created_at > ? AND c.status IN ('verified','candidate') ORDER BY c.created_at DESC LIMIT 5", [subjectId, iso]).map((r) => String(r.t));
    const sources = rows('SELECT s.title AS t, COUNT(*) AS n FROM atlas_evidence e JOIN atlas_sources s ON s.id = e.source_id JOIN atlas_claims c ON c.id = e.claim_id JOIN atlas_report_archive a ON a.id = c.report_id WHERE a.subject_id = ? AND c.created_at > ? GROUP BY s.title ORDER BY n DESC LIMIT 5', [subjectId, iso]).map((r) => String(r.t));
    return { reports, facts, replaced, open, newest, sources };
  }

  /** One page of a subject's reports, newest first, for exporting thousands of them without holding them all at once. */
  reportPage(subjectId: string, limit: number, offset: number): StoredReport[] {
    return (this.sql(`SELECT id, question, report_text, source_text, source_list_json, original_timestamp, judge_status, judge_score, judge_reason
      FROM atlas_report_archive WHERE subject_id = ? ORDER BY original_timestamp DESC, id LIMIT ? OFFSET ?`, [subjectId, limit, offset]).rows ?? []).map((r: any) => ({
      id: String(r.id), q: String(r.question), text: String(r.report_text), sources: String(r.source_text), sourceList: safeJson(r.source_list_json),
      at: Number(r.original_timestamp), status: (['pass', 'fail'].includes(String(r.judge_status)) ? String(r.judge_status) : 'waiting') as StoredReport['status'], score: r.judge_score ?? undefined, why: r.judge_reason ?? undefined,
    }));
  }

  saveCandidate(c: CandidateClaim): void {
    nonblank(c.id, 'claim id');
    nonblank(c.topic, 'topic');
    nonblank(c.question, 'question');
    nonblank(c.reportId, 'report id');
    nonblank(c.claimText, 'claim');
    if (c.status !== 'candidate' && c.status !== 'disputed') throw new Error('Automatically saved claims cannot be verified');
    this.ensureReady();
    const db = this.db!;
    const now = isoNow();
    db.executeSync('BEGIN');
    try {
      db.executeSync(`INSERT OR IGNORE INTO atlas_claims
        (id, topic, question, claim_text, report_id, status, uncertainty, confidence, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, [c.id, c.topic, c.question, c.claimText, c.reportId, c.status, c.uncertainty, null, now, now]);
      const stances = new Map<number, 'cited' | 'context'>();
      (c.contextNumbers ?? []).forEach((n) => stances.set(n, 'context'));
      c.citedNumbers.forEach((n) => stances.set(n, 'cited'));
      for (const [n, stance] of stances) {
        const source = c.sources.find((s) => s.n === n);
        if (!source) continue;
        // A report-local key is safer than incorrectly conflating same-title documents.
        const sourceId = source.sourceId || `${c.reportId}:source:${n}`;
        db.executeSync(`INSERT OR IGNORE INTO atlas_sources
          (id,kind,title,url,source_type,authority,publication_date,retrieved_at,
           version_hash,effective_from,effective_to,tax_year)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [
          sourceId, source.kind, source.title, source.url ?? null,
          source.kind, 'unassessed', source.publicationDate ?? null,
          source.retrievedAt ?? now, null, source.effectiveFrom ?? null,
          source.effectiveTo ?? null, source.taxYear ?? null,
        ]);
        db.executeSync(`INSERT OR IGNORE INTO atlas_evidence
          (id,claim_id,source_id,citation_number,passage,locator,stance,retrieved_at)
          VALUES (?,?,?,?,?,?,?,?)`, [
          `${c.id}:source:${n}`, c.id, sourceId, n, source.passage ?? null,
          source.locator ?? null, stance, source.retrievedAt ?? now,
        ]);
      }
      db.executeSync('COMMIT');
    } catch (error) { db.executeSync('ROLLBACK'); throw error; }
  }

  /** Claims already known on a topic, newest first, for comparing a new claim against. Rejected and superseded ones are skipped. */
  knownClaims(topic: string, limit = 300, subjectId?: string): Array<{ id: string; text: string; status: ClaimStatus }> {
    // A scoped read includes only claims with a report archived under that subject. Legacy unscoped claims stay available to global views,
    // but their owner cannot be inferred safely, so they must not leak into a project.
    const scoped = subjectId !== undefined;
    const sql = `SELECT c.id, c.claim_text, c.status FROM atlas_claims c ${scoped ? 'JOIN atlas_report_archive r ON r.id = c.report_id' : ''}
      WHERE c.topic = ? AND c.status NOT IN ('rejected','superseded') ${scoped ? 'AND r.subject_id = ?' : ''} ORDER BY c.created_at DESC, c.rowid DESC LIMIT ?`;
    return (this.sql(sql, scoped ? [topic, subjectId as string, limit] : [topic, limit]).rows ?? [])
      .map((r) => ({ id: String((r as any).id), text: String((r as any).claim_text), status: (r as any).status as ClaimStatus }));
  }

  /**
   * Claims on the topic that share a distinctive word with the given text, however old. A new claim is compared with these too,
   * so an old conflict is still found when the topic has more recent claims than `knownClaims` reads. Bounded by `limit`.
   */
  knownClaimsSharing(topic: string, text: string, scope: number | { limit?: number; subjectId: string } = 2000): Array<{ id: string; text: string; status: ClaimStatus }> {
    const words = [...new Set(text.toLowerCase().match(/[a-z]{5,}/g) ?? [])].slice(0, 40);
    if (!words.length) return [];
    const limit = typeof scope === 'number' ? scope : scope.limit ?? 2000;
    const subjectId = typeof scope === 'number' ? undefined : scope.subjectId;
    const like = words.map(() => 'c.claim_text LIKE ?').join(' OR ');
    const scoped = subjectId !== undefined;
    const sql = `SELECT c.id, c.claim_text, c.status FROM atlas_claims c ${scoped ? 'JOIN atlas_report_archive r ON r.id = c.report_id' : ''}
      WHERE c.topic = ? AND c.status NOT IN ('rejected','superseded') ${scoped ? 'AND r.subject_id = ? AND ' : 'AND '}(${like}) ORDER BY c.created_at DESC, c.rowid DESC LIMIT ?`;
    return (this.sql(sql, scoped ? [topic, subjectId as string, ...words.map((w) => `%${w}%`), limit] : [topic, ...words.map((w) => `%${w}%`), limit]).rows ?? [])
      .map((r) => ({ id: String((r as any).id), text: String((r as any).claim_text), status: (r as any).status as ClaimStatus }));
  }

  /** A second source for a claim already stored: it strengthens the record without making a duplicate. */
  addSupport(claimId: string, source: EvidenceSource & { reportId: string }): void {
    const now = isoNow();
    const sourceId = source.sourceId || `${source.reportId}:source:${source.n}`;
    this.sql(`INSERT OR IGNORE INTO atlas_sources (id,kind,title,url,source_type,authority,publication_date,retrieved_at,version_hash,effective_from,effective_to,tax_year)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [sourceId, source.kind, source.title, source.url ?? null, source.kind, 'unassessed', source.publicationDate ?? null,
      source.retrievedAt ?? now, null, source.effectiveFrom ?? null, source.effectiveTo ?? null, source.taxYear ?? null]);
    this.sql(`INSERT OR IGNORE INTO atlas_evidence (id,claim_id,source_id,citation_number,passage,locator,stance,retrieved_at)
      VALUES (?,?,?,?,?,?,?,?)`, [`${claimId}:support:${sourceId}`, claimId, sourceId, source.n, source.passage ?? null, source.locator ?? null, 'supporting', source.retrievedAt ?? now]);
  }

  /** Moves a candidate or verified claim to disputed because the checks found a conflict. A person can still review it back. */
  flagDisputed(id: string, reason: string): void {
    const claim = this.getClaim(id);
    if (!claim || claim.status === 'disputed' || claim.status === 'rejected' || claim.status === 'superseded') return;
    const now = isoNow();
    this.sql('UPDATE atlas_claims SET status = ?, updated_at = ? WHERE id = ?', ['disputed', now, id]);
    this.sql('INSERT INTO atlas_claim_history (claim_id,old_status,new_status,actor,reason,at) VALUES (?,?,?,?,?,?)', [id, claim.status, 'disputed', 'consistency-check', reason, now]);
  }

  /** A claim that rests on older, unofficial sources is overruled by a newer official one: it is kept, marked superseded, and the reason is written to its history. */
  supersedeClaim(id: string, byId: string, reason: string): void {
    const claim = this.getClaim(id);
    if (!claim || claim.status === 'superseded' || claim.status === 'rejected') return;
    const now = isoNow();
    this.sql('UPDATE atlas_claims SET status = ?, updated_at = ? WHERE id = ?', ['superseded', now, id]);
    this.sql('INSERT INTO atlas_claim_history (claim_id,old_status,new_status,actor,reason,at) VALUES (?,?,?,?,?,?)', [id, claim.status, 'superseded', 'authority-check', `${reason} (overruled by claim ${byId})`, now]);
  }

  /**
   * How much a person has verified and how fast: claims verified on this device, over the time since the first claim was stored.
   * Only reviews by a person count; nothing the model says does.
   */
  verificationRate(now = new Date()): { verified: number; hours: number; perHour: number } {
    const verified = Number(((this.sql("SELECT COUNT(DISTINCT claim_id) AS n FROM atlas_claim_history WHERE new_status = 'verified' AND actor = 'device-owner-review'").rows ?? [])[0] as any)?.n) || 0;
    const first = ((this.sql('SELECT MIN(created_at) AS at FROM atlas_claims').rows ?? [])[0] as any)?.at;
    const hours = first ? Math.max(0, (now.getTime() - Date.parse(String(first))) / 3_600_000) : 0;
    return { verified, hours, perHour: hours >= 1 ? verified / hours : 0 };
  }

  /** What was learned for one question: its candidate and verified claims. */
  claimsForQuestion(question: string, subjectId?: string): string[] {
    const scoped = subjectId !== undefined;
    return (this.sql(`SELECT c.claim_text FROM atlas_claims c ${scoped ? 'JOIN atlas_report_archive r ON r.id = c.report_id' : ''}
      WHERE c.question = ? AND c.status IN ('candidate','verified') ${scoped ? 'AND r.subject_id = ?' : ''} ORDER BY c.created_at`, scoped ? [question, subjectId as string] : [question]).rows ?? [])
      .map((r) => String((r as any).claim_text));
  }

  /** Records that two claims conflict. The same pair is recorded once. */
  recordContradiction(a: string, b: string, reason: string): void {
    const [x, y] = [a, b].sort();
    this.sql('INSERT OR IGNORE INTO atlas_contradictions (id,claim_a,claim_b,reason,detected_at) VALUES (?,?,?,?,?)', [`${x}|${y}`, x, y, reason, isoNow()]);
  }

  /** Conflicts nobody has resolved yet, with both claims' text. `unasked` leaves out those a study question was already made for. */
  openContradictions(limit = 20, unasked = false, subjectId?: string): OpenContradiction[] {
    const scoped = subjectId !== undefined;
    return (this.sql(`SELECT k.id, k.reason, a.id AS a_id, a.claim_text AS a_text, b.id AS b_id, b.claim_text AS b_text
      FROM atlas_contradictions k JOIN atlas_claims a ON a.id = k.claim_a JOIN atlas_claims b ON b.id = k.claim_b
      ${scoped ? 'JOIN atlas_report_archive ar ON ar.id = a.report_id JOIN atlas_report_archive br ON br.id = b.report_id' : ''}
      WHERE k.resolved_at IS NULL ${unasked ? 'AND k.resolution IS NULL' : ''} ${scoped ? 'AND ar.subject_id = ? AND br.subject_id = ?' : ''} ORDER BY k.detected_at DESC LIMIT ?`, scoped ? [subjectId as string, subjectId as string, limit] : [limit]).rows ?? []).map((r: any) => ({
      id: String(r.id), reason: String(r.reason), a: { id: String(r.a_id), text: String(r.a_text) }, b: { id: String(r.b_id), text: String(r.b_text) },
    }));
  }

  /** A study question now exists for this conflict, so it is not turned into another one. It stays open until a person resolves it. */
  markContradictionAsked(id: string): void {
    this.sql("UPDATE atlas_contradictions SET resolution = 'study question made' WHERE id = ? AND resolution IS NULL", [id]);
  }

  resolveContradiction(id: string, resolution: string): void {
    this.sql('UPDATE atlas_contradictions SET resolved_at = ?, resolution = ? WHERE id = ?', [isoNow(), nonblank(resolution, 'resolution'), id]);
  }

  /**
   * Re-checks the conflicts nobody has resolved with a rule (`stillConflicts`) and closes the ones that no longer count: claims for
   * different years, or sentences only loosely alike, which the older check flagged by mistake. A claim that was only disputed
   * because of such a conflict goes back to unreviewed, and the change is written to its history. Returns the pairs closed.
   */
  dismissStaleContradictions(stillConflicts: (a: string, b: string) => boolean, subjectId?: string): Array<{ a: string; b: string }> {
    const closed: Array<{ a: string; b: string }> = [];
    const touched = new Set<string>();
    for (const c of this.openContradictions(5000, false, subjectId)) {
      if (stillConflicts(c.a.text, c.b.text)) continue;
      this.resolveContradiction(c.id, 'Not a conflict under the current rules: the claims are for different years, or only loosely alike.');
      closed.push({ a: c.a.text, b: c.b.text });
      touched.add(c.a.id); touched.add(c.b.id);
    }
    const now = isoNow();
    for (const id of touched) {
      const claim = this.getClaim(id);
      if (!claim || claim.status !== 'disputed') continue;
      const stillOpen = Number(((this.sql('SELECT COUNT(*) AS n FROM atlas_contradictions WHERE resolved_at IS NULL AND (claim_a = ? OR claim_b = ?)', [id, id]).rows ?? [])[0] as any)?.n) || 0;
      // A claim also disputed because its cited passage did not contain what it states stays disputed.
      if (stillOpen || /cited passage does not contain/i.test(String(claim.uncertainty ?? ''))) continue;
      this.sql('UPDATE atlas_claims SET status = ?, updated_at = ? WHERE id = ?', ['candidate', now, id]);
      this.sql('INSERT INTO atlas_claim_history (claim_id,old_status,new_status,actor,reason,at) VALUES (?,?,?,?,?,?)', [id, 'disputed', 'candidate', 'conflict-recheck', 'The conflict it was flagged for no longer counts (different years or loosely alike)', now]);
    }
    return closed;
  }

  getClaim(id: string): Record<string, any> | null {
    return (this.sql('SELECT * FROM atlas_claims WHERE id = ?', [id]).rows ?? [])[0] as Record<string, any> ?? null;
  }

  /** Status changes require a distinct, auditable decision. Models never call this automatically. */
  reviewClaim({ id, status, actor, reason }: { id: string; status: ClaimStatus; actor: string; reason: string }): void {
    const claim = this.getClaim(id);
    if (!claim) throw new Error('Claim not found');
    nonblank(actor, 'reviewer');
    nonblank(reason, 'review reason');
    if (status === 'verified') {
      const evidence = this.sql("SELECT * FROM atlas_evidence WHERE claim_id = ? AND passage IS NOT NULL AND trim(passage) != ''", [id]).rows ?? [];
      if (!evidence.length) throw new Error('Verified status requires a traceable source passage');
    }
    const now = isoNow();
    this.sql('BEGIN');
    try {
      this.sql('UPDATE atlas_claims SET status = ?, updated_at = ? WHERE id = ?', [status, now, id]);
      this.sql('INSERT INTO atlas_claim_history (claim_id,old_status,new_status,actor,reason,at) VALUES (?,?,?,?,?,?)', [id, claim.status, status, actor, reason, now]);
      this.sql('COMMIT');
    } catch (error) { this.sql('ROLLBACK'); throw error; }
  }

  /** Read-only counts and recent provenance for UI. A model judge's PASS is never verified. */
  getReliabilitySnapshot(subjectId?: string): ReliabilitySnapshot {
    const scoped = subjectId !== undefined;
    const counts: Record<ClaimStatus, number> = {
      candidate: 0, verified: 0, disputed: 0, superseded: 0, rejected: 0,
    };
    const countSql = `SELECT c.status, COUNT(*) AS total FROM atlas_claims c ${scoped ? 'JOIN atlas_report_archive r ON r.id = c.report_id' : ''}
      ${scoped ? 'WHERE r.subject_id = ?' : ''} GROUP BY c.status`;
    for (const row of this.sql(countSql, scoped ? [subjectId as string] : []).rows ?? []) {
      const item = row as { status: ClaimStatus; total: number };
      if (Object.prototype.hasOwnProperty.call(counts, item.status)) counts[item.status] = Number(item.total) || 0;
    }
    const recent = (this.sql(`SELECT c.id, c.question, c.claim_text, c.topic, c.status, c.updated_at,
      r.subject_id AS agent_id,
      (SELECT COUNT(*) FROM atlas_evidence e WHERE e.claim_id=c.id) AS citations,
      (SELECT COUNT(*) FROM atlas_evidence e WHERE e.claim_id=c.id AND
        e.passage IS NOT NULL AND trim(e.passage) != '') AS passage_count
      FROM atlas_claims c
      LEFT JOIN atlas_report_archive r ON r.id = c.report_id
      ${scoped ? 'WHERE r.subject_id = ?' : ''} ORDER BY c.updated_at DESC LIMIT 20`, scoped ? [subjectId as string] : []).rows ?? []) as Array<Record<string, any>>;
    return { counts, recent: recent.map((r) => ({
      id: String(r.id), question: String(r.question || ''), claim: String(r.claim_text || ''),
      topic: String(r.topic || ''), status: r.status as ClaimStatus,
      agentId: r.agent_id ? String(r.agent_id) : null,
      citations: Number(r.citations) || 0, sourcePassages: Number(r.passage_count) || 0,
      updatedAt: String(r.updated_at || ''),
    })) };
  }

  getClaimSources(id: string): Array<{ title: string; locator: string; passage: string; url: string; stance: string }> {
    return (this.sql(`SELECT s.title, e.locator, e.passage, s.url, e.stance FROM atlas_evidence e
      JOIN atlas_sources s ON s.id = e.source_id WHERE e.claim_id = ?
      ORDER BY e.citation_number ASC LIMIT 20`, [id]).rows ?? []).map((row) => {
      const r = row as Record<string, any>;
      return { title: String(r.title || ''), locator: String(r.locator || ''),
        passage: String(r.passage || ''), url: String(r.url || ''), stance: String(r.stance || 'cited') };
    });
  }

  /** Minimal portable export view; no local paths, databases, chat contents or private docs by default. */
  exportClaims(statuses: ClaimStatus[] = ['verified'], options: { includePassages?: boolean } = {}): Array<Record<string, unknown>> {
    if (!statuses.length) return [];
    const allowed = new Set<ClaimStatus>(['candidate','verified','disputed','superseded','rejected']);
    if (statuses.some((s) => !allowed.has(s))) throw new Error('Invalid claim status filter');
    const placeholders = statuses.map(() => '?').join(',');
    const claims = this.sql(`SELECT * FROM atlas_claims WHERE status IN (${placeholders}) ORDER BY id`, statuses).rows ?? [];
    return (claims as any[]).map((c) => {
      const citations = this.sql(`SELECT e.citation_number,e.passage,e.locator,e.stance,
          s.id as source_id,s.kind,s.title,s.url,s.publication_date,s.retrieved_at,
          s.effective_from,s.effective_to,s.tax_year
          FROM atlas_evidence e JOIN atlas_sources s ON s.id = e.source_id
          WHERE e.claim_id = ? ORDER BY e.citation_number`, [c.id]).rows ?? [];
      return {
        format: 'atlas-knowledge-jsonl', schemaVersion: 1, recordType: 'claim',
        id: c.id, topic: c.topic, question: c.question, claim: c.claim_text,
        status: c.status, uncertainty: c.uncertainty, reportId: c.report_id,
        createdAt: c.created_at, updatedAt: c.updated_at,
        // Default export references evidence without reproducing potentially copyrighted passages.
        citations: (citations as any[]).map((e) => options.includePassages ? e : (({ passage: _passage, ...rest }) => rest)(e)),
      };
    });
  }
}

/** Lazy native loading, so importing learning utilities does not allocate a database. */
export const learningKnowledgeDb = new LearningKnowledgeDb(() =>
  require('@op-engineering/op-sqlite').open({ name: KNOWLEDGE_DB_NAME }));

/** Candidate sentence extraction. The original report remains separate and unchanged. */
export const extractCandidateClaims = claimSentences;
