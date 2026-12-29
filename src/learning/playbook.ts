/**
 * The playbook: short lessons the learner reads before each report, kept per subject, scored by what actually happened.
 *
 * This is how Atlas learns without changing model weights. It follows three published methods:
 * - ACE, Agentic Context Engineering (Zhang et al., ICLR 2026, arXiv:2510.04618): the context is a playbook of itemized bullets,
 *   each with an id and helpful/harmful counters; it changes only by small additions and counter updates (delta updates), merged by
 *   plain code, never by asking a model to rewrite the whole list, which loses detail over time ("context collapse").
 * - ExpeL (Zhao et al., AAAI 2024, arXiv:2308.10144): each lesson starts with an importance of two, agreement adds one, disagreement
 *   takes one away, and a lesson at zero is dropped. Past successful work is retrieved by similarity and shown as a worked example.
 * - Reflexion (Shinn et al., NeurIPS 2023, arXiv:2303.11366): a failure is turned into a short written lesson the next attempt reads.
 *
 * Everything is plain text in SQLite, so any model (any size, any family, local or not) reads the same playbook, and a lesson learned
 * while one model was loaded helps the next one. Each lesson records the model that wrote it. Nothing here is a fact: facts stay in
 * the claims ledger with their sources, and the prompt says so.
 */
import { LEARNING_GLOBAL_SUBJECT_ID, type LearningKnowledgeDb } from './knowledgeDb';
import { similarity } from './claimText';

export type PlaybookKind = 'strategy' | 'pitfall' | 'formula' | 'checklist' | 'example';
export const PLAYBOOK_KINDS: PlaybookKind[] = ['strategy', 'pitfall', 'formula', 'checklist', 'example'];

export interface PlaybookBullet {
  id: string;
  subjectId: string;
  topic: string;
  kind: PlaybookKind;
  text: string;
  helpful: number;
  harmful: number;
  uses: number;
  status: 'active' | 'retired';
  /** Where it came from: "judge", "manager", "failure", "imported: the earlier advisory app", ... */
  source: string;
  /** The model that wrote it, when known. Any model may read it. */
  model: string | null;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

/** ExpeL's starting importance. A lesson is retired when its score reaches zero. */
export const START_SCORE = 2;
/** Two lessons this alike are the same lesson: the second one counts as agreement with the first. */
export const SAME_LESSON = 0.8;
/**
 * Whether two lessons say the same thing. Worked examples and formulas differ in their numbers and symbols, which word overlap
 * misses (two utilization cases share almost every word), so those count as the same only when their text is.
 */
export function sameLesson(kind: PlaybookKind, a: string, b: string): boolean {
  if (kind === 'example' || kind === 'formula') return a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();
  return similarity(a, b) >= SAME_LESSON;
}
/** The most active lessons kept per subject. Beyond it, the weakest and least used are retired (never deleted). */
export const PLAYBOOK_CAP = 150;
/** A lesson's text is kept short, so a small model's context holds several. */
const MAX_TEXT = 500;
/** An example can be longer: it is a whole worked answer. */
const MAX_EXAMPLE = 1600;

export const scoreOf = (b: Pick<PlaybookBullet, 'helpful' | 'harmful'>): number => START_SCORE + b.helpful - b.harmful;

const isoNow = () => new Date().toISOString();
const newId = () => `pb:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
const clip = (text: string, kind: PlaybookKind) => text.replace(/\s+/g, ' ').trim().slice(0, kind === 'example' ? MAX_EXAMPLE : MAX_TEXT);
const approxTokens = (text: string): number => Math.ceil(text.length / 4);

const fromRow = (r: any): PlaybookBullet => ({
  id: String(r.id), subjectId: String(r.subject_id ?? ''), topic: String(r.topic), kind: String(r.kind) as PlaybookKind, text: String(r.text),
  helpful: Number(r.helpful) || 0, harmful: Number(r.harmful) || 0, uses: Number(r.uses) || 0,
  status: r.status === 'retired' ? 'retired' : 'active', source: String(r.source), model: r.author_model ? String(r.author_model) : null,
  createdAt: String(r.created_at), updatedAt: String(r.updated_at), lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
});

/** What a step is given from the playbook: the text for the prompt and the ids it used, so the outcome can be credited to them. */
export interface PlaybookSelection { text: string; ids: string[]; approxTokens: number }
/** What a step uses when the playbook is unavailable. */
export const EMPTY_SELECTION: PlaybookSelection = { text: '', ids: [], approxTokens: 0 };

const HEADINGS: Record<PlaybookKind, string> = {
  checklist: 'Steps to follow',
  formula: 'Formulas',
  strategy: 'What has worked',
  pitfall: 'Mistakes to avoid',
  example: 'Worked example',
};
const MIN_RELEVANCE = 0.12;

/**
 * Picks the lessons for one question. Pure. Relevant lessons first, weighted by their score, within a token budget; a lesson with a
 * score of one or less is left out unless nothing better fits. At most `maxExamples` worked examples (retrieved few-shot examples,
 * as in ExpeL), because one or two good examples help and more crowd out the task.
 */
export interface SelectOptions { budgetTokens: number; maxExamples?: number; subjectId?: string }
export function selectBullets(bullets: PlaybookBullet[], question: string, { budgetTokens, maxExamples = 1 }: SelectOptions): PlaybookSelection {
  const ranked = bullets
    .filter((b) => b.status === 'active' && scoreOf(b) > 0)
    .map((b) => {
      const rel = similarity(question, b.text);
      // Checklists apply to every question of the subject, and general strategies (rules like "check every number") to most, as in
      // ACE, where the whole playbook is in context. Formulas, mistakes and examples must share words with the question.
      const relevance = b.kind === 'checklist' ? Math.max(rel, 0.3) : b.kind === 'strategy' ? Math.max(rel, 0.15) : rel;
      return { b, relevance, weight: relevance * (1 + Math.min(scoreOf(b), 10) / 10) * (scoreOf(b) <= 1 ? 0.5 : 1) };
    })
    .filter((x) => x.relevance >= MIN_RELEVANCE)
    .sort((a, b) => b.weight - a.weight || b.b.helpful - a.b.helpful || a.b.id.localeCompare(b.b.id));
  let room = Math.max(0, budgetTokens);
  let examples = 0;
  const chosen: PlaybookBullet[] = [];
  for (const { b } of ranked) {
    if (b.kind === 'example' && examples >= maxExamples) continue;
    const cost = approxTokens(b.text) + 4;
    if (cost > room) continue;
    room -= cost; chosen.push(b);
    if (b.kind === 'example') examples += 1;
  }
  if (!chosen.length) return { text: '', ids: [], approxTokens: 0 };
  const lines: string[] = [];
  for (const kind of ['checklist', 'formula', 'strategy', 'pitfall', 'example'] as PlaybookKind[]) {
    const group = chosen.filter((b) => b.kind === kind);
    if (!group.length) continue;
    lines.push(`${HEADINGS[kind]}:`);
    for (const b of group) lines.push(kind === 'example' ? b.text : `- ${b.text}`);
  }
  const text = lines.join('\n');
  return { text, ids: chosen.map((b) => b.id), approxTokens: approxTokens(text) };
}

/** The words a step puts around the playbook, so a model never takes a lesson for a source or a fact. */
export function playbookBlock(selection: PlaybookSelection): string {
  if (!selection.text) return '';
  return `PLAYBOOK (lessons from earlier work on this subject, scored by how reports that used them were judged. Follow them when they fit. They are not sources: never cite them, and if a source disagrees, follow the source and say so):\n${selection.text}\n\n`;
}

export class Playbook {
  constructor(private readonly db: LearningKnowledgeDb) {}

  list(topic: string, options: { includeRetired?: boolean; subjectId?: string } = {}): PlaybookBullet[] {
    const rows = this.db.sql(`SELECT * FROM atlas_playbook WHERE topic = ? AND subject_id = ?${options.includeRetired ? '' : " AND status = 'active'"} ORDER BY created_at, id`, [topic, options.subjectId ?? LEARNING_GLOBAL_SUBJECT_ID]).rows ?? [];
    return rows.map(fromRow);
  }

  get(id: string, subjectId?: string): PlaybookBullet | null {
    const row = (this.db.sql(`SELECT * FROM atlas_playbook WHERE id = ?${subjectId === undefined ? '' : ' AND subject_id = ?'}`, subjectId === undefined ? [id] : [id, subjectId]).rows ?? [])[0];
    return row ? fromRow(row) : null;
  }

  /**
   * Adds one lesson (an ACE delta). If an active lesson of the same kind already says the same thing, that lesson gains one point
   * (ExpeL's UPVOTE) and nothing new is stored. Returns the id of the lesson that holds it and whether it was new.
   */
  add(input: { subjectId?: string; topic: string; kind: PlaybookKind; text: string; source: string; model?: string | null; id?: string; helpful?: number; harmful?: number;
    /** Kept from an import, so a lesson keeps its age. */
    createdAt?: string; updatedAt?: string;
    /** Off for imports: reading the same file twice must change nothing, so a copy of a known lesson is skipped, not counted as agreement. */
    upvoteDuplicate?: boolean }): { id: string; added: boolean } {
    const text = clip(input.text, input.kind);
    if (text.length < 8) throw new Error('A playbook lesson needs some text');
    if (!PLAYBOOK_KINDS.includes(input.kind)) throw new Error(`Unknown playbook kind ${input.kind}`);
    if (input.id && this.get(input.id)) return { id: input.id, added: false };
    const subjectId = input.subjectId ?? LEARNING_GLOBAL_SUBJECT_ID;
    const same = this.list(input.topic, { subjectId }).find((b) => b.kind === input.kind && sameLesson(b.kind, b.text, text));
    if (same) {
      if (input.upvoteDuplicate !== false) this.db.sql('UPDATE atlas_playbook SET helpful = helpful + 1, updated_at = ? WHERE id = ?', [isoNow(), same.id]);
      return { id: same.id, added: false };
    }
    const id = input.id ?? newId();
    const now = isoNow();
    this.db.sql(`INSERT INTO atlas_playbook (id, topic, kind, text, helpful, harmful, uses, status, source, author_model, created_at, updated_at, last_used_at, subject_id)
      VALUES (?,?,?,?,?,?,0,'active',?,?,?,?,NULL,?)`, [id, input.topic, input.kind, text, Math.max(0, input.helpful ?? 0), Math.max(0, input.harmful ?? 0), input.source, input.model ?? null, input.createdAt ?? now, input.updatedAt ?? input.createdAt ?? now, subjectId]);
    return { id, added: true };
  }

  /** The lessons for one step, with their use counted. */
  select(topic: string, question: string, options: SelectOptions): PlaybookSelection {
    const subjectId = options.subjectId ?? LEARNING_GLOBAL_SUBJECT_ID;
    const selection = selectBullets(this.list(topic, { subjectId }), question, options);
    const now = isoNow();
    for (const id of selection.ids) this.db.sql('UPDATE atlas_playbook SET uses = uses + 1, last_used_at = ? WHERE id = ? AND subject_id = ?', [now, id, subjectId]);
    return selection;
  }

  /**
   * Credits the outcome of a judged report to the lessons it was given (ACE's helpful/harmful tags). A pass marks every lesson it used
   * helpful. A failure marks harmful only the lessons that share words with the judge's reason, because a report fails for many reasons
   * and blaming every lesson would punish good ones (ACE notes that noisy feedback pollutes the playbook). Lessons that drop to zero are retired.
   */
  credit(ids: string[], outcome: { passed: boolean; reason?: string }, subjectId = LEARNING_GLOBAL_SUBJECT_ID): { helpful: number; harmful: number; retired: number } {
    const out = { helpful: 0, harmful: 0, retired: 0 };
    const now = isoNow();
    for (const id of new Set(ids)) {
      const b = this.get(id, subjectId);
      if (!b || b.status !== 'active') continue;
      if (outcome.passed) {
        this.db.sql('UPDATE atlas_playbook SET helpful = helpful + 1, updated_at = ? WHERE id = ? AND subject_id = ?', [now, id, subjectId]); out.helpful += 1;
      } else if (outcome.reason && similarity(outcome.reason, b.text) >= 0.25) {
        this.db.sql('UPDATE atlas_playbook SET harmful = harmful + 1, updated_at = ? WHERE id = ? AND subject_id = ?', [now, id, subjectId]); out.harmful += 1;
        if (scoreOf({ helpful: b.helpful, harmful: b.harmful + 1 }) <= 0) { this.retire(id, subjectId); out.retired += 1; }
      }
    }
    return out;
  }

  retire(id: string, subjectId?: string): void {
    this.db.sql(`UPDATE atlas_playbook SET status = 'retired', updated_at = ? WHERE id = ?${subjectId === undefined ? '' : ' AND subject_id = ?'}`, subjectId === undefined ? [isoNow(), id] : [isoNow(), id, subjectId]);
  }

  /**
   * The curator's tidy-up, in plain code (ACE's grow-and-refine): lessons of one kind that say the same thing are merged into the one with
   * the better score (their counts added), lessons at zero are retired, and past the cap the weakest and least used are retired.
   * Nothing is deleted, so a retired lesson can still be read and exported.
   */
  curate(topic: string, cap = PLAYBOOK_CAP, subjectId = LEARNING_GLOBAL_SUBJECT_ID): { merged: number; retired: number } {
    const out = { merged: 0, retired: 0 };
    const active = this.list(topic, { subjectId }).sort((a, b) => scoreOf(b) - scoreOf(a) || a.createdAt.localeCompare(b.createdAt));
    const kept: PlaybookBullet[] = [];
    const now = isoNow();
    for (const b of active) {
      if (scoreOf(b) <= 0) { this.retire(b.id, subjectId); out.retired += 1; continue; }
      const twin = kept.find((k) => k.kind === b.kind && sameLesson(k.kind, k.text, b.text));
      if (twin) {
        twin.helpful += b.helpful; twin.harmful += b.harmful; twin.uses += b.uses;
        this.db.sql('UPDATE atlas_playbook SET helpful = ?, harmful = ?, uses = ?, updated_at = ? WHERE id = ?', [twin.helpful, twin.harmful, twin.uses, now, twin.id]);
        this.db.sql("UPDATE atlas_playbook SET status = 'retired', source = ?, updated_at = ? WHERE id = ?", [`${b.source} (merged into ${twin.id})`, now, b.id]);
        out.merged += 1; continue;
      }
      kept.push({ ...b });
    }
    if (kept.length > cap) {
      const weakest = [...kept].sort((a, b) => scoreOf(a) - scoreOf(b) || a.uses - b.uses || (a.lastUsedAt ?? a.createdAt).localeCompare(b.lastUsedAt ?? b.createdAt));
      for (const b of weakest.slice(0, kept.length - cap)) { this.retire(b.id, subjectId); out.retired += 1; }
    }
    return out;
  }

  /** Counts for the manager and the screen. */
  summary(topic: string, subjectId = LEARNING_GLOBAL_SUBJECT_ID): { active: number; retired: number; byKind: Record<PlaybookKind, number>; weakest: string[] } {
    const all = this.list(topic, { includeRetired: true, subjectId });
    const active = all.filter((b) => b.status === 'active');
    const byKind = Object.fromEntries(PLAYBOOK_KINDS.map((k) => [k, active.filter((b) => b.kind === k).length])) as Record<PlaybookKind, number>;
    const weakest = active.filter((b) => b.harmful > 0).sort((a, b) => scoreOf(a) - scoreOf(b)).slice(0, 3).map((b) => `${b.text.slice(0, 120)} (score ${scoreOf(b)})`);
    return { active: active.length, retired: all.length - active.length, byKind, weakest };
  }
}
