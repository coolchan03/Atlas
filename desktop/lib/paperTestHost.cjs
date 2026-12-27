'use strict';
/**
 * Trusted-host bridge for the optional daily paper-test runner (audit A06).
 *
 * All files live under <userData>/paper-test, chosen by the host, never by the renderer. Renderer requests can read
 * status, save a validated frozen experiment and schedule, change pause/stop/resume mode, run one paper-only pass,
 * and register or remove the Windows Task Scheduler job. OS task changes use fixed schtasks.exe argv with no shell.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');
const paper = require('./paperTest.cjs');

const DEFAULT_TASK_NAME = 'Atlantis Paper Test';
const MAX_OBSERVATIONS = 10000;
const MAX_DATA_BYTES = 4 * 1024 * 1024;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,100}$/;
const CONFIG_KEYS = ['experiment', 'taskName', 'observations', 'truths', 'schedule'];

function hostError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validTimezone(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 80) return false;
  if (!/^[A-Za-z0-9_./+-]+$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return true;
  } catch { return false; }
}

function localTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

function defaultSchedule() {
  return { enabled: false, paused: false, timezone: localTimezone(), runAtLocal: '09:00', failures: 0 };
}

function sanitizeExperiment(raw) {
  if (!isPlainObject(raw)) throw hostError('PAPER_INVALID_EXPERIMENT', 'Paper-test config must include an experiment.');
  if (typeof raw.id !== 'string' || !SAFE_ID.test(raw.id)) throw hostError('PAPER_INVALID_EXPERIMENT', 'Experiment id must be 1 to 100 letters, digits, dot, dash, underscore or colon.');
  if (!Array.isArray(raw.features) || raw.features.length < 1 || raw.features.length > 100
    || raw.features.some((f) => typeof f !== 'string' || !f.trim() || f.length > 100)) {
    throw hostError('PAPER_INVALID_EXPERIMENT', 'Experiment features must be a list of 1 to 100 names.');
  }
  if (!finiteNumber(raw.naiveBaseline)) throw hostError('PAPER_INVALID_EXPERIMENT', 'Experiment naiveBaseline must be a finite number.');
  const frozen = raw.frozen;
  if (!isPlainObject(frozen) || !['naive', 'moving_average', 'logistic', 'linear', 'ridge'].includes(frozen.kind)) {
    throw hostError('PAPER_INVALID_EXPERIMENT', 'Experiment frozen model kind is not supported.');
  }
  const n = raw.features.length;
  if (frozen.kind === 'naive') {
    if (!finiteNumber(frozen.lastValue)) throw hostError('PAPER_INVALID_EXPERIMENT', 'Naive frozen model needs lastValue.');
  } else if (frozen.kind === 'moving_average') {
    if (!Array.isArray(frozen.history) || !frozen.history.length || frozen.history.some((v) => !finiteNumber(v))) {
      throw hostError('PAPER_INVALID_EXPERIMENT', 'Moving-average frozen model needs a finite history.');
    }
  } else {
    for (const field of ['means', 'stds', 'coefficients']) {
      if (!Array.isArray(frozen[field]) || frozen[field].length !== n || frozen[field].some((v) => !finiteNumber(v))) {
        throw hostError('PAPER_INVALID_EXPERIMENT', `Frozen model ${field} must have ${n} finite values.`);
      }
    }
    if (frozen.stds.some((v) => v <= 0)) throw hostError('PAPER_INVALID_EXPERIMENT', 'Frozen model stds must be positive.');
    if (!finiteNumber(frozen.intercept)) throw hostError('PAPER_INVALID_EXPERIMENT', 'Frozen model intercept must be a finite number.');
  }
  if (frozen.residualQuantile !== undefined && (!finiteNumber(frozen.residualQuantile) || frozen.residualQuantile < 0)) {
    throw hostError('PAPER_INVALID_EXPERIMENT', 'Frozen model residualQuantile must be a non-negative finite number.');
  }
  return JSON.parse(JSON.stringify(raw));
}

function sanitizeTaskName(value) {
  const name = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_TASK_NAME;
  if (!/^[A-Za-z0-9 _.-]{1,120}$/.test(name)) throw hostError('PAPER_INVALID_TASK', 'Task name has unsupported characters.');
  return name;
}

function sanitizeSchedule(raw, previous = {}) {
  const base = { ...defaultSchedule(), ...(isPlainObject(previous) ? previous : {}) };
  const input = isPlainObject(raw) ? raw : {};
  const out = { ...base };
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== 'boolean') throw hostError('PAPER_INVALID_SCHEDULE', 'Schedule enabled must be true or false.');
    out.enabled = input.enabled;
  }
  if (input.paused !== undefined) {
    if (typeof input.paused !== 'boolean') throw hostError('PAPER_INVALID_SCHEDULE', 'Schedule paused must be true or false.');
    out.paused = input.paused;
  }
  if (input.timezone !== undefined) {
    if (!validTimezone(input.timezone)) throw hostError('PAPER_INVALID_SCHEDULE', 'Use a valid time zone name, for example America/New_York or UTC.');
    out.timezone = input.timezone;
  }
  if (input.runAtLocal !== undefined) {
    if (typeof input.runAtLocal !== 'string' || !TIME_RE.test(input.runAtLocal)) throw hostError('PAPER_INVALID_SCHEDULE', 'Run time must be HH:MM in 24-hour time.');
    out.runAtLocal = input.runAtLocal;
  }
  for (const key of ['failures', 'lastRunDateKey', 'lastRunAt', 'nextRetryAt', 'lastError']) {
    if (Object.prototype.hasOwnProperty.call(base, key) && base[key] !== undefined) out[key] = base[key];
  }
  if (out.failures !== undefined && (!Number.isInteger(out.failures) || out.failures < 0)) out.failures = 0;
  return out;
}

function sanitizeRows(rows, label) {
  if (!Array.isArray(rows)) throw hostError('PAPER_INVALID_DATA', `${label} must be a list.`);
  if (rows.length > MAX_OBSERVATIONS) throw hostError('PAPER_INVALID_DATA', `${label} has more than ${MAX_OBSERVATIONS} rows.`);
  if (rows.some((row) => !isPlainObject(row))) throw hostError('PAPER_INVALID_DATA', `Each row in ${label} must be an object.`);
  const text = JSON.stringify(rows);
  if (Buffer.byteLength(text, 'utf8') > MAX_DATA_BYTES) throw hostError('PAPER_INVALID_DATA', `${label} is larger than ${MAX_DATA_BYTES} bytes.`);
  return JSON.parse(text);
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

function readRows(file) {
  const value = readJson(file, []);
  return Array.isArray(value) ? value : [];
}

function defaultRunTask(bin, args) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { windowsHide: true, shell: false, timeout: 30000 }, (error, stdout, stderr) => {
      if (error && typeof error.code === 'string') {
        reject(hostError(error.code === 'ENOENT' ? 'PAPER_TASK_TOOL_MISSING' : 'PAPER_TASK_FAILED', `Windows Task Scheduler could not start: ${error.message}`));
        return;
      }
      if (error) {
        const detail = String(stderr || stdout || '').trim().split(/\r?\n/)[0] || error.message;
        reject(hostError('PAPER_TASK_FAILED', `Task Scheduler refused the change: ${detail}`));
        return;
      }
      resolve({ code: 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function defaultFileExists(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

/** Resolve the exact node.exe path the scheduled task will run, or report why it cannot run. */
function resolveNodeExecutable(input, options = {}) {
  const raw = typeof input === 'string' ? input.trim() : '';
  const platform = options.platform || process.platform;
  const exists = typeof options.existsSync === 'function' ? options.existsSync : defaultFileExists;
  if (!raw) return { path: '', available: false, reason: 'No node.exe path is set for scheduled paper tests.' };
  if (path.isAbsolute(raw)) {
    const available = exists(raw);
    return { path: raw, available, reason: available ? '' : `Node.js was not found at ${raw}. Install Node.js or set ATLAS_PAPER_NODE_PATH to node.exe.` };
  }
  const bare = raw.replace(/\\/g, '/').split('/').pop().toLowerCase();
  const simpleName = !raw.includes('/') && !raw.includes('\\') && (bare === 'node.exe' || bare === 'node');
  if (platform === 'win32' && simpleName) {
    try {
      const out = execFileSync('where.exe', ['node.exe'], { windowsHide: true, timeout: 3000, encoding: 'utf8' });
      const found = String(out || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
      if (found && path.isAbsolute(found) && exists(found)) return { path: found, available: true, reason: '' };
      return { path: found || raw, available: false, reason: 'Windows did not find node.exe on PATH. Install Node.js or set ATLAS_PAPER_NODE_PATH to an absolute node.exe path.' };
    } catch {
      return { path: raw, available: false, reason: 'Windows did not find node.exe on PATH. Install Node.js or set ATLAS_PAPER_NODE_PATH to an absolute node.exe path.' };
    }
  }
  return { path: raw, available: false, reason: `The Node.js path for scheduled paper tests must be an absolute node.exe path, not "${raw}".` };
}

function createPaperTestHost(options = {}) {
  const userData = options.userData;
  if (typeof userData !== 'string' || !userData) throw new Error('Paper-test host needs a userData folder.');
  const platform = options.platform || process.platform;
  const runTask = typeof options.runTask === 'function' ? options.runTask : defaultRunTask;
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const rawNodePath = typeof options.nodePath === 'string' ? options.nodePath : 'node.exe';
  // Resolve fresh on each status/registration so installing Node or fixing ATLAS_PAPER_NODE_PATH recovers without a restart.
  const nodeRuntime = () => resolveNodeExecutable(rawNodePath, { platform, existsSync: options.existsSync });
  const scriptPath = options.scriptPath || path.join(__dirname, 'paperTest.cjs');
  const dir = path.join(userData, 'paper-test');
  const files = {
    config: path.join(dir, 'config.json'),
    schedule: path.join(dir, 'schedule.json'),
    ledger: path.join(dir, 'ledger.jsonl'),
    lock: path.join(dir, 'paper-test.lock'),
    observations: path.join(dir, 'observations.json'),
    truths: path.join(dir, 'truths.json'),
    task: path.join(dir, 'task.json'),
  };

  const readConfig = () => readJson(files.config, null);
  const readSchedule = () => sanitizeSchedule(readJson(files.schedule, {}));
  const readTaskState = () => readJson(files.task, { registered: false });
  const requireConfig = () => {
    const config = readConfig();
    if (!config || !config.experiment) throw hostError('PAPER_NOT_CONFIGURED', 'Save a paper-test experiment and schedule first.');
    return config;
  };
  const taskNameFor = (config) => sanitizeTaskName(config?.taskName);
  const ledgers = () => paper.readLedger(files.ledger);
  const currentNow = () => {
    const value = now();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw hostError('PAPER_INVALID_TIME', 'The host clock returned an invalid time.');
    return date;
  };

  function status() {
    const config = readConfig();
    const schedule = readSchedule();
    const task = readTaskState();
    const { events, warnings } = ledgers();
    const runtime = nodeRuntime();
    const allWarnings = [...warnings];
    if (platform === 'win32' && !runtime.available) allWarnings.push(runtime.reason);
    const predictions = events.filter((e) => e.type === 'prediction');
    const scores = events.filter((e) => e.type === 'score');
    const runEvents = events.filter((e) => e.type === 'run');
    const scored = new Set(scores.map((e) => e.predictionId));
    return {
      available: platform === 'win32',
      configured: !!(config && config.experiment),
      experimentId: config?.experiment?.id || null,
      taskName: taskNameFor(config),
      schedule,
      task: {
        supported: platform === 'win32',
        registered: task.registered === true,
        taskName: task.taskName || null,
        runAt: task.runAt || null,
        timezone: task.timezone || null,
        inSync: task.registered === true && task.runAt === schedule.runAtLocal && task.timezone === schedule.timezone,
        lastRegisteredAt: task.lastRegisteredAt || null,
        lastError: task.lastError || null,
      },
      lastRun: runEvents.length ? runEvents[runEvents.length - 1] : null,
      totals: { predictions: predictions.length, scores: scores.length, open: predictions.length - scores.filter((s) => scored.has(s.predictionId)).length, runs: runEvents.length },
      observations: readRows(files.observations).length,
      truths: readRows(files.truths).length,
      runtime: { nodePath: runtime.path || rawNodePath, nodeAvailable: runtime.available, reason: runtime.reason || '' },
      warnings: allWarnings,
    };
  }

  function getConfig() {
    const config = readConfig();
    return {
      configured: !!(config && config.experiment),
      experiment: config?.experiment || null,
      taskName: taskNameFor(config),
      schedule: readSchedule(),
      observationCount: readRows(files.observations).length,
      truthCount: readRows(files.truths).length,
    };
  }

  async function saveConfig(payload) {
    if (!isPlainObject(payload)) throw hostError('PAPER_INVALID_CONFIG', 'Give a paper-test config object.');
    const unknown = Object.keys(payload).filter((key) => !CONFIG_KEYS.includes(key));
    if (unknown.length) throw hostError('PAPER_INVALID_CONFIG', `Unknown paper-test config field: ${unknown[0]}.`);
    const previous = readConfig();
    const experiment = payload.experiment === undefined && previous?.experiment ? previous.experiment : sanitizeExperiment(payload.experiment);
    const schedule = sanitizeSchedule(payload.schedule === undefined ? readSchedule() : payload.schedule, readSchedule());
    const taskName = sanitizeTaskName(payload.taskName === undefined ? previous?.taskName : payload.taskName);
    const observations = payload.observations === undefined ? null : sanitizeRows(payload.observations, 'Observations');
    const truths = payload.truths === undefined ? null : sanitizeRows(payload.truths, 'Truths');
    fs.mkdirSync(dir, { recursive: true });
    if (observations) writeJsonAtomic(files.observations, observations);
    if (truths) writeJsonAtomic(files.truths, truths);
    writeJsonAtomic(files.config, {
      experiment, taskName, savedAt: currentNow().toISOString(),
      observationsFile: files.observations, truthsFile: files.truths, scheduleFile: files.schedule,
      ledgerFile: files.ledger, lockFile: files.lock,
    });
    writeJsonAtomic(files.schedule, schedule);
    return getConfig();
  }

  function runSchtasks(args) {
    if (platform !== 'win32') throw hostError('PAPER_TASK_UNSUPPORTED', 'Windows Task Scheduler is only available in the Windows app.');
    return runTask('schtasks.exe', args);
  }

  async function registerTask() {
    const config = requireConfig();
    const schedule = readSchedule();
    if (!schedule.enabled || schedule.paused) throw hostError('PAPER_SCHEDULE_OFF', 'Turn on the daily schedule before registering the Windows task.');
    const localZone = localTimezone();
    if (schedule.timezone !== localZone) {
      throw hostError('PAPER_INVALID_SCHEDULE', `Windows Task Scheduler uses this PC's time zone (${localZone}). Change the saved time zone to ${localZone} before registering.`);
    }
    if (platform !== 'win32') throw hostError('PAPER_TASK_UNSUPPORTED', 'Windows Task Scheduler is only available in the Windows app.');
    const runtime = nodeRuntime();
    if (!runtime.available) throw hostError('PAPER_NODE_MISSING', runtime.reason || 'Node.js was not found for scheduled paper tests.');
    const taskName = taskNameFor(config);
    const args = paper.buildScheduledTaskArgs({
      taskName, nodePath: runtime.path, scriptPath, configPath: files.config, runAt: schedule.runAtLocal,
    });
    await runSchtasks(args);
    const state = {
      registered: true, taskName, runAt: schedule.runAtLocal, timezone: schedule.timezone,
      lastRegisteredAt: currentNow().toISOString(), lastError: null,
    };
    writeJsonAtomic(files.task, state);
    return state;
  }

  async function unregisterTask() {
    const config = readConfig();
    const state = readTaskState();
    const taskName = sanitizeTaskName(state.taskName || config?.taskName);
    const args = paper.buildTaskControlArgs({ taskName, action: 'stop' });
    await runSchtasks(args);
    const next = { registered: false, taskName, lastRegisteredAt: state.lastRegisteredAt || null, lastError: null, lastUnregisteredAt: currentNow().toISOString() };
    writeJsonAtomic(files.task, next);
    return next;
  }

  async function setSchedule(payload) {
    if (!isPlainObject(payload)) throw hostError('PAPER_INVALID_SCHEDULE', 'Give schedule settings to change.');
    const allowed = ['mode', 'timezone', 'runAtLocal'];
    const unknown = Object.keys(payload).filter((key) => !allowed.includes(key));
    if (unknown.length) throw hostError('PAPER_INVALID_SCHEDULE', `Unknown paper-test schedule field: ${unknown[0]}.`);
    const current = readSchedule();
    let next = sanitizeSchedule({}, current);
    if (payload.mode !== undefined) {
      if (!['on', 'paused', 'off'].includes(payload.mode)) throw hostError('PAPER_INVALID_SCHEDULE', 'Schedule mode must be on, paused or off.');
      next = paper.setPaperScheduleMode(next, payload.mode);
    }
    next = sanitizeSchedule(payload, next);
    fs.mkdirSync(dir, { recursive: true });
    writeJsonAtomic(files.schedule, next);
    // Schedule pause/resume/off is a trusted local setting. The registered Windows task stays in place and the
    // runner reads this file, so a paused or stopped schedule never needs an OS change without a fresh grant.
    return { schedule: next, status: status() };
  }

  function runNow() {
    requireConfig();
    const result = paper.runPaperFile({ configPath: files.config, now: currentNow(), online: true, force: true });
    return { result, status: status() };
  }

  return { status, getConfig, saveConfig, registerTask, unregisterTask, setSchedule, runNow, files };
}

module.exports = {
  create: createPaperTestHost, sanitizeExperiment, sanitizeSchedule, sanitizeTaskName, sanitizeRows,
  validTimezone, defaultSchedule, defaultRunTask, hostError, DEFAULT_TASK_NAME, resolveNodeExecutable,
};
