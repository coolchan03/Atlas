import { extractCandidateClaims, KNOWLEDGE_DDL, KNOWLEDGE_SCHEMA_VERSION, LearningKnowledgeDb } from '../../../src/learning/knowledgeDb';
import { MemoryLedger } from '../../../src/learning/memoryLedger';
import { Playbook } from '../../../src/learning/playbook';

describe('non-destructive knowledge database schema', () => {
  it('creates separate claim, source, evidence, report, history, experience and procedure stores', () => {
    const sql = KNOWLEDGE_DDL.join('\n');
    expect(KNOWLEDGE_SCHEMA_VERSION).toBe(4);
    for (const name of [
      'atlas_sources', 'atlas_claims', 'atlas_evidence', 'atlas_claim_history',
      'atlas_report_archive', 'atlas_experience', 'atlas_procedures', 'atlas_exam_results',
      'atlas_contradictions', 'atlas_mastery', 'atlas_exam_items',
    ]) expect(sql).toContain(name);
    expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
  });

  it('extracts candidate statements without losing the original report', () => {
    const text = 'ANSWER: Tax law depends on effective dates. [1]\nKEY POINTS:\n- Historical years use historical rules. [2]\nREASONING: this is an explanation';
    expect(extractCandidateClaims(text)).toEqual([
      'Tax law depends on effective dates. [1]',
      'Historical years use historical rules. [2]',
    ]);
    expect(text).toContain('REASONING:');
  });

  it('adds subject scope without losing rows in an existing v3 database', () => {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(':memory:');
    raw.exec(`CREATE TABLE atlas_experience (id TEXT PRIMARY KEY, topic TEXT NOT NULL, attempt TEXT NOT NULL, outcome TEXT NOT NULL, correction TEXT, created_at TEXT NOT NULL);
      CREATE TABLE atlas_procedures (id TEXT PRIMARY KEY, topic TEXT NOT NULL, method TEXT NOT NULL, verification_status TEXT NOT NULL, provenance TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE atlas_playbook (id TEXT PRIMARY KEY, topic TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, helpful INTEGER NOT NULL DEFAULT 0, harmful INTEGER NOT NULL DEFAULT 0, uses INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', source TEXT NOT NULL, author_model TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_used_at TEXT);
      PRAGMA user_version = 3;`);
    raw.prepare('INSERT INTO atlas_experience VALUES (?,?,?,?,?,?)').run('legacy-exp', 'water', 'boil', 'failed', null, '2026-01-01');
    raw.prepare('INSERT INTO atlas_procedures VALUES (?,?,?,?,?,?,?)').run('legacy-proc', 'water', 'check sources', 'unverified', 'old app', '2026-01-01', '2026-01-01');
    raw.prepare('INSERT INTO atlas_playbook (id,topic,kind,text,source,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run('legacy-book', 'water', 'strategy', 'Check the source before answering safely.', 'old app', '2026-01-01', '2026-01-01');
    const db = new LearningKnowledgeDb(() => ({ executeSync: (sql, params = []) => {
      const statement = raw.prepare(sql);
      if (/^\s*(select|pragma\s+user_version\s*$)/i.test(sql)) return { rows: statement.all(...params) };
      const result = statement.run(...params);
      return { rows: [], insertId: Number(result.lastInsertRowid) };
    } }));

    expect(new MemoryLedger(db).recentExperience('water')[0]).toMatchObject({ id: 'legacy-exp' });
    expect(new MemoryLedger(db).procedures('water')[0]).toMatchObject({ id: 'legacy-proc' });
    expect(new Playbook(db).list('water')[0]).toMatchObject({ id: 'legacy-book', subjectId: '__no-agent__' });
    expect(db.sql('SELECT subject_id FROM atlas_experience WHERE id = ?', ['legacy-exp']).rows).toEqual([{ subject_id: '__no-agent__' }]);
    expect(db.sql('PRAGMA user_version').rows).toEqual([{ user_version: 4 }]);
    raw.close();
  });
});
