/**
 * Optional daily paper-test runner for Windows (S3-02). Reads a frozen prior model and an observations file
 * prepared by an authorized local exporter, makes one forward prediction per new date, appends it to an
 * append-only JSONL ledger, and later appends a score only when ground truth is available. Paper only: no
 * broker, order or network call. Scheduled through Windows Task Scheduler with fixed argv and no shell.
 */
const fs = require('fs');
const path = require('path');

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const SAFE_TASK_NAME = /^[A-Za-z0-9 _.-]{1,120}$/;
const SAFE_FLAG = /^--(config|ledger|now|offline|timezone|run-at|lock|observations|truths|schedule)$/;

function isDateKey(value) {
  const m = DATE_KEY.exec(String(value || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

const partsCache = new Map();
function formatter(timeZone) {
  const key = timeZone || 'UTC';
  if (!partsCache.has(key)) {
    let f;
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: key, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch { f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    partsCache.set(key, f);
  }
  return partsCache.get(key);
}

/** Local date key and minutes since midnight in the chosen time zone, DST safe. Pure. */
function localTimeParts(now, timeZone) {
  const parts = formatter(timeZone).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type).value || 0);
  const dateKey = `${get('year')}-${String(get('month')).padStart(2, '0')}-${String(get('day')).padStart(2, '0')}`;
  return { dateKey, minutes: (get('hour') % 24) * 60 + get('minute') };
}

const localDateKey = (now, timeZone) => localTimeParts(now, timeZone).dateKey;
const backoffMs = (failures) => Math.min(240 * 60000, 15 * 60000 * 2 ** Math.max(0, Math.min(4, failures || 0)));

function parseTime(value) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(value || ''));
  return m ? Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2])) : 9 * 60;
}

/** Decides whether the daily run should start now. Catch-up runs once, not once per missed day. Pure. */
function planPaperRun(input) {
  const { now, schedule, online } = input;
  const local = localTimeParts(now, schedule.timezone);
  const base = { action: 'skip', reason: '', runDateKey: local.dateKey, catchUp: false };
  if (!schedule.enabled) return { ...base, reason: 'disabled' };
  if (schedule.paused) return { ...base, reason: 'paused by the person' };
  if (input.alreadyRunning) return { ...base, reason: 'another paper-test run is still active' };
  if (!online) {
    const delay = backoffMs(schedule.failures);
    return { ...base, reason: 'offline; waiting for a connection', retryDelayMs: delay, nextRetryAt: new Date(now.getTime() + delay).toISOString() };
  }
  if (schedule.failures > 0 && schedule.nextRetryAt) {
    const retryAt = Date.parse(schedule.nextRetryAt);
    if (Number.isFinite(retryAt) && now.getTime() < retryAt) return { ...base, reason: 'waiting before a retry', nextRetryAt: schedule.nextRetryAt };
  }
  if (schedule.lastRunDateKey === local.dateKey) return { ...base, reason: 'already ran today' };
  if (schedule.lastRunDateKey && schedule.lastRunDateKey < local.dateKey) return { ...base, action: 'run', reason: 'catch-up after missed days (runs once)', catchUp: true };
  if (local.minutes >= parseTime(schedule.runAtLocal)) return { ...base, action: 'run', reason: schedule.failures > 0 ? 'retry after a failed run' : 'scheduled time reached' };
  return { ...base, reason: `before the scheduled local time ${schedule.runAtLocal}` };
}

function recordPaperRunResult(input) {
  const completedAt = input.now.toISOString();
  if (input.ok) return { ...input.schedule, lastRunDateKey: input.plan.runDateKey, lastRunAt: completedAt, failures: 0, nextRetryAt: undefined, lastError: undefined };
  const failures = (input.schedule.failures || 0) + 1;
  return { ...input.schedule, failures, nextRetryAt: new Date(input.now.getTime() + backoffMs(input.schedule.failures)).toISOString(), lastError: input.message || 'The paper-test run failed.' };
}

function setPaperScheduleMode(schedule, mode) {
  if (mode === 'on') return { ...schedule, enabled: true, paused: false, failures: 0, nextRetryAt: undefined, lastError: undefined };
  if (mode === 'paused') return { ...schedule, paused: true };
  return { ...schedule, enabled: false, paused: false };
}

/** Validates paths used in a Task Scheduler command so no quotes, newlines or shell control characters get in. */
function safePathArg(value) {
  const text = String(value || '');
  if (!text || /["\r\n\0%^&|<>!]/.test(text)) throw new Error('Task Scheduler paths cannot contain quotes, newlines or shell control characters.');
  return text;
}

/** Fixed argv for creating a daily Windows Task Scheduler job. The task runs node.exe on this script, never a shell. */
function buildScheduledTaskArgs(input) {
  if (!SAFE_TASK_NAME.test(String(input.taskName || ''))) throw new Error('Task name has unsupported characters.');
  const nodePath = safePathArg(input.nodePath);
  const scriptPath = safePathArg(input.scriptPath);
  const configPath = safePathArg(input.configPath);
  const runAt = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.runAt || '')) ? input.runAt : '09:00';
  const taskRun = `"${nodePath}" "${scriptPath}" --config "${configPath}"`;
  return ['/Create', '/TN', input.taskName, '/SC', 'DAILY', '/ST', runAt, '/TR', taskRun, '/F'];
}

/** Fixed argv to pause, resume or stop (delete) the scheduled task. */
function buildTaskControlArgs(input) {
  if (!SAFE_TASK_NAME.test(String(input.taskName || ''))) throw new Error('Task name has unsupported characters.');
  if (input.action === 'pause') return ['/Change', '/TN', input.taskName, '/DISABLE'];
  if (input.action === 'resume') return ['/Change', '/TN', input.taskName, '/ENABLE'];
  if (input.action === 'stop') return ['/Delete', '/TN', input.taskName, '/F'];
  throw new Error('Task action must be pause, resume or stop.');
}

/** Parses only --flag value pairs from a fixed list. No positional arguments, no shell. */
function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!SAFE_FLAG.test(String(flag || ''))) throw new Error(`Unknown paper-test flag: ${flag || '(none)'}.`);
    if (value === undefined || String(value).startsWith('--')) throw new Error(`Flag ${flag} needs a value.`);
    out[flag.slice(2)] = value;
  }
  return out;
}

/** Reads a JSONL ledger and ignores a partial last line left by a crash mid-write. Never rewrites the file. */
function readLedger(file) {
  if (!fs.existsSync(file)) return { events: [], warnings: [] };
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const events = [];
  const warnings = [];
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    try { events.push(JSON.parse(line)); }
    catch { warnings.push(`Ignored damaged ledger line ${index + 1} (likely a crash mid-write).`); }
  });
  return { events, warnings };
}

/** Appends JSON lines without touching earlier bytes. Adds a newline first when a crash left a partial line. */
function appendEvents(file, events) {
  if (!events.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let prefix = '';
  if (fs.existsSync(file)) {
    const stat = fs.statSync(file);
    if (stat.size > 0) {
      const fd = fs.openSync(file, 'r');
      const buf = Buffer.alloc(1);
      fs.readSync(fd, buf, 0, 1, stat.size - 1);
      fs.closeSync(fd);
      if (buf.toString('utf8') !== '\n') prefix = '\n';
    }
  }
  const body = events.map((event) => JSON.stringify(event)).join('\n');
  fs.appendFileSync(file, `${prefix}${body}\n`, 'utf8');
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function sigmoid(z) { return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z)))); }

/** Predicts with a frozen model. Pure; throws when the feature count does not match. */
function predictFrozen(experiment, features) {
  const model = experiment.frozen;
  if (!Array.isArray(features) || features.length !== experiment.features.length || features.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new Error(`Expected ${experiment.features.length} finite features: ${experiment.features.join(', ')}.`);
  }
  if (model.kind === 'naive' || model.kind === 'moving_average') {
    const predicted = model.kind === 'naive' ? model.lastValue : model.history.reduce((s, v) => s + v, 0) / Math.max(1, model.history.length);
    return { predicted, lower: predicted - (model.residualQuantile || 0), upper: predicted + (model.residualQuantile || 0) };
  }
  const z = features.map((v, j) => (v - model.means[j]) / model.stds[j]);
  const linear = model.intercept + z.reduce((s, v, j) => s + v * model.coefficients[j], 0);
  if (model.kind === 'logistic') {
    const probability = sigmoid(linear);
    return { predicted: probability >= 0.5 ? 1 : 0, probability };
  }
  const q = model.residualQuantile || 0;
  return { predicted: linear, lower: linear - q, upper: linear + q };
}

function predictEvents(experiment, observations, existing, runDateKey, now) {
  const events = [];
  const reasons = [];
  const seen = new Set(existing.filter((e) => e.type === 'prediction').map((e) => `${e.experimentId}|${e.dateKey}`));
  for (const obs of observations) {
    if (!isDateKey(obs.dateKey) || !isDateKey(obs.availableAt)) { reasons.push('Skipped a row with an invalid date.'); continue; }
    if (obs.dateKey > runDateKey) { reasons.push(`${obs.dateKey}: that date is after the run day; skipped.`); continue; }
    if (obs.availableAt > runDateKey) { reasons.push(`${obs.dateKey}: data is not available by ${runDateKey}; skipped.`); continue; }
    if (seen.has(`${experiment.id}|${obs.dateKey}`)) { reasons.push(`${obs.dateKey}: already predicted; skipped duplicate.`); continue; }
    let pred;
    try { pred = predictFrozen(experiment, obs.features); } catch (error) { reasons.push(`${obs.dateKey}: ${error.message}`); continue; }
    const event = {
      type: 'prediction', id: `${experiment.id}-${obs.dateKey}`, experimentId: experiment.id, protocolId: experiment.protocolId,
      dateKey: obs.dateKey, datasetAsOf: obs.availableAt, dataHash: obs.dataHash || '', predicted: pred.predicted,
      baselinePredicted: experiment.naiveBaseline, source: obs.source || 'Windows paper-test file', createdAt: now,
    };
    if (pred.lower !== undefined) event.lower = pred.lower;
    if (pred.upper !== undefined) event.upper = pred.upper;
    if (pred.probability !== undefined) event.probability = pred.probability;
    events.push(event);
    seen.add(`${experiment.id}|${obs.dateKey}`);
  }
  return { events, reasons };
}

function scoreEvents(ledger, predictions, truths, runDateKey, now) {
  const events = [];
  const reasons = [];
  const open = [...ledger, ...predictions].filter((e) => e.type === 'prediction');
  const scored = new Set(ledger.filter((e) => e.type === 'score').map((e) => e.predictionId));
  for (const truth of truths) {
    if (typeof truth.actual !== 'number' || !Number.isFinite(truth.actual)) { reasons.push(`${truth.dateKey}: ground truth is missing; stays open.`); continue; }
    if (!isDateKey(truth.availableAt) || truth.availableAt > runDateKey) { reasons.push(`${truth.dateKey}: ground truth is not available until ${truth.availableAt}; not scored early.`); continue; }
    const matches = open.filter((p) => p.dateKey === truth.dateKey && !scored.has(p.id));
    if (!matches.length) { reasons.push(`${truth.dateKey}: no open prediction matches this ground truth.`); continue; }
    for (const prediction of matches) {
      const error = prediction.predicted - truth.actual;
      events.push({
        type: 'score', id: `score-${prediction.id}`, predictionId: prediction.id, experimentId: prediction.experimentId, dateKey: prediction.dateKey,
        actual: truth.actual, error, absoluteError: Math.abs(error), baselineAbsoluteError: Math.abs(prediction.baselinePredicted - truth.actual),
        directionHit: Math.sign(prediction.predicted) === Math.sign(truth.actual), groundTruthAsOf: truth.availableAt, scoredAt: now,
      });
      scored.add(prediction.id);
    }
  }
  return { events, reasons };
}

/** Runs one scheduled day from files: single-instance lock, append-only ledger, schedule update, failure backoff. */
function runPaperFile(input) {
  const config = readJson(input.configPath, null);
  if (!config || !config.experiment) throw new Error('Paper-test config must include an experiment.');
  const scheduleFile = input.scheduleFile || config.scheduleFile || path.join(path.dirname(input.configPath), 'paper-schedule.json');
  const ledgerFile = input.ledgerFile || config.ledgerFile || path.join(path.dirname(input.configPath), 'paper-ledger.jsonl');
  const lockFile = input.lockFile || config.lockFile || path.join(path.dirname(input.configPath), 'paper-test.lock');
  const now = input.now ? new Date(input.now) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error('Invalid --now time.');
  const schedule = { ...(readJson(scheduleFile, {}) || {}), ...(config.schedule || {}) };
  const active = fs.existsSync(lockFile);
  // A person-requested run still checks the single-instance lock, but may run before the time, after a skip day or
  // while paused/backoff; predictions are de-duplicated, and the real schedule records the successful run.
  const planSchedule = input.force === true
    ? { ...schedule, enabled: true, paused: false, lastRunDateKey: undefined, failures: 0, nextRetryAt: undefined }
    : schedule;
  let plan = planPaperRun({ now, schedule: planSchedule, online: input.online !== false, alreadyRunning: active });
  if (input.force === true && plan.action === 'skip' && String(plan.reason || '').startsWith('before the scheduled local time')) {
    plan = { ...plan, action: 'run', reason: 'manual run requested', catchUp: false };
  }
  if (plan.action === 'skip' && (plan.reason === 'disabled' || plan.reason === 'paused by the person' || plan.reason === 'already ran today' || plan.reason === 'another paper-test run is still active' || plan.reason === 'waiting before a retry')) {
    return { ran: false, plan, addedPredictions: 0, addedScores: 0, reasons: [] };
  }
  if (plan.action === 'skip') {
    const next = recordPaperRunResult({ schedule, plan, now, ok: false, message: plan.reason });
    writeJsonAtomic(scheduleFile, next);
    return { ran: false, plan, addedPredictions: 0, addedScores: 0, reasons: [plan.reason] };
  }
  let lockAcquired = false;
  try {
    const fd = fs.openSync(lockFile, 'wx');
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: now.toISOString() }));
    fs.closeSync(fd);
    lockAcquired = true;
    const existing = readLedger(ledgerFile);
    const observations = readJson(input.observationsFile || config.observationsFile, []);
    const truths = readJson(input.truthsFile || config.truthsFile, []);
    const made = predictEvents(config.experiment, Array.isArray(observations) ? observations : [], existing.events, plan.runDateKey, now.toISOString());
    const scored = scoreEvents(existing.events, made.events, Array.isArray(truths) ? truths : [], plan.runDateKey, now.toISOString());
    const message = `Added ${made.events.length} predictions and ${scored.events.length} scores (${made.reasons.length + scored.reasons.length} skipped).`;
    appendEvents(ledgerFile, [...made.events, ...scored.events, { type: 'run', id: `run-${plan.runDateKey}-${now.getTime()}`, experimentId: config.experiment.id, dateKey: plan.runDateKey, at: now.toISOString(), ok: true, message }]);
    const next = recordPaperRunResult({ schedule, plan, now, ok: true });
    writeJsonAtomic(scheduleFile, next);
    return { ran: true, plan, addedPredictions: made.events.length, addedScores: scored.events.length, reasons: [...existing.warnings, ...made.reasons, ...scored.reasons] };
  } catch (error) {
    const next = recordPaperRunResult({ schedule, plan, now, ok: false, message: String(error && error.message ? error.message : error) });
    writeJsonAtomic(scheduleFile, next);
    try { appendEvents(ledgerFile, [{ type: 'run', id: `run-${plan.runDateKey}-${now.getTime()}`, experimentId: config.experiment.id, dateKey: plan.runDateKey, at: now.toISOString(), ok: false, message: next.lastError }]); } catch { /* ledger folder may be unwritable; the schedule file still keeps the failure */ }
    throw error;
  } finally {
    if (lockAcquired) { try { fs.unlinkSync(lockFile); } catch { /* lock already gone */ } }
  }
}

function main(argv) {
  const args = parseCliArgs(argv);
  if (!args.config) { console.error('Usage: node paperTest.cjs --config <paper-config.json> [--now ISO] [--offline 1]'); return 2; }
  const result = runPaperFile({
    configPath: args.config, ledgerFile: args.ledger, scheduleFile: args.schedule, lockFile: args.lock,
    observationsFile: args.observations, truthsFile: args.truths, now: args.now, online: args.offline !== '1',
  });
  console.log(JSON.stringify(result));
  return 0;
}

module.exports = {
  isDateKey, localTimeParts, localDateKey, backoffMs, planPaperRun, recordPaperRunResult, setPaperScheduleMode,
  buildScheduledTaskArgs, buildTaskControlArgs, parseCliArgs, readLedger, appendEvents, predictFrozen,
  runPaperFile, main,
};

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message ? error.message : error)); process.exitCode = 1; }
}
