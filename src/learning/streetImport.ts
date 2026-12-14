/**
 * Street Advisory into Atlas. Street Advisory (the Windows/USB law-firm pricing advisor) keeps what it learned as reviewed knowledge
 * capsules, a lifecycle index, report feedback, a governed question ledger, a reference school (formulas, dated market data, made-up
 * practice cases), a methodology and role guides. This reads those files exactly as Street writes them, so nothing has to change on
 * the Street side: its folder (StreetAdvisoryData, Application, or the whole Street Advisory folder), a ZIP of that folder, or the
 * knowledge ZIP Street's own dashboard exports (manifest.json plus records/). Pure: it reads a map of file path to text and returns
 * records; the caller writes them in one transaction.
 *
 * What each part becomes, and why:
 * - Accepted capsules become claims. Never verified: Street's judge accepted them, nobody reviewed them on this device. A capsule
 *   Street marked SUPERSEDED or RETIRED arrives as superseded or rejected, so it is kept for history and never used as knowledge.
 * - Market data becomes claims with their source page and as-of date, because they are dated facts with a source.
 * - Formulas, the methodology's steps, its truth rules and the role guides become playbook lessons: how to work, not facts.
 * - Practice problems become worked examples in the playbook. They are made up, so they are marked as such and never become claims.
 * - Report feedback becomes experience: a record of how advice worked out, never a fact.
 * - Questions Street's judge and manager both approved become study questions.
 */
import { INTERCHANGE_SCHEMA_VERSION, KNOWLEDGE_FORMAT, type PortableClaim, type PortablePlaybook, type PortableRecord } from './knowledgeInterchange';

/** The bundle Street's own dashboard writes with its knowledge export. */
export const STREET_BUNDLE_TYPE = 'street-advisory-knowledge-bundle';

/** What one Street export gave, for the person to see before and after. */
export interface StreetImportPlan {
  records: PortableRecord[];
  questions: string[];
  counts: { capsules: number; retiredCapsules: number; marketFacts: number; formulas: number; examples: number; methodSteps: number; guideLessons: number; feedback: number; questions: number };
  skipped: string[];
}

type Json = Record<string, any>;
const head = <T extends string>(recordType: T, id: string) => ({ format: KNOWLEDGE_FORMAT, schemaVersion: INTERCHANGE_SCHEMA_VERSION, recordType, id }) as const;
const str = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** A list from Street's JSON: anything that isn't an array counts as empty, so one odd value can't stop the import. */
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
/** The objects in a list, skipping nulls and stray values. */
const objects = (v: unknown): Json[] => list(v).filter((x): x is Json => !!x && typeof x === 'object');
const norm = (p: string) => p.replace(/\\/g, '/').replace(/^\.?\//, '');

/** Finds files by the end of their path, so Street's folder, a ZIP of it and Street's knowledge export all work. */
function pick(files: Record<string, string>, test: (path: string) => boolean): Array<[string, string]> {
  return Object.entries(files).map(([p, t]) => [norm(p), t] as [string, string]).filter(([p]) => test(p)).sort(([a], [b]) => a.localeCompare(b));
}
function parse(path: string, text: string, skipped: string[]): Json | null {
  try { const v = JSON.parse(text.replace(/^﻿/, '')); return v && typeof v === 'object' ? v : null; }
  catch { skipped.push(`${path}: not valid JSON`); return null; }
}

/** A short stable id from text (FNV-1a), so the same input gives the same records and importing twice adds nothing. */
export function stableId(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const LIFECYCLE_STATUS: Record<string, PortableClaim['status']> = { ACTIVE: 'candidate', CAUTION: 'candidate', SUPERSEDED: 'superseded', RETIRED: 'rejected' };
const ACCEPTED = new Set(['ACCEPT', 'ACCEPT_WITH_CAUTION']);

interface Ctx { topic: string; now: string; plan: StreetImportPlan }

function lifecycle(files: Record<string, string>, skipped: string[]): Map<string, Json> {
  const out = new Map<string, Json>();
  const add = (entries: unknown) => { for (const e of Array.isArray(entries) ? entries : []) if (e && typeof e.capsuleId === 'string') out.set(e.capsuleId, e); };
  for (const [p, t] of pick(files, (x) => x.endsWith('lifecycle-index.json'))) add(parse(p, t, skipped)?.entries);
  // Street's own knowledge export carries the lifecycle inside its manifest.
  for (const [p, t] of pick(files, (x) => /(^|\/)manifest\.json$/.test(x))) {
    const m = parse(p, t, skipped);
    if (m?.bundleType === STREET_BUNDLE_TYPE) add(m.lifecycleEntries);
  }
  return out;
}

function capsuleNote(item: Json, entry: Json | undefined): string {
  const notes = [str(item.core?.uncertainty, 600)];
  if (item.review?.louisDecision === 'ACCEPT_WITH_CAUTION' || entry?.retrievalState === 'CAUTION') notes.push('Street Advisory marked this one to use with caution.');
  if (entry?.classification === 'TIME_SENSITIVE') notes.push('Street Advisory marked this as time-sensitive: check that it is still current.');
  if (entry?.classification === 'HYPOTHESIS') notes.push('Street Advisory marked this as a hypothesis, not an established finding.');
  if (entry?.reason) notes.push(`Street Advisory note: ${str(entry.reason, 300)}`);
  return ['Imported from Street Advisory; not reviewed on this device.', ...notes].filter(Boolean).join(' ');
}

function capsules(files: Record<string, string>, ctx: Ctx): void {
  const { plan } = ctx;
  const index = lifecycle(files, plan.skipped);
  for (const [p, t] of pick(files, (x) => /(^|\/)records\/[0-9a-f]{64}\.json$/i.test(x))) {
    const item = parse(p, t, plan.skipped);
    if (!item) continue;
    const id = p.split('/').pop()!.replace(/\.json$/i, '');
    const question = str(item.core?.question, 900);
    const finding = str(item.core?.finding, 1600);
    if (item.status !== 'accepted' || item.capsuleId !== id || !ACCEPTED.has(item.review?.louisDecision) || !question || !finding) {
      plan.skipped.push(`${id.slice(0, 12)}: not an accepted Street Advisory finding`);
      continue;
    }
    const entry = index.get(id);
    if (index.size && !entry) { plan.skipped.push(`${id.slice(0, 12)}: not in Street Advisory's lifecycle index`); continue; }
    const status = LIFECYCLE_STATUS[String(entry?.retrievalState ?? 'ACTIVE')] ?? 'candidate';
    const evidence = (Array.isArray(item.core?.evidence) ? item.core.evidence : []).map((e: unknown) => str(typeof e === 'string' ? e : JSON.stringify(e), 1500)).filter(Boolean).slice(0, 12);
    const at = str(item.createdAt, 45) || ctx.now;
    plan.records.push({
      ...head('claim', `street:${id}`), topic: ctx.topic, question, claim: finding, status, reportId: `street:capsule:${id}`,
      createdAt: at, updatedAt: at, uncertainty: capsuleNote(item, entry),
      citations: evidence.map((passage: string, i: number) => ({ citation_number: i + 1, source_id: `street:${id}:evidence:${i + 1}`, title: 'Evidence Street Advisory recorded', kind: 'imported', passage, retrieved_at: at })),
    });
  }
}

const lesson = (ctx: Ctx, kind: PortablePlaybook['kind'], what: { text: string; source: string }): PortablePlaybook => ({
  ...head('playbook', `street:${kind}:${stableId(`${ctx.topic}\n${what.text}`)}`), topic: ctx.topic, kind, text: what.text, helpful: 0, harmful: 0,
  source: `imported: Street Advisory ${what.source}`, model: null, createdAt: ctx.now, updatedAt: ctx.now,
});

function school(files: Record<string, string>, ctx: Ctx): void {
  const [found] = pick(files, (x) => x.endsWith('street-school.json'));
  const data = found && parse(found[0], found[1], ctx.plan.skipped);
  if (!data) return;
  formulas(data, ctx);
  marketFacts(data, ctx);
  practiceCases(data, ctx);
}

function formulas(data: Json, ctx: Ctx): void {
  const { plan } = ctx;
  for (const f of objects(data.formulaLibrary)) {
    const text = [`${str(f.name, 120)}: ${str(f.formula, 300)}.`, str(f.definition, 400), ...list(f.cautions).map((c: unknown) => `Caution: ${str(c, 300)}`)].filter(Boolean).join(' ');
    if (str(f.name) && str(f.formula)) { plan.records.push(lesson(ctx, 'formula', { text, source: 'formula' })); }
  }
}

function marketFacts(data: Json, ctx: Ctx): void {
  const { plan } = ctx;
  const asOf = str(data.marketSnapshotAsOf, 40);
  for (const m of objects(data.marketData)) {
    if (!str(m.id) || !str(m.metric) || m.value === undefined || !str(m.sourceName)) { plan.skipped.push(`market data ${str(m.id) || '(no id)'}: missing its metric, value or source`); continue; }
    const at = str(m.retrieved, 40) || asOf || ctx.now;
    const claim = `${str(m.metric, 200)}: ${String(m.value)} ${str(m.unit, 40)} (${[str(m.period, 40), str(m.geography, 80)].filter(Boolean).join(', ')}), according to ${str(m.sourceName, 200)}.`;
    plan.records.push({
      ...head('claim', `street:market:${str(m.id, 120)}`), topic: ctx.topic, question: `What does ${str(m.sourceName, 200)} report for ${str(m.metric, 200).toLowerCase()}?`,
      claim, status: 'candidate', reportId: 'street:market-data', createdAt: at, updatedAt: at,
      uncertainty: ['Imported from Street Advisory\'s market data; not reviewed on this device.', `Retrieved ${at}.`, str(m.caveat, 500), str(m.quality, 400) && `Source quality: ${str(m.quality, 400)}`].filter(Boolean).join(' '),
      citations: [{ citation_number: 1, source_id: `street:market-source:${str(m.id, 120)}`, title: str(m.sourceName, 200), url: str(m.sourceUrl, 600) || null, kind: 'web', publication_date: str(m.published, 40) || null, retrieved_at: at }],
    });
  }
}

function practiceCases(data: Json, ctx: Ctx): void {
  const { plan } = ctx;
  for (const pr of objects(data.practiceProblems)) {
    if (!str(pr.prompt) || !str(pr.workedAnswer)) continue;
    const errors = list(pr.commonErrors).map((e: unknown) => str(e, 120)).filter(Boolean).join('; ');
    const text = `Made-up practice case, not market evidence. Example question: ${str(pr.prompt, 700)} Worked answer: ${str(pr.workedAnswer, 600)}${errors ? ` Common mistakes: ${errors}.` : ''}`;
    plan.records.push(lesson(ctx, 'example', { text, source: 'practice case' }));
  }
}

const TRUTH_RULES: Record<string, string> = {
  controllerOwnsArithmetic: 'Work every number out step by step from the inputs; never estimate a figure you can calculate.',
  missingEvidenceRemainsUnknown: 'When an input is missing, say it is unknown; never fill it with a plausible number or a partial total.',
  rawFeedbackNeverAutoPromotes: 'Client or operator feedback is evidence about how advice worked, not proof of a fact.',
  syntheticPracticeNeverBecomesMarketEvidence: 'Never cite a made-up practice case as market evidence.',
  actionsMustBeTraceableToReviewedFinding: 'Every recommended action must trace back to a reviewed finding.',
};

function methodology(files: Record<string, string>, ctx: Ctx): void {
  const { plan } = ctx;
  const [found] = pick(files, (x) => /methodology(\.default)?\.json$/.test(x));
  const data = found && parse(found[0], found[1], plan.skipped);
  if (!data) return;
  for (const s of objects(data.stages)) {
    if (!str(s.name) || !str(s.controllerGate)) continue;
    plan.records.push(lesson(ctx, 'checklist', { text: `${str(s.name, 120)}: ${str(s.controllerGate, 400)}`, source: 'methodology' }));
  }
  for (const [rule, on] of Object.entries(data.truthBoundary ?? {})) {
    if (on === true && TRUTH_RULES[rule]) { plan.records.push(lesson(ctx, 'pitfall', { text: TRUTH_RULES[rule], source: 'truth rule' })); }
  }
}

/** Numbered and bulleted lines of the role guides, as lessons. Headings and short fragments are left out. */
function guides(files: Record<string, string>, ctx: Ctx): void {
  for (const [p, t] of pick(files, (x) => /agent-guides\/[^/]+\.md$/i.test(x))) {
    const name = p.split('/').pop()!.replace(/\.md$/i, '');
    for (const raw of t.split(/\r?\n/)) {
      const m = /^\s*(?:\d+[.)]|[-*•])\s+(.+)$/.exec(raw);
      const text = m ? m[1].replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim() : '';
      if (text.length < 25) continue;
      ctx.plan.records.push(lesson(ctx, 'strategy', { text: text.slice(0, 500), source: `guide ${name}` }));
    }
  }
}

function feedback(files: Record<string, string>, ctx: Ctx): void {
  for (const [p, t] of pick(files, (x) => x.endsWith('feedback/outcomes.jsonl'))) {
    for (const [i, line] of t.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      let row: Json;
      try { row = JSON.parse(line); } catch { ctx.plan.skipped.push(`${p} line ${i + 1}: not valid JSON`); continue; }
      if (!row || typeof row !== 'object' || !str(row.reportId) || !str(row.outcome)) continue;
      const at = str(row.recordedAt, 45) || ctx.now;
      const said = [str(row.sourceType, 40), row.rating ? `rated ${row.rating}/5` : '', str(row.feedback, 400), str(row.impact, 300) && `impact: ${str(row.impact, 300)}`].filter(Boolean).join('; ');
      ctx.plan.records.push({
        ...head('experience', `street:feedback:${stableId(`${row.reportId}\n${at}\n${row.outcome}`)}`), topic: ctx.topic,
        attempt: `Street Advisory report ${str(row.reportId, 120)}`, outcome: `street feedback: ${str(row.outcome, 60)}`, correction: said || null, createdAt: at,
      });
    }
  }
}

/** Questions both of Street's reviewers approved. Street keeps them in its governed ledger. */
function approvedQuestions(files: Record<string, string>, ctx: Ctx): void {
  const seen = new Set<string>();
  for (const [p, t] of pick(files, (x) => /evolution\/[^/]*ledger[^/]*\.json$/.test(x))) {
    for (const q of objects(parse(p, t, ctx.plan.skipped)?.questions)) {
      const text = str(q?.question, 650);
      if (q?.status !== 'approved' || !text || seen.has(text.toLowerCase())) continue;
      seen.add(text.toLowerCase()); ctx.plan.questions.push(text);
    }
  }
}

/**
 * Builds the records for one Street export. `topic` is the Atlas subject it goes into; every record is filed under it, so the
 * learner, judge and manager of that subject see it. Throws when the files hold nothing from Street Advisory.
 */
export function planStreetImport(files: Record<string, string>, topic: string, now = new Date().toISOString()): StreetImportPlan {
  if (!topic.trim()) throw new Error('Pick the subject to put Street Advisory\'s knowledge into first.');
  const plan: StreetImportPlan = { records: [], questions: [], skipped: [], counts: { capsules: 0, retiredCapsules: 0, marketFacts: 0, formulas: 0, examples: 0, methodSteps: 0, guideLessons: 0, feedback: 0, questions: 0 } };
  const ctx: Ctx = { topic: topic.trim(), now, plan };
  capsules(files, ctx);
  school(files, ctx);
  methodology(files, ctx);
  guides(files, ctx);
  feedback(files, ctx);
  approvedQuestions(files, ctx);
  // Two guide lines can say the same thing: keep one record per id.
  const byId = new Map(plan.records.map((r) => [`${r.recordType}:${r.id}`, r]));
  plan.records = [...byId.values()];
  // Counted after merging, because Street keeps copies of the same files (the drive and the PC, Application and its source).
  const n = (test: (r: PortableRecord) => boolean) => plan.records.filter(test).length;
  const kind = (k: string) => (r: PortableRecord) => r.recordType === 'playbook' && r.kind === k;
  plan.counts = {
    capsules: n((r) => r.recordType === 'claim' && !r.id.startsWith('street:market:') && r.status === 'candidate'),
    retiredCapsules: n((r) => r.recordType === 'claim' && !r.id.startsWith('street:market:') && r.status !== 'candidate'),
    marketFacts: n((r) => r.recordType === 'claim' && r.id.startsWith('street:market:')),
    formulas: n(kind('formula')), examples: n(kind('example')), methodSteps: n(kind('checklist')) + n(kind('pitfall')),
    guideLessons: n(kind('strategy')), feedback: n((r) => r.recordType === 'experience'), questions: plan.questions.length,
  };
  if (!plan.records.length && !plan.questions.length) throw new Error('No Street Advisory knowledge was found here: no findings, school data, guides, feedback or questions. Pick the Street Advisory folder, a ZIP of it, or the knowledge ZIP Street\'s dashboard exports.');
  return plan;
}

/** One line for the person: what came in. */
export function describeStreetImport(c: StreetImportPlan['counts']): string {
  const parts = [
    [c.capsules, 'finding'], [c.marketFacts, 'dated market fact'], [c.formulas, 'formula'], [c.examples, 'worked example'],
    [c.methodSteps, 'methodology rule'], [c.guideLessons, 'guide lesson'], [c.feedback, 'feedback record'], [c.questions, 'study question'],
  ] as Array<[number, string]>;
  const said = parts.filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`);
  return said.join(', ') + (c.retiredCapsules ? `, and ${c.retiredCapsules} retired finding${c.retiredCapsules === 1 ? '' : 's'} kept for history` : '');
}
