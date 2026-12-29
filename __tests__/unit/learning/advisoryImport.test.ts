import { describeAdvisoryImport, planAdvisoryImport } from '../../../src/learning/advisoryImport';
import { importLedger } from '../../../src/learning/knowledgePorting';
import { Playbook } from '../../../src/learning/playbook';
import { MemoryLedger } from '../../../src/learning/memoryLedger';
import { memoryKnowledgeDb } from '../../harness/memoryKnowledgeDb';

const T = 'Bakery pricing';
const NOW = '2026-12-14T00:00:00.000Z';
const hash = (c: string) => c.repeat(64);
const capsule = (id: string, over: Record<string, unknown> = {}) => JSON.stringify({
  schemaVersion: 1, capsuleId: id, status: 'accepted', createdAt: '2026-10-01T00:00:00Z',
  core: { question: 'Does a price rise lower repeat orders?', evidence: ['Shop ledger: repeat orders fell from 60 to 54 after the last rise.'], finding: 'Repeat orders fell after the last rise.', uncertainty: 'One shop, one year.', nextAction: 'Track it monthly.' },
  review: { ownerDecision: 'ACCEPT', caineGate: 'PASS' }, ...over,
});
const files = (): Record<string, string> => ({
  [`AdvisoryData/learning/knowledge/records/${hash('a')}.json`]: capsule(hash('a')),
  [`AdvisoryData/learning/knowledge/records/${hash('b')}.json`]: capsule(hash('b'), { core: { question: 'Old question about prices?', finding: 'An old finding.', evidence: [] } }),
  [`AdvisoryData/learning/knowledge/records/${hash('c')}.json`]: capsule(hash('c'), { status: 'rejected' }),
  'AdvisoryData/learning/knowledge/lifecycle-index.json': JSON.stringify({ schemaVersion: 1, entries: [
    { capsuleId: hash('a'), classification: 'TIME_SENSITIVE', retrievalState: 'CAUTION' },
    { capsuleId: hash('b'), classification: 'CURRENT', retrievalState: 'SUPERSEDED', supersededBy: hash('a') },
  ] }),
  'AdvisoryData/learning/feedback/outcomes.jsonl': `${JSON.stringify({ recordedAt: '2026-11-01T00:00:00Z', reportId: 'R-7', sourceType: 'client-feedback', outcome: 'adopted', rating: 4, feedback: 'Used the tiered price plan.' })}\nnot json\n`,
  'AdvisoryData/learning/evolution/ledger.json': JSON.stringify({ questions: [
    { question: 'How should a bakery phase in a price rise for regular customers?', status: 'approved' },
    { question: 'Is this still waiting for review?', status: 'awaiting-judge' },
  ] }),
  'Application/data/street-school.json': JSON.stringify({
    marketSnapshotAsOf: '2026-01-01',
    formulaLibrary: [{ id: 'sell-through', name: 'Sell-through', formula: 'loaves_sold / loaves_baked', definition: 'Share of the day\'s bake that sold.', cautions: ['Count the same day for both.'] }],
    marketData: [{ id: 'example-sell-through', metric: 'Average sell-through', value: 80, unit: 'percent', period: '2025', geography: 'Example town', sourceName: 'Example survey', sourceUrl: 'https://example.com/survey', published: '2025', retrieved: '2026-01-01', caveat: 'Made up for this test.' }],
    practiceProblems: [{ id: 'T-1', synthetic: true, prompt: 'A bakery bakes 50 loaves and sells 41. What is sell-through?', workedAnswer: 'Sell-through = 41 / 50 = 82%.', commonErrors: ['denominator'] }],
  }),
  'Application/data/methodology.default.json': JSON.stringify({ stages: [{ id: 'frame', name: 'Frame the question', controllerGate: 'Write down what must be decided and what is unknown.' }], truthBoundary: { checkEveryTotal: true, notOn: false, 'not a key': true } }),
  'Application/agent-guides/STREET-METHODOLOGY.md': '# Guide\n\n1. **Frame the question.** Write down what must be decided first.\n- short\n',
  'Application/models/huge.gguf': 'not read',
});

describe('bringing the earlier advisory app into Atlas', () => {
  it('turns each part into the right kind of record, all under the chosen subject', () => {
    const plan = planAdvisoryImport(files(), T, NOW);
    expect(plan.counts).toEqual({ capsules: 1, retiredCapsules: 1, marketFacts: 1, formulas: 1, examples: 1, methodSteps: 2, guideLessons: 1, feedback: 1, questions: 1 });
    expect(plan.records.every((r: any) => !('topic' in r) || r.topic === T)).toBe(true);
    expect(plan.questions).toEqual(['How should a bakery phase in a price rise for regular customers?']);
    expect(plan.skipped.some((s) => /not an accepted/.test(s))).toBe(true);
    expect(plan.skipped.some((s) => /line 2: not valid JSON/.test(s))).toBe(true);
    expect(describeAdvisoryImport(plan.counts)).toContain('1 finding');
  });

  it('never imports anything as verified, keeps caution notes, and files a superseded finding as history', () => {
    const claims = planAdvisoryImport(files(), T, NOW).records.filter((r) => r.recordType === 'claim') as any[];
    expect(claims.some((c) => c.status === 'verified')).toBe(false);
    const live = claims.find((c) => c.id === `street:${hash('a')}`);
    expect(live.status).toBe('candidate');
    expect(live.uncertainty).toMatch(/caution/);
    expect(live.uncertainty).toMatch(/time-sensitive/);
    expect(live.citations[0].passage).toContain('repeat orders fell');
    expect(claims.find((c) => c.id === `street:${hash('b')}`).status).toBe('superseded');
    const market = claims.find((c) => c.id === 'street:market:example-sell-through');
    expect(market.citations[0]).toMatchObject({ url: 'https://example.com/survey', retrieved_at: '2026-01-01' });
  });

  it('keeps made-up practice cases out of the facts, marked as made up', () => {
    const plan = planAdvisoryImport(files(), T, NOW);
    const example = plan.records.find((r: any) => r.recordType === 'playbook' && r.kind === 'example') as any;
    expect(example.text).toMatch(/^Made-up practice case, not market evidence/);
    expect(plan.records.filter((r: any) => r.recordType === 'claim').some((c: any) => /41 \/ 50/.test(c.claim))).toBe(false);
  });

  it('writes into the ledger once: importing the same export again adds nothing', () => {
    const db = memoryKnowledgeDb();
    const plan = planAdvisoryImport(files(), T, NOW);
    const first = importLedger(db, plan.records);
    expect(first.added).toBe(plan.records.length);
    expect(importLedger(db, planAdvisoryImport(files(), T, '2027-01-01T00:00:00.000Z').records).added).toBe(0);
    const book = new Playbook(db).list(T);
    expect(book.map((b) => b.kind).sort()).toEqual(['checklist', 'example', 'formula', 'pitfall', 'strategy']);
    expect(book.every((b) => b.source.startsWith('imported: the earlier advisory app'))).toBe(true);
    expect(new MemoryLedger(db).recentExperience(T)).toHaveLength(1);
  });

  it('refuses files that are not from the earlier advisory app, and a missing subject', () => {
    expect(() => planAdvisoryImport({ 'notes.txt': 'hello' }, T)).toThrow(/No earlier advisory app knowledge was found here/);
    expect(() => planAdvisoryImport(files(), '  ')).toThrow(/subject/);
  });

  it('reads the knowledge ZIP that the app\'s dashboard already exports, with its lifecycle marks', () => {
    const bundle = {
      'manifest.json': JSON.stringify({ schemaVersion: 2, bundleType: 'legacy-advisory-knowledge-bundle', records: [hash('a')], artifacts: [],
        lifecycleEntries: [{ capsuleId: hash('a'), classification: 'HYPOTHESIS', retrievalState: 'ACTIVE' }] }),
      [`records/${hash('a')}.json`]: capsule(hash('a')),
    };
    const plan = planAdvisoryImport(bundle, T, NOW);
    expect(plan.counts.capsules).toBe(1);
    const claim = plan.records.find((r: any) => r.id === `street:${hash('a')}`) as any;
    expect(claim.status).toBe('candidate');
    expect(claim.uncertainty).toMatch(/hypothesis/);
  });

  it('counts a capsule once when the folder holds two copies of it', () => {
    const both = { ...files(), [`AdvisoryData/learner-scopes/default/learning/knowledge/records/${hash('a')}.json`]: capsule(hash('a')) };
    const plan = planAdvisoryImport(both, T, NOW);
    expect(plan.counts.capsules).toBe(1);
    expect(plan.records.filter((r: any) => r.id === `street:${hash('a')}`)).toHaveLength(1);
  });

  it('walks a the app folder, reading only its knowledge files and never entering model or runtime folders', async () => {
    const { readAdvisoryFolder } = require('../../../src/learning/advisoryImportZip');
    const tree: Record<string, string[]> = {
      '/drive': ['AdvisoryData/', 'Runtime/', 'models/', 'README.txt'],
      '/drive/AdvisoryData': ['learning/'],
      '/drive/AdvisoryData/learning': ['knowledge/'],
      '/drive/AdvisoryData/learning/knowledge': ['records/', 'lifecycle-index.json'],
      '/drive/AdvisoryData/learning/knowledge/records': [`${hash('a')}.json`, 'notes.json'],
    };
    const entered: string[] = [];
    const fs = {
      readDir: async (dir: string) => { entered.push(dir); return (tree[dir] || []).map((n) => ({ name: n.replace(/\/$/, ''), path: `${dir}/${n.replace(/\/$/, '')}`, size: 10, isDirectory: () => n.endsWith('/') })); },
      readFile: async (p: string) => `read:${p}`,
    };
    const found = await readAdvisoryFolder('/drive/', fs);
    expect(Object.keys(found).sort()).toEqual([
      'AdvisoryData/learning/knowledge/lifecycle-index.json',
      `AdvisoryData/learning/knowledge/records/${hash('a')}.json`,
    ]);
    expect(entered.some((d) => /Runtime|models/.test(d))).toBe(false);
  });
});

describe('odd values in the earlier advisory app files', () => {
  it('skips lists that are not lists, and nulls inside them, instead of stopping the import', () => {
    const odd = {
      'AdvisoryData/school/street-school.json': JSON.stringify({ formulaLibrary: 'none', marketData: [null, 3], practiceProblems: { a: 1 }, }),
      'AdvisoryData/methodology.json': JSON.stringify({ stages: [null, { name: 'Check', controllerGate: 'Add it up twice', }] }),
      'AdvisoryData/evolution/question-ledger.json': JSON.stringify({ questions: [null, { status: 'approved', question: 'What is a fair rate?' }] }),
    };
    const plan = planAdvisoryImport(odd, 'Law firm pricing', '2026-12-14T00:00:00.000Z');
    expect(plan.questions).toEqual(['What is a fair rate?']);
    expect(plan.records.some((r: any) => r.recordType === 'playbook' && /Add it up twice/.test(r.text))).toBe(true);
  });

  it('reads an older export that names the bundle and the decision after its own app and person', () => {
    const id = hash('d');
    const older = {
      [`records/${id}.json`]: capsule(id, { review: { robinDecision: 'ACCEPT_WITH_CAUTION' } }),
      'manifest.json': JSON.stringify({ bundleType: 'maple-advisory-knowledge-bundle', lifecycleEntries: [{ capsuleId: id, retrievalState: 'ACTIVE' }] }),
    };
    const claim = planAdvisoryImport(older, T, NOW).records.find((r: any) => r.id === `street:${id}`) as any;
    expect(claim.uncertainty).toMatch(/use with caution/);
  });
});
