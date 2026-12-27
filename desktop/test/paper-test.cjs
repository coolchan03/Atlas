'use strict';
/**
 * Windows daily paper-test helper (S3-02): fixed Task Scheduler argv, DST-safe plan, backoff, catch-up once,
 * single-instance lock, append-only JSONL ledger with crash-damaged line handling and file runner. No network.
 * Run: node desktop/test/paper-test.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const paper = require('../lib/paperTest.cjs');

const at = (iso) => new Date(iso);
const baseSchedule = { enabled: true, paused: false, timezone: 'UTC', runAtLocal: '09:00', failures: 0 };

function checkTaskArgs() {
  const args = paper.buildScheduledTaskArgs({ taskName: 'Atlas Paper Test', nodePath: 'C:\\Program Files\\nodejs\\node.exe', scriptPath: 'C:\\Atlas\\desktop\\lib\\paperTest.cjs', configPath: 'C:\\Atlas Data\\paper.json', runAt: '08:30' });
  assert.deepEqual(args.slice(0, 8), ['/Create', '/TN', 'Atlas Paper Test', '/SC', 'DAILY', '/ST', '08:30', '/TR']);
  assert.equal(args[8], '"C:\\Program Files\\nodejs\\node.exe" "C:\\Atlas\\desktop\\lib\\paperTest.cjs" --config "C:\\Atlas Data\\paper.json"');
  assert.deepEqual(args.slice(9), ['/F']);
  assert.equal(paper.buildScheduledTaskArgs({ taskName: 'T', nodePath: 'node', scriptPath: 's', configPath: 'c', runAt: 'bad' })[6], '09:00');
  assert.throws(() => paper.buildScheduledTaskArgs({ taskName: 'bad;name', nodePath: 'node', scriptPath: 's', configPath: 'c' }), /Task name/);
  assert.throws(() => paper.buildScheduledTaskArgs({ taskName: 'ok', nodePath: 'node', scriptPath: 's', configPath: 'c" & calc' }), /cannot contain/);
  assert.throws(() => paper.buildScheduledTaskArgs({ taskName: 'ok', nodePath: 'node', scriptPath: 's', configPath: 'c\nrm' }), /cannot contain/);
  assert.deepEqual(paper.buildTaskControlArgs({ taskName: 'Atlas Paper Test', action: 'pause' }), ['/Change', '/TN', 'Atlas Paper Test', '/DISABLE']);
  assert.deepEqual(paper.buildTaskControlArgs({ taskName: 'Atlas Paper Test', action: 'resume' }), ['/Change', '/TN', 'Atlas Paper Test', '/ENABLE']);
  assert.deepEqual(paper.buildTaskControlArgs({ taskName: 'Atlas Paper Test', action: 'stop' }), ['/Delete', '/TN', 'Atlas Paper Test', '/F']);
  assert.throws(() => paper.buildTaskControlArgs({ taskName: 'ok', action: 'run-shell' }), /pause, resume or stop/);
  assert.throws(() => paper.buildTaskControlArgs({ taskName: 'x&y', action: 'pause' }), /Task name/);
}

function checkArgs() {
  assert.deepEqual(paper.parseCliArgs(['--config', 'cfg.json', '--now', '2026-01-10T09:00:00Z', '--offline', '1']), { config: 'cfg.json', now: '2026-01-10T09:00:00Z', offline: '1' });
  assert.throws(() => paper.parseCliArgs(['--exec', 'calc']), /Unknown paper-test flag/);
  assert.throws(() => paper.parseCliArgs(['--config']), /needs a value/);
  assert.throws(() => paper.parseCliArgs(['--config', '--now']), /needs a value/);
  assert.throws(() => paper.parseCliArgs(['run']), /Unknown paper-test flag/);
}

function checkPlanAndTime() {
  assert.equal(paper.isDateKey('2026-02-28'), true);
  assert.equal(paper.isDateKey('2026-02-30'), false);
  assert.equal(paper.isDateKey('2026-2-3'), false);
  assert.deepEqual(paper.localTimeParts(at('2026-07-15T13:00:00Z'), 'America/New_York'), { dateKey: '2026-07-15', minutes: 540 });
  assert.deepEqual(paper.localTimeParts(at('2026-01-15T14:00:00Z'), 'America/New_York'), { dateKey: '2026-01-15', minutes: 540 });
  assert.deepEqual(paper.localTimeParts(at('2026-03-08T12:00:00Z'), 'America/New_York'), { dateKey: '2026-03-08', minutes: 480 });
  assert.equal(paper.localDateKey(at('2026-03-09T03:30:00Z'), 'America/New_York'), '2026-03-08');
  assert.deepEqual(paper.localTimeParts(at('2026-07-15T13:00:00Z'), 'Not/AZone'), { dateKey: '2026-07-15', minutes: 780 });

  assert.equal(paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...baseSchedule, enabled: false }, online: true }).reason, 'disabled');
  assert.equal(paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...baseSchedule, paused: true }, online: true }).reason, 'paused by the person');
  assert.match(paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: baseSchedule, online: true, alreadyRunning: true }).reason, /still active/);
  assert.equal(paper.planPaperRun({ now: at('2026-01-10T08:59:00Z'), schedule: baseSchedule, online: true }).action, 'skip');
  assert.deepEqual({ ...paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: baseSchedule, online: true }), reason: '' }, { action: 'run', reason: '', runDateKey: '2026-01-10', catchUp: false });
  assert.equal(paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...baseSchedule, lastRunDateKey: '2026-01-10' }, online: true }).action, 'skip');
  assert.equal(paper.planPaperRun({ now: at('2026-01-15T05:00:00Z'), schedule: { ...baseSchedule, lastRunDateKey: '2026-01-08' }, online: true }).catchUp, true);
  assert.equal(paper.planPaperRun({ now: at('2026-01-15T05:00:00Z'), schedule: baseSchedule, online: true }).action, 'skip');

  const offline = paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...baseSchedule, failures: 2 }, online: false });
  assert.equal(offline.action, 'skip');
  assert.equal(offline.nextRetryAt, new Date(at('2026-01-10T09:00:00Z').getTime() + paper.backoffMs(2)).toISOString());
  assert.equal(paper.backoffMs(0), 15 * 60000);
  assert.equal(paper.backoffMs(99), 240 * 60000);
  const wait = paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: { ...baseSchedule, failures: 1, nextRetryAt: '2026-01-10T09:15:00Z' }, online: true });
  assert.equal(wait.reason, 'waiting before a retry');
  const retry = paper.planPaperRun({ now: at('2026-01-10T09:20:00Z'), schedule: { ...baseSchedule, failures: 1, nextRetryAt: '2026-01-10T09:15:00Z' }, online: true });
  assert.equal(retry.action, 'run');
  assert.equal(retry.reason, 'retry after a failed run');

  const plan = paper.planPaperRun({ now: at('2026-01-10T09:00:00Z'), schedule: baseSchedule, online: true });
  const failed = paper.recordPaperRunResult({ schedule: baseSchedule, plan, now: at('2026-01-10T09:01:00Z'), ok: false, message: 'disk full' });
  assert.deepEqual({ failures: failed.failures, lastError: failed.lastError, nextRetryAt: failed.nextRetryAt, lastRunDateKey: failed.lastRunDateKey }, { failures: 1, lastError: 'disk full', nextRetryAt: '2026-01-10T09:16:00.000Z', lastRunDateKey: undefined });
  const done = paper.recordPaperRunResult({ schedule: { ...failed, failures: 3, lastError: 'x' }, plan, now: at('2026-01-10T09:20:00Z'), ok: true });
  assert.equal(done.lastRunDateKey, '2026-01-10');
  assert.equal(done.failures, 0);
  assert.equal(done.nextRetryAt, undefined);
  assert.deepEqual([paper.setPaperScheduleMode({ ...baseSchedule, paused: true, failures: 2 }, 'on').paused, paper.setPaperScheduleMode(baseSchedule, 'paused').paused, paper.setPaperScheduleMode(baseSchedule, 'off').enabled], [false, true, false]);
}

function checkFrozen() {
  const ridge = { id: 'exp', features: ['x'], naiveBaseline: 1, frozen: { kind: 'ridge', means: [0], stds: [1], coefficients: [2], intercept: 1, residualQuantile: 0.1 } };
  assert.deepEqual(paper.predictFrozen(ridge, [0.5]), { predicted: 2, lower: 1.9, upper: 2.1 });
  const logistic = { id: 'exp2', features: ['x'], naiveBaseline: 0, frozen: { kind: 'logistic', means: [0], stds: [1], coefficients: [3], intercept: 0 } };
  const p = paper.predictFrozen(logistic, [1]);
  assert.equal(p.predicted, 1);
  assert.ok(p.probability > 0.9);
  assert.equal(paper.predictFrozen(logistic, [-1]).predicted, 0);
  const naive = { id: 'exp3', features: ['x'], naiveBaseline: 4, frozen: { kind: 'naive', lastValue: 4, residualQuantile: 0.5 } };
  assert.equal(paper.predictFrozen(naive, [9]).predicted, 4);
  const ma = { id: 'exp4', features: ['x'], naiveBaseline: 4, frozen: { kind: 'moving_average', window: 2, history: [2, 4], residualQuantile: 0 } };
  assert.equal(paper.predictFrozen(ma, [9]).predicted, 3);
  assert.throws(() => paper.predictFrozen(ridge, [1, 2]), /Expected 1 finite features/);
  assert.throws(() => paper.predictFrozen(ridge, [NaN]), /finite/);
}

function checkLedgerFiles(dir) {
  const file = path.join(dir, 'ledger.jsonl');
  paper.appendEvents(file, [{ a: 1 }, { b: 2 }]);
  assert.deepEqual(paper.readLedger(file), { events: [{ a: 1 }, { b: 2 }], warnings: [] });
  fs.appendFileSync(file, '{"partial":', 'utf8');
  const damaged = paper.readLedger(file);
  assert.equal(damaged.events.length, 2);
  assert.equal(damaged.warnings.length, 1);
  assert.match(damaged.warnings[0], /damaged ledger line 3/);
  paper.appendEvents(file, [{ c: 3 }]);
  const again = paper.readLedger(file);
  assert.equal(again.events.length, 3);
  assert.equal(again.events[2].c, 3);
  assert.match(fs.readFileSync(file, 'utf8'), /\{"a":1\}\n\{"b":2\}\n\{"partial":\n\{"c":3\}\n$/);
  const missing = paper.readLedger(path.join(dir, 'none.jsonl'));
  assert.deepEqual(missing, { events: [], warnings: [] });
  paper.appendEvents(path.join(dir, 'empty.jsonl'), []);
  assert.equal(fs.existsSync(path.join(dir, 'empty.jsonl')), false);
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value), 'utf8');
}

function checkRunner(dir) {
  const configPath = path.join(dir, 'paper.json');
  const schedulePath = path.join(dir, 'schedule.json');
  const ledgerPath = path.join(dir, 'run-ledger.jsonl');
  const lockPath = path.join(dir, 'paper.lock');
  const observationsPath = path.join(dir, 'observations.json');
  const truthsPath = path.join(dir, 'truths.json');
  const experiment = { id: 'exp', protocolId: 'proto', features: ['x'], target: 'y', naiveBaseline: 1, frozen: { kind: 'linear', means: [0], stds: [1], coefficients: [2], intercept: 1, residualQuantile: 0.2 } };
  writeJson(configPath, { experiment, scheduleFile: schedulePath, ledgerFile: ledgerPath, lockFile: lockPath, observationsFile: observationsPath, truthsFile: truthsPath });
  writeJson(schedulePath, baseSchedule);
  writeJson(observationsPath, [
    { dateKey: '2026-01-09', availableAt: '2026-01-09', features: [0.5] },
    { dateKey: '2026-01-10', availableAt: '2026-01-12', features: [1] },
    { dateKey: '2026-01-11', availableAt: '2026-01-11', features: [1] },
    { dateKey: 'bad', availableAt: '2026-01-09', features: [1] },
    { dateKey: '2026-01-09', availableAt: '2026-01-09', features: [1] },
    { dateKey: '2026-01-08', availableAt: '2026-01-08', features: [] },
  ]);
  writeJson(truthsPath, [
    { dateKey: '2026-01-09', actual: 2, availableAt: '2026-01-09' },
    { dateKey: '2026-01-09', actual: 2, availableAt: '2026-01-09' },
    { dateKey: '2026-01-11', actual: 3, availableAt: '2026-01-12' },
    { dateKey: '2026-01-10', actual: NaN, availableAt: '2026-01-12' },
    { dateKey: '2026-01-01', actual: 5, availableAt: '2026-01-01' },
  ]);
  const run = (now, extra = {}) => paper.runPaperFile({ configPath, now, online: true, ...extra });

  const first = run('2026-01-10T09:00:00Z');
  assert.equal(first.ran, true);
  assert.equal(first.addedPredictions, 1);
  assert.equal(first.addedScores, 1);
  const reasons = first.reasons.join(' ');
  assert.match(reasons, /after the run day/);
  assert.match(reasons, /not available by 2026-01-10/);
  assert.match(reasons, /invalid date/);
  assert.match(reasons, /already predicted/);
  assert.match(reasons, /Expected 1 finite features/);
  assert.match(reasons, /stays open/);
  assert.match(reasons, /no open prediction/);
  assert.equal(fs.existsSync(lockPath), false);
  assert.equal(JSON.parse(fs.readFileSync(schedulePath, 'utf8')).lastRunDateKey, '2026-01-10');

  const events = paper.readLedger(ledgerPath).events;
  assert.deepEqual(events.map((e) => e.type), ['prediction', 'score', 'run']);
  assert.equal(events[0].predicted, 2);
  assert.equal(events[0].lower, 1.8);
  assert.equal(events[1].predictionId, 'exp-2026-01-09');
  assert.equal(events[1].error, 0);
  assert.equal(events[1].directionHit, true);
  assert.equal(events[2].ok, true);

  const sameDay = run('2026-01-10T10:00:00Z');
  assert.equal(sameDay.ran, false);
  assert.equal(sameDay.plan.reason, 'already ran today');

  writeJson(observationsPath, [
    { dateKey: '2026-01-10', availableAt: '2026-01-12', features: [1] },
    { dateKey: '2026-01-11', availableAt: '2026-01-11', features: [1] },
    { dateKey: '2026-01-12', availableAt: '2026-01-12', features: [1.5] },
  ]);
  writeJson(truthsPath, [
    { dateKey: '2026-01-11', actual: 3, availableAt: '2026-01-12' },
    { dateKey: '2026-01-10', actual: 3, availableAt: '2026-01-12' },
  ]);
  const next = run('2026-01-11T09:05:00Z');
  assert.equal(next.ran, true);
  assert.equal(next.addedPredictions, 1);
  assert.equal(next.addedScores, 0);
  assert.match(next.reasons.join(' '), /not available until 2026-01-12/);
  assert.equal(paper.readLedger(ledgerPath).events.length, 5);

  const third = run('2026-01-12T09:00:00Z');
  assert.equal(third.addedPredictions, 2);
  assert.equal(third.addedScores, 2);
  const finalEvents = paper.readLedger(ledgerPath).events;
  const predictions = finalEvents.filter((e) => e.type === 'prediction');
  const scores = finalEvents.filter((e) => e.type === 'score');
  assert.deepEqual(predictions.map((e) => e.dateKey), ['2026-01-09', '2026-01-11', '2026-01-10', '2026-01-12']);
  assert.equal(scores.length, 3);
  assert.equal(new Set(scores.map((e) => e.predictionId)).size, 3);
  assert.equal(predictions.find((e) => e.dateKey === '2026-01-12').predicted, 4);

  // Overlap: a live lock stops the run without touching it or the ledger.
  writeJson(schedulePath, { ...baseSchedule, lastRunDateKey: '2026-01-12' });
  fs.writeFileSync(lockPath, '{"pid":1}', 'utf8');
  const before = fs.readFileSync(ledgerPath, 'utf8');
  const overlap = run('2026-01-13T09:00:00Z');
  assert.equal(overlap.ran, false);
  assert.match(overlap.plan.reason, /still active/);
  assert.equal(fs.existsSync(lockPath), true);
  assert.equal(fs.readFileSync(ledgerPath, 'utf8'), before);
  fs.unlinkSync(lockPath);

  // Offline: skip with a backoff and failure count; after backoff the retry runs and clears errors.
  const offline = run('2026-01-13T09:00:00Z', { online: false });
  assert.equal(offline.ran, false);
  assert.match(offline.plan.reason, /offline/);
  assert.equal(offline.plan.nextRetryAt, '2026-01-13T09:15:00.000Z');
  const offlineSchedule = JSON.parse(fs.readFileSync(schedulePath, 'utf8'));
  assert.equal(offlineSchedule.failures, 1);
  assert.equal(offlineSchedule.lastRunDateKey, '2026-01-12');
  const backoff = run('2026-01-13T09:05:00Z');
  assert.equal(backoff.ran, false);
  assert.match(backoff.plan.reason, /waiting before a retry/);
  const retried = run('2026-01-13T09:20:00Z');
  assert.equal(retried.ran, true);
  assert.equal(JSON.parse(fs.readFileSync(schedulePath, 'utf8')).failures, 0);

  // Paused and disabled do nothing.
  writeJson(schedulePath, { ...baseSchedule, paused: true });
  assert.equal(run('2026-01-14T09:00:00Z').plan.reason, 'paused by the person');
  writeJson(schedulePath, { ...baseSchedule, enabled: false });
  assert.equal(run('2026-01-14T09:00:00Z').plan.reason, 'disabled');

  // Bad config and a failed write: the failure is recorded with backoff and the lock is released.
  assert.throws(() => paper.runPaperFile({ configPath: path.join(dir, 'missing.json'), now: '2026-01-15T09:00:00Z' }), /config must include an experiment/);
  const ledgerDir = path.join(dir, 'ledger-is-a-dir');
  fs.mkdirSync(ledgerDir);
  writeJson(configPath, { experiment, ledgerFile: ledgerDir, lockFile: lockPath, observationsFile: observationsPath, scheduleFile: schedulePath });
  writeJson(schedulePath, baseSchedule);
  assert.throws(() => paper.runPaperFile({ configPath, now: '2026-01-15T09:00:00Z' }));
  const failedSchedule = JSON.parse(fs.readFileSync(schedulePath, 'utf8'));
  assert.equal(failedSchedule.failures, 1);
  assert.ok(failedSchedule.lastError);
  assert.equal(failedSchedule.lastRunDateKey, undefined);
  assert.equal(fs.existsSync(lockPath), false);

  // CLI entry point with valid arguments prints JSON.
  writeJson(configPath, { experiment, ledgerFile: path.join(dir, 'cli-default.jsonl'), lockFile: lockPath, observationsFile: observationsPath, truthsFile: truthsPath });
  writeJson(schedulePath, baseSchedule);
  const logs = [];
  const originalLog = console.log;
  console.log = (...args) => { logs.push(args.join(' ')); };
  try {
    assert.equal(paper.main(['--config', configPath, '--now', '2026-01-16T09:00:00Z', '--schedule', schedulePath, '--ledger', path.join(dir, 'cli.jsonl')]), 0);
    assert.equal(JSON.parse(logs[0]).ran, true);
    assert.equal(paper.main([]), 2);
  } finally {
    console.log = originalLog;
  }
}

function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-paper-test-'));
  try {
    checkTaskArgs();
    checkArgs();
    checkPlanAndTime();
    checkFrozen();
    checkLedgerFiles(dir);
    checkRunner(dir);
    console.log('paper-test: ok');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

try { main(); } catch (error) { console.error(error); process.exit(1); }
