import { memoryKnowledgeDb } from '../../harness/memoryKnowledgeDb';
import { Playbook, PlaybookBullet, playbookBlock, scoreOf, selectBullets, START_SCORE } from '../../../src/learning/playbook';

const T = 'Bakery pricing';
const bullet = (over: Partial<PlaybookBullet>): PlaybookBullet => ({
  id: over.id ?? 'pb:1', subjectId: '', topic: T, kind: 'strategy', text: 'Compare realization with collection before changing rates',
  helpful: 0, harmful: 0, uses: 0, status: 'active', source: 'test', model: null,
  createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', lastUsedAt: null, ...over,
});

describe('playbook (ACE-style lessons with ExpeL counters)', () => {
  it('starts each lesson at the ExpeL importance of two', () => {
    expect(START_SCORE).toBe(2);
    expect(scoreOf({ helpful: 0, harmful: 0 })).toBe(2);
    expect(scoreOf({ helpful: 1, harmful: 3 })).toBe(0);
  });

  it('adds a lesson once; the same lesson again counts as agreement, not a copy', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    const a = pb.add({ topic: T, kind: 'strategy', text: 'Count the same day before comparing sell-through', source: 'manager', model: 'qwen-4b' });
    const b = pb.add({ topic: T, kind: 'strategy', text: 'Count the same day before comparing sell-through.', source: 'judge' });
    expect(a.added).toBe(true);
    expect(b).toEqual({ id: a.id, added: false });
    const [only] = pb.list(T);
    expect(only.helpful).toBe(1);
    expect(only.model).toBe('qwen-4b');
  });

  it('an import with the same id or a known lesson changes nothing the second time', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    const first = pb.add({ topic: T, kind: 'formula', text: 'Sell-through = loaves_sold / loaves_baked', source: 'imported', id: 'street:f:1', upvoteDuplicate: false });
    const again = pb.add({ topic: T, kind: 'formula', text: 'Sell-through = loaves_sold / loaves_baked', source: 'imported', id: 'street:f:1', upvoteDuplicate: false });
    const twin = pb.add({ topic: T, kind: 'formula', text: 'Sell-through = loaves_sold / loaves_baked', source: 'imported', id: 'other', upvoteDuplicate: false });
    expect(first.added).toBe(true);
    expect(again.added).toBe(false);
    expect(twin).toEqual({ id: 'street:f:1', added: false });
    expect(pb.list(T)[0].helpful).toBe(0);
  });

  it('keeps same-topic lessons separate and scopes selection, scoring and curation', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    const a = pb.add({ subjectId: 'project-a', topic: T, kind: 'strategy', text: 'Check every price against the first project source.', source: 'manager' });
    const b = pb.add({ subjectId: 'project-b', topic: T, kind: 'strategy', text: 'Check every price against the second project source.', source: 'manager' });
    expect(pb.list(T, { subjectId: 'project-a' })).toHaveLength(1);
    expect(pb.list(T, { subjectId: 'project-b' })).toHaveLength(1);
    expect(pb.list(T)).toHaveLength(0);
    const selectionA = pb.select(T, 'Check every price against the first project source.', { budgetTokens: 100, subjectId: 'project-a' });
    expect(selectionA.ids).toContain(a.id);
    expect(selectionA.ids).not.toContain(b.id);
    expect(pb.credit([b.id], { passed: true }, 'project-a').helpful).toBe(0);
    expect(pb.get(b.id)?.helpful).toBe(0);
    pb.curate(T, 0, 'project-a');
    expect(pb.list(T, { subjectId: 'project-a' })).toHaveLength(0);
    expect(pb.list(T, { subjectId: 'project-b' })).toHaveLength(1);
  });

  it('keeps subjects apart', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    pb.add({ topic: T, kind: 'pitfall', text: 'Do not call an unpaid balance a write-off', source: 'failure' });
    expect(pb.list('Antibiotics')).toEqual([]);
    expect(pb.select('Antibiotics', 'unpaid balance write-off', { budgetTokens: 500 }).ids).toEqual([]);
  });

  it('a pass credits every lesson used; a failure blames only the lessons the reason is about', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    const a = pb.add({ topic: T, kind: 'strategy', text: 'Use national average rates as the target price', source: 'manager' }).id;
    const b = pb.add({ topic: T, kind: 'strategy', text: 'Name the revenue basis when stating a margin', source: 'manager' }).id;
    expect(pb.credit([a, b], { passed: true })).toEqual({ helpful: 2, harmful: 0, retired: 0 });
    const out = pb.credit([a, b], { passed: false, reason: 'It used the national average rate as a target price; that is not a recommended price.' });
    expect(out.harmful).toBe(1);
    expect(pb.get(a)!.harmful).toBe(1);
    expect(pb.get(b)!.harmful).toBe(0);
  });

  it('retires a lesson whose score reaches zero, and never deletes it', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    const id = pb.add({ topic: T, kind: 'strategy', text: 'Always quote the survey average as the price', source: 'manager' }).id;
    const reason = 'quoted the survey average as the price';
    pb.credit([id], { passed: false, reason });
    expect(pb.get(id)!.status).toBe('active');
    expect(pb.credit([id], { passed: false, reason }).retired).toBe(1);
    expect(pb.get(id)!.status).toBe('retired');
    expect(pb.list(T)).toEqual([]);
    expect(pb.list(T, { includeRetired: true })).toHaveLength(1);
  });

  it('selects relevant lessons within the budget, best first, and counts their use', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    pb.add({ topic: T, kind: 'checklist', text: 'Frame the question, then collect evidence, then compute', source: 'imported' });
    pb.add({ topic: T, kind: 'pitfall', text: 'Billed value is not cash collected', source: 'failure' });
    pb.add({ topic: T, kind: 'pitfall', text: 'Weather forecasts need a local station', source: 'failure' });
    pb.add({ topic: T, kind: 'strategy', text: 'State every assumption before the number', source: 'manager' });
    const sel = pb.select(T, 'How do billed value and cash collected differ?', { budgetTokens: 400 });
    expect(sel.text).toContain('Billed value is not cash collected');
    expect(sel.text).toContain('Steps to follow:');
    // A general rule of the subject is shown; a mistake about something else is not.
    expect(sel.text).toContain('State every assumption');
    expect(sel.text).not.toContain('Weather');
    for (const id of sel.ids) expect(pb.get(id)!.uses).toBe(1);
    expect(pb.select(T, 'billed value cash collected', { budgetTokens: 5 }).ids).toEqual([]);
  });

  it('gives at most one worked example by default (retrieved few-shot)', () => {
    const bullets = [
      bullet({ id: 'e1', kind: 'example', text: 'Example question: sell-through 41 of 50 loaves. Worked answer: 82%.' }),
      bullet({ id: 'e2', kind: 'example', text: 'Example question: sell-through 30 of 40 loaves. Worked answer: 75%.' }),
    ];
    expect(selectBullets(bullets, 'What is sell-through for 36 of 45 loaves?', { budgetTokens: 2000 }).ids).toHaveLength(1);
    expect(selectBullets(bullets, 'What is sell-through for 36 of 45 loaves?', { budgetTokens: 2000, maxExamples: 2 }).ids).toHaveLength(2);
  });

  it('the prompt block says lessons are not sources', () => {
    const block = playbookBlock(selectBullets([bullet({})], 'Should we compare realization and collection before changing rates?', { budgetTokens: 500 }));
    expect(block).toMatch(/not sources/);
    expect(block).toMatch(/never cite them/);
    expect(playbookBlock({ text: '', ids: [], approxTokens: 0 })).toBe('');
  });

  it('curation merges lessons that say the same thing and keeps the cap', () => {
    const db = memoryKnowledgeDb();
    const pb = new Playbook(db);
    const a = pb.add({ topic: T, kind: 'strategy', text: 'State the revenue basis for every margin', source: 'manager' }).id;
    // Written directly, as an older copy would be, so add() does not merge it first.
    db.sql("INSERT INTO atlas_playbook (id,topic,kind,text,helpful,harmful,uses,status,source,author_model,created_at,updated_at,last_used_at) VALUES ('dup',?,'strategy','State the revenue basis for every margin please',3,0,2,'active','judge',NULL,'2026-01-01','2026-01-01',NULL)", [T]);
    for (let i = 0; i < 5; i++) pb.add({ topic: T, kind: 'pitfall', text: `Distinct mistake number ${i} about ${['rates', 'hours', 'fees', 'costs', 'lockup'][i]}`, source: 'failure' });
    const out = pb.curate(T, 4);
    expect(out.merged).toBe(1);
    const active = pb.list(T);
    expect(active).toHaveLength(4);
    const keeper = active.find((b) => b.kind === 'strategy')!;
    expect(keeper.id).toBe('dup');
    expect(keeper.helpful).toBe(3);
    expect(pb.get(a)!.status).toBe('retired');
  });
});

describe('worked examples and formulas', () => {
  it('keeps two examples that differ only in their numbers', () => {
    const pb = new Playbook(memoryKnowledgeDb());
    pb.add({ topic: 'x', kind: 'example', text: 'Example question: sell-through 41 of 50 loaves. Worked answer: 82%.', source: 'imported' });
    pb.add({ topic: 'x', kind: 'example', text: 'Example question: sell-through 30 of 40 loaves. Worked answer: 75%.', source: 'imported' });
    expect(pb.list('x')).toHaveLength(2);
    expect(pb.curate('x').merged).toBe(0);
  });
});
