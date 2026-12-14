import { describeStreetImport, planStreetImport } from '../../../src/learning/streetImport';
import { importLedger } from '../../../src/learning/knowledgePorting';
import { Playbook } from '../../../src/learning/playbook';
import { MemoryLedger } from '../../../src/learning/memoryLedger';
import { memoryKnowledgeDb } from '../../harness/memoryKnowledgeDb';

const T = 'Law-firm pricing';
const NOW = '2026-12-14T00:00:00.000Z';
const hash = (c: string) => c.repeat(64);
const capsule = (id: string, over: Record<string, unknown> = {}) => JSON.stringify({
  schemaVersion: 1, capsuleId: id, status: 'accepted', createdAt: '2026-10-01T00:00:00Z',
  core: { question: 'Does a 5% rate rise lower realization?', evidence: ['Firm data: realization fell from 91% to 88% after the last rise.'], finding: 'Realization fell three points after the last rise.', uncertainty: 'One firm, one year.', nextAction: 'Track it monthly.' },
  review: { louisDecision: 'ACCEPT', caineGate: 'PASS' }, ...over,
});
const files = (): Record<string, string> => ({
  [`StreetAdvisoryData/learning/knowledge/records/${hash('a')}.json`]: capsule(hash('a')),
  [`StreetAdvisoryData/learning/knowledge/records/${hash('b')}.json`]: capsule(hash('b'), { core: { question: 'Old question about rates?', finding: 'An old finding.', evidence: [] } }),
  [`StreetAdvisoryData/learning/knowledge/records/${hash('c')}.json`]: capsule(hash('c'), { status: 'rejected' }),
  'StreetAdvisoryData/learning/knowledge/lifecycle-index.json': JSON.stringify({ schemaVersion: 1, entries: [
    { capsuleId: hash('a'), classification: 'TIME_SENSITIVE', retrievalState: 'CAUTION' },
    { capsuleId: hash('b'), classification: 'CURRENT', retrievalState: 'SUPERSEDED', supersededBy: hash('a') },
  ] }),
  'StreetAdvisoryData/learning/feedback/outcomes.jsonl': `${JSON.stringify({ recordedAt: '2026-11-01T00:00:00Z', reportId: 'R-7', sourceType: 'client-feedback', outcome: 'adopted', rating: 4, feedback: 'Used the tiered rate plan.' })}\nnot json\n`,
  'StreetAdvisoryData/learning/evolution/ledger.json': JSON.stringify({ questions: [
    { question: 'How should a firm phase in a rate increase for legacy clients?', status: 'approved' },
    { question: 'Is this still waiting for review?', status: 'awaiting-judge' },
  ] }),
  'Application/data/street-school.json': JSON.stringify({
    marketSnapshotAsOf: '2026-08-28',
    formulaLibrary: [{ id: 'utilization', name: 'Utilization rate', formula: 'billable_hours / available_hours', definition: 'Share of available time billed.', cautions: ['Use the same denominator.'] }],
    marketData: [{ id: 'clio-2025-utilization', metric: 'Average utilization rate', value: 38, unit: 'percent', period: '2025', geography: 'United States', sourceName: 'Clio Legal Trends benchmarks', sourceUrl: 'https://www.clio.com/resources/legal-trends/benchmarks/', published: '2025', retrieved: '2026-08-28', caveat: 'Platform-derived benchmark.' }],
    practiceProblems: [{ id: 'SA-P001', synthetic: true, prompt: 'A lawyer has 40 available hours and bills 11.2. What is utilization?', workedAnswer: 'Utilization = 11.2 / 40 = 28.0%.', commonErrors: ['denominator'] }],
  }),
  'Application/data/methodology.default.json': JSON.stringify({ stages: [{ id: 'scope', name: 'Scope the decision', controllerGate: 'Define the decision and the unknowns before analysis.' }], truthBoundary: { missingEvidenceRemainsUnknown: true, notARule: true } }),
  'Application/agent-guides/STREET-METHODOLOGY.md': '# Street\n\n1. **Scope the decision.** State the decision and its unknowns.\n- short\n',
  'Application/models/huge.gguf': 'not read',
});

describe('bringing Street Advisory into Atlas', () => {
  it('turns each part into the right kind of record, all under the chosen subject', () => {
    const plan = planStreetImport(files(), T, NOW);
    expect(plan.counts).toEqual({ capsules: 1, retiredCapsules: 1, marketFacts: 1, formulas: 1, examples: 1, methodSteps: 2, guideLessons: 1, feedback: 1, questions: 1 });
    expect(plan.records.every((r: any) => !('topic' in r) || r.topic === T)).toBe(true);
    expect(plan.questions).toEqual(['How should a firm phase in a rate increase for legacy clients?']);
    expect(plan.skipped.some((s) => /not an accepted/.test(s))).toBe(true);
    expect(plan.skipped.some((s) => /line 2: not valid JSON/.test(s))).toBe(true);
    expect(describeStreetImport(plan.counts)).toContain('1 finding');
  });

  it('never imports anything as verified, keeps caution notes, and files a superseded finding as history', () => {
    const claims = planStreetImport(files(), T, NOW).records.filter((r) => r.recordType === 'claim') as any[];
    expect(claims.some((c) => c.status === 'verified')).toBe(false);
    const live = claims.find((c) => c.id === `street:${hash('a')}`);
    expect(live.status).toBe('candidate');
    expect(live.uncertainty).toMatch(/caution/);
    expect(live.uncertainty).toMatch(/time-sensitive/);
    expect(live.citations[0].passage).toContain('realization fell');
    expect(claims.find((c) => c.id === `street:${hash('b')}`).status).toBe('superseded');
    const market = claims.find((c) => c.id === 'street:market:clio-2025-utilization');
    expect(market.citations[0]).toMatchObject({ url: 'https://www.clio.com/resources/legal-trends/benchmarks/', retrieved_at: '2026-08-28' });
  });

  it('keeps made-up practice cases out of the facts, marked as made up', () => {
    const plan = planStreetImport(files(), T, NOW);
    const example = plan.records.find((r: any) => r.recordType === 'playbook' && r.kind === 'example') as any;
    expect(example.text).toMatch(/^Made-up practice case, not market evidence/);
    expect(plan.records.filter((r: any) => r.recordType === 'claim').some((c: any) => /11\.2/.test(c.claim))).toBe(false);
  });

  it('writes into the ledger once: importing the same export again adds nothing', () => {
    const db = memoryKnowledgeDb();
    const plan = planStreetImport(files(), T, NOW);
    const first = importLedger(db, plan.records);
    expect(first.added).toBe(plan.records.length);
    expect(importLedger(db, planStreetImport(files(), T, '2027-01-01T00:00:00.000Z').records).added).toBe(0);
    const book = new Playbook(db).list(T);
    expect(book.map((b) => b.kind).sort()).toEqual(['checklist', 'example', 'formula', 'pitfall', 'strategy']);
    expect(book.every((b) => b.source.startsWith('imported: Street Advisory'))).toBe(true);
    expect(new MemoryLedger(db).recentExperience(T)).toHaveLength(1);
  });

  it('refuses files that are not from Street Advisory, and a missing subject', () => {
    expect(() => planStreetImport({ 'notes.txt': 'hello' }, T)).toThrow(/No Street Advisory knowledge was found here/);
    expect(() => planStreetImport(files(), '  ')).toThrow(/subject/);
  });

  it('reads the knowledge ZIP that Street\'s dashboard already exports, with its lifecycle marks', () => {
    const bundle = {
      'manifest.json': JSON.stringify({ schemaVersion: 2, bundleType: 'street-advisory-knowledge-bundle', records: [hash('a')], artifacts: [],
        lifecycleEntries: [{ capsuleId: hash('a'), classification: 'HYPOTHESIS', retrievalState: 'ACTIVE' }] }),
      [`records/${hash('a')}.json`]: capsule(hash('a')),
    };
    const plan = planStreetImport(bundle, T, NOW);
    expect(plan.counts.capsules).toBe(1);
    const claim = plan.records.find((r: any) => r.id === `street:${hash('a')}`) as any;
    expect(claim.status).toBe('candidate');
    expect(claim.uncertainty).toMatch(/hypothesis/);
  });

  it('counts a capsule once when the folder holds two copies of it', () => {
    const both = { ...files(), [`StreetAdvisoryData/learner-scopes/default/learning/knowledge/records/${hash('a')}.json`]: capsule(hash('a')) };
    const plan = planStreetImport(both, T, NOW);
    expect(plan.counts.capsules).toBe(1);
    expect(plan.records.filter((r: any) => r.id === `street:${hash('a')}`)).toHaveLength(1);
  });

  it('walks a Street folder, reading only its knowledge files and never entering model or runtime folders', async () => {
    const { readStreetFolder } = require('../../../src/learning/streetImportZip');
    const tree: Record<string, string[]> = {
      '/drive': ['StreetAdvisoryData/', 'Runtime/', 'models/', 'README.txt'],
      '/drive/StreetAdvisoryData': ['learning/'],
      '/drive/StreetAdvisoryData/learning': ['knowledge/'],
      '/drive/StreetAdvisoryData/learning/knowledge': ['records/', 'lifecycle-index.json'],
      '/drive/StreetAdvisoryData/learning/knowledge/records': [`${hash('a')}.json`, 'notes.json'],
    };
    const entered: string[] = [];
    const fs = {
      readDir: async (dir: string) => { entered.push(dir); return (tree[dir] || []).map((n) => ({ name: n.replace(/\/$/, ''), path: `${dir}/${n.replace(/\/$/, '')}`, size: 10, isDirectory: () => n.endsWith('/') })); },
      readFile: async (p: string) => `read:${p}`,
    };
    const found = await readStreetFolder('/drive/', fs);
    expect(Object.keys(found).sort()).toEqual([
      'StreetAdvisoryData/learning/knowledge/lifecycle-index.json',
      `StreetAdvisoryData/learning/knowledge/records/${hash('a')}.json`,
    ]);
    expect(entered.some((d) => /Runtime|models/.test(d))).toBe(false);
  });
});

describe('odd values in Street Advisory files', () => {
  it('skips lists that are not lists, and nulls inside them, instead of stopping the import', () => {
    const odd = {
      'StreetAdvisoryData/school/street-school.json': JSON.stringify({ formulaLibrary: 'none', marketData: [null, 3], practiceProblems: { a: 1 }, }),
      'StreetAdvisoryData/methodology.json': JSON.stringify({ stages: [null, { name: 'Check', controllerGate: 'Add it up twice', }] }),
      'StreetAdvisoryData/evolution/question-ledger.json': JSON.stringify({ questions: [null, { status: 'approved', question: 'What is a fair rate?' }] }),
    };
    const plan = planStreetImport(odd, 'Law firm pricing', '2026-12-14T00:00:00.000Z');
    expect(plan.questions).toEqual(['What is a fair rate?']);
    expect(plan.records.some((r: any) => r.recordType === 'playbook' && /Add it up twice/.test(r.text))).toBe(true);
  });
});
