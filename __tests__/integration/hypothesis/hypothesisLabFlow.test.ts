/** End-to-end store flow: protocol lock -> CSV import -> test -> report -> reproduce -> paper test ledger. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initialHypothesisData, useHypothesisStore } from '../../../src/hypothesis/store';
import { defaultEvalConfig } from '../../../src/hypothesis/protocol';
import { localDateKey, paperSummary, planPaperRun } from '../../../src/hypothesis/paperLedger';

function pad(n: number): string { return String(n).padStart(2, '0'); }
function monthDate(i: number): string { return `${2020 + Math.floor(i / 12)}-${pad((i % 12) + 1)}-01`; }

function tradingCsv(rows = 60): string {
  const lines = ['date,spread,momentum,ret,available'];
  for (let i = 0; i < rows; i++) {
    const spread = Math.sin(i * 0.7) + i * 0.01;
    const momentum = Math.cos(i * 0.4);
    const ret = 0.002 + (spread > 0 ? 0.012 : -0.011) + 0.0007 * Math.sin(i * 2.3);
    lines.push(`${monthDate(i)},${spread.toFixed(4)},${momentum.toFixed(4)},${ret.toFixed(5)},${monthDate(i)}`);
  }
  return `${lines.join('\n')}\n`;
}

const NOW = '2026-01-02T00:00:00.000Z';

function setupProtocolAndData(): { runId: string } {
  const store = useHypothesisStore.getState();
  store.applyTemplate('term-spread');
  useHypothesisStore.getState().setDraft({ title: 'Own spread test', baseline: 'ridge', hypothesis: 'Higher spread predicts higher next-month return.' });
  const locked = useHypothesisStore.getState().lockProtocol(NOW);
  expect(locked).toEqual({ ok: true });
  const imported = useHypothesisStore.getState().importDataset({
    text: tradingCsv(), fileName: 'own-spread.csv', source: { source: 'Own spread file', license: 'CC0', asOf: '2026-01-01', revision: 'v1' },
  });
  expect(imported).toEqual({ ok: true });
  const state = useHypothesisStore.getState();
  expect(state.dataset?.source.license).toBe('CC0');
  const config = { ...defaultEvalConfig(state.dataset!, state.protocol!.baseline), target: 'ret', features: ['spread', 'momentum'], availabilityColumn: 'available' };
  state.setConfig(config);
  const ran = useHypothesisStore.getState().runEvaluation(NOW);
  expect(ran.ok).toBe(true);
  expect(ran.runId).toBeTruthy();
  return { runId: ran.runId! };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  useHypothesisStore.setState(initialHypothesisData());
});

describe('Hypothesis Lab store flow', () => {
  it('locks a protocol, imports data, runs, saves an editable report and reproduces it', () => {
    const { runId } = setupProtocolAndData();
    const state = useHypothesisStore.getState();
    expect(state.runs).toHaveLength(1);
    expect(state.activeRunId).toBe(runId);
    expect(state.runs[0].protocolVersion).toBe(1);
    expect(state.runs[0].name).toBe('Own spread test');
    expect(state.runs[0].reportDraft).toMatch(/# Own spread test/);
    expect(state.runs[0].reportDraft).toMatch(/PAPER TRADING ONLY/);
    expect(state.runs[0].result.manifest).toMatchObject({ dataHash: state.dataset?.hash, evaluatedAt: NOW, protocolVersion: 1 });
    expect(state.runs[0].result.manifest?.source.license).toBe('CC0');

    const originalReport = state.runs[0].result.report;
    state.updateReport(runId, 'My own conclusions. Failed hypotheses are useful.');
    expect(useHypothesisStore.getState().runs[0].reportDraft).toBe('My own conclusions. Failed hypotheses are useful.');
    expect(useHypothesisStore.getState().runs[0].result.report).toBe(originalReport);

    const check = useHypothesisStore.getState().reproduceRun(runId);
    expect(check.reproducible).toBe(true);
    expect(check.differences).toEqual([]);
    useHypothesisStore.getState().renameRun(runId, '  Spread rerun  ');
    expect(useHypothesisStore.getState().runs[0].name).toBe('Spread rerun');
  });

  it('refuses to evaluate an edited protocol until a new revision is locked, and keeps old runs reproducible', () => {
    const { runId } = setupProtocolAndData();
    const store = useHypothesisStore.getState();
    store.editProtocol();
    useHypothesisStore.getState().setDraft({ prediction: 'A new prediction.' });
    expect(useHypothesisStore.getState().runEvaluation(NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/Lock the new revision/) });
    expect(useHypothesisStore.getState().reproduceRun(runId).reproducible).toBe(true);

    useHypothesisStore.getState().setDraft({ title: '' });
    expect(useHypothesisStore.getState().lockProtocol(NOW).ok).toBe(false);
    useHypothesisStore.getState().setDraft({ title: 'Revised spread test' });
    expect(useHypothesisStore.getState().lockProtocol('2026-02-01T00:00:00.000Z')).toEqual({ ok: true });
    expect(useHypothesisStore.getState().protocol?.version).toBe(2);
    expect(useHypothesisStore.getState().protocol?.revisedFrom).toBe(useHypothesisStore.getState().runs[0].protocolId);
    const second = useHypothesisStore.getState().runEvaluation('2026-02-01T00:00:00.000Z');
    expect(second.ok).toBe(true);
    const runs = useHypothesisStore.getState().runs;
    expect(runs.map((r) => r.protocolVersion)).toEqual([2, 1]);
    expect(runs[1].reportDraft).toMatch(/# Own spread test/);
    // Relocking the same words does not make another version.
    useHypothesisStore.getState().editProtocol();
    expect(useHypothesisStore.getState().lockProtocol('2026-02-02T00:00:00.000Z')).toEqual({ ok: true });
    expect(useHypothesisStore.getState().protocol?.version).toBe(2);
  });

  it('blocks wrong data on reproduce and paper freeze until the original CSV is imported again', () => {
    const { runId } = setupProtocolAndData();
    const other = tradingCsv(59);
    expect(useHypothesisStore.getState().importDataset({ text: other, fileName: 'other.csv' })).toEqual({ ok: true });
    expect(useHypothesisStore.getState().reproduceRun(runId).differences.join(' ')).toMatch(/not the same file/i);
    expect(useHypothesisStore.getState().startPaperExperiment(runId)).toMatchObject({ ok: false, error: expect.stringMatching(/same data file/) });

    expect(useHypothesisStore.getState().importDataset({ text: tradingCsv(), fileName: 'own-spread.csv' })).toEqual({ ok: true });
    expect(useHypothesisStore.getState().reproduceRun(runId).reproducible).toBe(true);
    useHypothesisStore.getState().setSource({ license: 'CC-BY-4.0' });
    expect(useHypothesisStore.getState().dataset?.source.license).toBe('CC-BY-4.0');
  });

  it('rejects bad imports and missing inputs with plain messages', () => {
    expect(useHypothesisStore.getState().runEvaluation(NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/Import a CSV/) });
    expect(useHypothesisStore.getState().importDataset({ text: 'PK\u0003\u0004binary' })).toMatchObject({ ok: false, error: expect.stringMatching(/XLSX/) });
    expect(useHypothesisStore.getState().lockProtocol(NOW)).toMatchObject({ ok: false, error: expect.stringMatching(/Complete every protocol field/) });
    expect(useHypothesisStore.getState().applyTemplate('unknown')).toBeUndefined();
    useHypothesisStore.getState().applyTemplate('blank');
    expect(useHypothesisStore.getState().draft.title).toBe('');
    expect(useHypothesisStore.getState().deleteRun('missing')).toBeUndefined();
    expect(useHypothesisStore.getState().reproduceRun('missing')).toMatchObject({ reproducible: false, differences: ['That saved run no longer exists.'] });
  });

  it('starts a frozen paper test, records predictions once and scores only when truth is available', () => {
    const { runId } = setupProtocolAndData();
    const started = useHypothesisStore.getState().startPaperExperiment(runId, '2026-01-03T00:00:00.000Z');
    expect(started.ok).toBe(true);
    expect(started.experimentId).toBeTruthy();
    const experimentId = started.experimentId!;
    const experiment = useHypothesisStore.getState().paperExperiments[0];
    expect(experiment.protocolId).toMatch(/^proto-/);
    expect(experiment).toMatchObject({ target: 'ret', features: ['spread', 'momentum'], dateColumn: 'date', availabilityColumn: 'available' });
    expect(experiment.frozen.kind).toBe('ridge');
    expect(useHypothesisStore.getState().schedule.enabled).toBe(false);

    const observations = 'date,available,spread,momentum\n2026-01-05,2026-01-05,1.0,0.5\n2026-01-06,2026-01-06,1.2,0.4\n2026-01-07,2026-01-15,1.3,0.3\n';
    const first = useHypothesisStore.getState().runManualPaper({ experimentId, observationsText: observations, runDateKey: '2026-01-10', now: '2026-01-10T09:00:00.000Z' });
    expect(first).toMatchObject({ ok: true, message: 'Paper ledger: added 2 predictions and 0 scores.' });
    expect(first.reasons.join(' ')).toMatch(/not available by 2026-01-10/);
    const ledgerAfterFirst = useHypothesisStore.getState().ledger;
    const predictionEvents = ledgerAfterFirst.filter((e) => e.type === 'prediction');
    expect(predictionEvents.map((e) => (e as any).dateKey)).toEqual(['2026-01-05', '2026-01-06']);
    expect(ledgerAfterFirst.some((e) => e.type === 'run')).toBe(true);

    const duplicate = useHypothesisStore.getState().runManualPaper({ experimentId, observationsText: observations, runDateKey: '2026-01-10', now: '2026-01-10T10:00:00.000Z' });
    expect(duplicate.ok).toBe(true);
    expect(duplicate.message).toMatch(/added 0 predictions and 0 scores/);
    expect(duplicate.reasons.join(' ')).toMatch(/already in the ledger/);
    expect(useHypothesisStore.getState().ledger.length).toBeGreaterThan(ledgerAfterFirst.length);
    expect(useHypothesisStore.getState().ledger.slice(0, ledgerAfterFirst.length)).toEqual(ledgerAfterFirst);

    const truths = 'date,available,ret\n2026-01-05,2026-01-15,0.02\n';
    const early = useHypothesisStore.getState().runManualPaper({ experimentId, truthText: truths, runDateKey: '2026-01-10', now: '2026-01-10T11:00:00.000Z' });
    expect(early.ok).toBe(true);
    expect(early.message).toMatch(/added 0 predictions and 0 scores/);
    expect(early.reasons.join(' ')).toMatch(/not available until 2026-01-15/);
    expect(useHypothesisStore.getState().ledger.filter((e) => e.type === 'score')).toHaveLength(0);

    const late = useHypothesisStore.getState().runManualPaper({ experimentId, truthText: truths, runDateKey: '2026-01-20', now: '2026-01-20T09:00:00.000Z' });
    expect(late.ok).toBe(true);
    expect(late.message).toBe('Paper ledger: added 0 predictions and 1 score.');
    const ledger = useHypothesisStore.getState().ledger;
    const scores = ledger.filter((e) => e.type === 'score');
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({ predictionId: `${experimentId}-2026-01-05`, actual: 0.02, groundTruthAsOf: '2026-01-15', scoredAt: '2026-01-20T09:00:00.000Z' });

    const summary = paperSummary({ ledger, dayKey: '2026-01-20', experimentId });
    expect(summary).toMatchObject({ total: 2, settled: 1, pending: 1, dueToday: 1, settledToday: 1 });
    expect(summary.rows[0].prediction.dateKey).toBe('2026-01-06');
    expect(summary.rows[1].score?.actual).toBe(0.02);

    expect(useHypothesisStore.getState().runManualPaper({ experimentId: 'missing', observationsText: observations, runDateKey: '2026-01-10' })).toMatchObject({ ok: false });
    expect(useHypothesisStore.getState().runManualPaper({ experimentId, observationsText: 'date,x\n2026-01-05,1\n', runDateKey: '2026-01-10' }).ok).toBe(false);
    expect(useHypothesisStore.getState().runManualPaper({ experimentId, truthText: 'PK\u0003\u0004', runDateKey: '2026-01-10' }).ok).toBe(false);
    expect(useHypothesisStore.getState().runManualPaper({ experimentId, observationsText: observations, runDateKey: '2026-13-40' })).toMatchObject({ ok: false, message: expect.stringMatching(/YYYY-MM-DD/) });
    expect(useHypothesisStore.getState().runManualPaper({ experimentId, runDateKey: '2026-01-10' })).toMatchObject({ ok: false, message: expect.stringMatching(/Add observations or ground truth/) });

    // Schedule controls: opt in, pause, stop, and time zone.
    const store = useHypothesisStore.getState();
    store.setSchedule({ timezone: 'America/New_York', runAtLocal: '08:30' });
    expect(useHypothesisStore.getState().schedule).toMatchObject({ timezone: 'America/New_York', runAtLocal: '08:30', enabled: false });
    expect(planPaperRun({ now: new Date('2026-01-10T13:30:00Z'), schedule: useHypothesisStore.getState().schedule, online: true })).toMatchObject({ action: 'skip', reason: 'disabled' });
    store.setScheduleMode('on');
    expect(useHypothesisStore.getState().schedule).toMatchObject({ enabled: true, paused: false });
    expect(planPaperRun({ now: new Date('2026-01-10T13:30:00Z'), schedule: useHypothesisStore.getState().schedule, online: true })).toMatchObject({ action: 'run', runDateKey: '2026-01-10' });
    store.setScheduleMode('paused');
    expect(planPaperRun({ now: new Date('2026-01-10T13:30:00Z'), schedule: useHypothesisStore.getState().schedule, online: true })).toMatchObject({ action: 'skip', reason: 'paused by the person' });
    store.setScheduleMode('off');
    expect(useHypothesisStore.getState().schedule).toMatchObject({ enabled: false, paused: false });
    expect(localDateKey(new Date('2026-01-10T13:30:00Z'), 'America/New_York')).toBe('2026-01-10');

    // Deleting the saved run leaves the append-only paper ledger intact.
    const before = useHypothesisStore.getState().ledger;
    useHypothesisStore.getState().deleteRun(runId);
    expect(useHypothesisStore.getState().runs).toHaveLength(0);
    expect(useHypothesisStore.getState().ledger).toEqual(before);
    expect(useHypothesisStore.getState().paperExperiments).toHaveLength(1);
  });

  it('handles saved-run limits and clear errors for a missing dataset or failed freeze', () => {
    useHypothesisStore.getState().applyTemplate('term-spread');
    useHypothesisStore.getState().setDraft({ baseline: 'ridge' });
    expect(useHypothesisStore.getState().lockProtocol(NOW).ok).toBe(true);
    expect(useHypothesisStore.getState().startPaperExperiment('missing')).toMatchObject({ ok: false, error: expect.stringMatching(/Run an evaluation first/) });

    expect(useHypothesisStore.getState().importDataset({ text: tradingCsv(), fileName: 'own.csv' }).ok).toBe(true);
    const state = useHypothesisStore.getState();
    state.setConfig({ ...defaultEvalConfig(state.dataset!, 'ridge'), target: 'ret', features: ['spread', 'momentum'], availabilityColumn: 'available' });
    for (let i = 0; i < 13; i++) {
      const ran = useHypothesisStore.getState().runEvaluation(`2026-01-02T00:00:0${i % 10}.000Z`);
      expect(ran.ok).toBe(true);
    }
    expect(useHypothesisStore.getState().runs).toHaveLength(12);
    expect(useHypothesisStore.getState().activeRunId).toBe(useHypothesisStore.getState().runs[0].id);
    const run = useHypothesisStore.getState().runs[0];
    const started = useHypothesisStore.getState().startPaperExperiment(run.id);
    expect(started.ok).toBe(true);
    expect(useHypothesisStore.getState().runEvaluation(NOW).ok).toBe(true);
    // Stored runs can be deleted; setActiveRun moves the report selection.
    const another = useHypothesisStore.getState().runs[1] ?? run;
    useHypothesisStore.getState().setActiveRun(another.id);
    expect(useHypothesisStore.getState().activeRunId).toBe(another.id);
    useHypothesisStore.getState().deleteRun(run.id);
    expect(useHypothesisStore.getState().runs).toHaveLength(11);
  });

  it('survives a failed freeze input after a dataset change', () => {
    const { runId } = setupProtocolAndData();
    expect(useHypothesisStore.getState().importDataset({ text: 'date,ret,available\n2020-01-01,0.1,2020-01-01\n2020-02-01,0.2,2020-02-01\n', fileName: 'tiny.csv' }).ok).toBe(true);
    expect(useHypothesisStore.getState().startPaperExperiment(runId)).toMatchObject({ ok: false });
    expect(useHypothesisStore.getState().reproduceRun(runId).differences.join(' ')).toMatch(/not the same file/i);
  });
});
