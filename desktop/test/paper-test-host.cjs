'use strict';
/**
 * Audit A06: trusted-host paper-test controls: validated persistence, fixed-argv Task Scheduler registration,
 * pause/resume/stop, forced run-now, missing/future data handling and typed errors.
 * Run: node desktop/test/paper-test-host.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const hostLib = require('../lib/paperTestHost.cjs');

const experiment = {
  id: 'exp-main', protocolId: 'proto-1', features: ['x'], target: 'y', naiveBaseline: 1,
  frozen: { kind: 'linear', means: [0], stds: [1], coefficients: [2], intercept: 1, residualQuantile: 0.2 },
};
const observations = [
  { dateKey: '2026-01-09', availableAt: '2026-01-09', features: [0.5] },
  { dateKey: '2026-01-10', availableAt: '2026-01-11', features: [1] },
  { dateKey: '2026-01-12', availableAt: '2026-01-12', features: [1] },
];
const truths = [
  { dateKey: '2026-01-09', actual: 2, availableAt: '2026-01-09' },
  { dateKey: '2026-01-12', actual: 4, availableAt: '2026-01-12' },
];

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-paper-host-'));
  try {
    let clock = new Date('2026-01-10T08:00:00Z');
    const calls = [];
    let failNext = null;
    const runTask = async (bin, args) => {
      calls.push({ bin, args });
      if (failNext) { const error = new Error(failNext); throw error; }
      return { code: 0, stdout: 'SUCCESS', stderr: '' };
    };
    const nodeExe = path.join(root, 'node.exe');
    fs.writeFileSync(nodeExe, '');
    const host = hostLib.create({ userData: root, platform: 'win32', nodePath: nodeExe, now: () => clock, runTask });
    const files = host.files;

    // Initial state is empty and clearly not configured.
    let status = host.status();
    assert.equal(status.configured, false);
    assert.equal(status.available, true);
    assert.equal(status.task.registered, false);
    assert.equal(status.schedule.timezone, hostLib.defaultSchedule().timezone);
    assert.equal(host.getConfig().configured, false);
    await assert.rejects(host.registerTask(), (e) => e.code === 'PAPER_NOT_CONFIGURED');
    assert.throws(() => host.runNow(), (e) => e.code === 'PAPER_NOT_CONFIGURED');

    // Validation rejects unsafe paths/ids, bad timezones, bad times, oversized data and unknown fields.
    await assert.rejects(host.saveConfig(null), (e) => e.code === 'PAPER_INVALID_CONFIG');
    await assert.rejects(host.saveConfig({ experiment: { ...experiment, id: 'bad id!' }, schedule: {} }), (e) => e.code === 'PAPER_INVALID_EXPERIMENT');
    await assert.rejects(host.saveConfig({ experiment: { ...experiment, features: [] } }), (e) => e.code === 'PAPER_INVALID_EXPERIMENT');
    await assert.rejects(host.saveConfig({ experiment: { ...experiment, frozen: { kind: 'linear', means: [], stds: [1], coefficients: [1], intercept: 0 } } }), (e) => e.code === 'PAPER_INVALID_EXPERIMENT');
    await assert.rejects(host.saveConfig({ experiment, schedule: { timezone: 'Not/AZone' } }), (e) => e.code === 'PAPER_INVALID_SCHEDULE');
    await assert.rejects(host.saveConfig({ experiment, schedule: { runAtLocal: '25:99' } }), (e) => e.code === 'PAPER_INVALID_SCHEDULE');
    await assert.rejects(host.saveConfig({ experiment, taskName: 'bad;name' }), (e) => e.code === 'PAPER_INVALID_TASK');
    await assert.rejects(host.saveConfig({ experiment, observationsFile: '/etc/passwd' }), (e) => e.code === 'PAPER_INVALID_CONFIG');
    await assert.rejects(host.saveConfig({ experiment, observations: 'not-a-list' }), (e) => e.code === 'PAPER_INVALID_DATA');
    await assert.rejects(host.setSchedule({ mode: 'dance' }), (e) => e.code === 'PAPER_INVALID_SCHEDULE');
    await assert.rejects(host.setSchedule({ shell: 'calc' }), (e) => e.code === 'PAPER_INVALID_SCHEDULE');
    assert.equal(fs.existsSync(files.config), false, 'failed validation writes nothing');

    // Save config under the host data folder; renderer paths are never accepted or used.
    const saved = await host.saveConfig({
      experiment, taskName: 'Atlas Paper Test', observations, truths,
      schedule: { enabled: true, paused: false, timezone: 'UTC', runAtLocal: '09:00' },
    });
    assert.equal(saved.configured, true);
    assert.equal(saved.experiment.id, 'exp-main');
    assert.equal(saved.observationCount, 3);
    assert.equal(saved.truthCount, 2);
    assert.equal(saved.schedule.enabled, true);
    assert.equal(files.config.startsWith(root), true);
    assert.equal(JSON.parse(fs.readFileSync(files.config, 'utf8')).observationsFile, files.observations);
    status = host.status();
    assert.equal(status.configured, true);
    assert.equal(status.observations, 3);
    assert.equal(status.truths, 2);

    // Register through fixed schtasks.exe argv; never a shell and never a renderer-supplied path.
    const taskName = 'Atlas Paper Test';
    const registered = await host.registerTask();
    assert.equal(registered.registered, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].bin, 'schtasks.exe');
    assert.deepEqual(calls[0].args.slice(0, 8), ['/Create', '/TN', taskName, '/SC', 'DAILY', '/ST', '09:00', '/TR']);
    assert.equal(calls[0].args[8], `"${nodeExe}" "${path.join(__dirname, '..', 'lib', 'paperTest.cjs')}" --config "${files.config}"`);
    assert.deepEqual(calls[0].args.slice(9), ['/F']);
    status = host.status();
    assert.equal(status.task.registered, true);
    assert.equal(status.task.taskName, taskName);
    assert.equal(status.task.lastRegisteredAt, '2026-01-10T08:00:00.000Z');
    assert.equal(JSON.parse(fs.readFileSync(files.task, 'utf8')).registered, true);

    // Run now before the scheduled time still runs (force), scores available truth and skips future data.
    const firstRun = host.runNow();
    assert.equal(firstRun.result.ran, true);
    assert.equal(firstRun.result.plan.reason, 'manual run requested');
    assert.equal(firstRun.result.addedPredictions, 1);
    assert.equal(firstRun.result.addedScores, 1);
    assert.match(firstRun.result.reasons.join(' '), /not available by 2026-01-10/);
    assert.equal(firstRun.status.lastRun.ok, true);
    assert.equal(firstRun.status.totals.predictions, 1);
    assert.equal(firstRun.status.totals.scores, 1);
    assert.equal(firstRun.status.totals.open, 0);
    const ledger = fs.readFileSync(files.ledger, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.deepEqual(ledger.map((event) => event.type), ['prediction', 'score', 'run']);
    assert.equal(ledger[0].dateKey, '2026-01-09');
    assert.equal(ledger[0].predicted, 2);
    assert.equal(ledger[1].actual, 2);
    assert.equal(ledger[2].ok, true);

    // A second run-now the same day is allowed but never duplicates a prediction or a score.
    const secondRun = host.runNow();
    assert.equal(secondRun.result.ran, true);
    assert.equal(secondRun.result.addedPredictions, 0);
    assert.equal(secondRun.result.addedScores, 0);
    assert.match(secondRun.result.reasons.join(' '), /already predicted/);

    // Pause, timezone and stop changes are local trusted settings: they never call schtasks without a new grant.
    calls.length = 0;
    const paused = await host.setSchedule({ mode: 'paused' });
    assert.equal(paused.schedule.paused, true);
    assert.equal(paused.schedule.enabled, true);
    assert.equal(calls.length, 0);
    assert.equal(paused.status.task.registered, true);
    assert.equal(paused.status.task.inSync, true);

    // Changing timezone while registered updates the stored schedule and reports the task as out of sync.
    const tz = await host.setSchedule({ timezone: 'America/New_York' });
    assert.equal(tz.schedule.timezone, 'America/New_York');
    assert.equal(calls.length, 0);
    assert.equal(tz.status.task.inSync, false);
    const resumed = await host.setSchedule({ mode: 'on' });
    assert.equal(resumed.schedule.paused, false);
    assert.equal(calls.length, 0);

    // Task Scheduler only runs in this PC's time zone, so a different saved time zone is refused at register time.
    await assert.rejects(host.registerTask(), (e) => e.code === 'PAPER_INVALID_SCHEDULE' && /time zone/.test(e.message));
    assert.equal(calls.length, 0);

    // A new local run time also stays local until the granted register action refreshes the task.
    const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    await host.setSchedule({ timezone: localZone });
    const retimed = await host.setSchedule({ runAtLocal: '10:30' });
    assert.equal(retimed.schedule.runAtLocal, '10:30');
    assert.equal(calls.length, 0);
    assert.equal(retimed.status.task.inSync, false);
    const refreshed = await host.registerTask();
    assert.equal(refreshed.registered, true);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].args.slice(0, 8), ['/Create', '/TN', taskName, '/SC', 'DAILY', '/ST', '10:30', '/TR']);
    assert.equal(host.status().task.inSync, true);
    assert.equal(JSON.parse(fs.readFileSync(files.task, 'utf8')).timezone, localZone);
    assert.equal(JSON.parse(fs.readFileSync(files.task, 'utf8')).runAt, '10:30');

    // Stop keeps the OS task but disables every scheduled run through the persisted schedule file.
    calls.length = 0;
    const off = await host.setSchedule({ mode: 'off' });
    assert.equal(off.schedule.enabled, false);
    assert.equal(off.status.task.registered, true);
    assert.equal(calls.length, 0);
    assert.equal(JSON.parse(fs.readFileSync(files.schedule, 'utf8')).enabled, false);
    const removed = await host.unregisterTask();
    assert.equal(removed.registered, false);
    assert.deepEqual(calls[0].args, ['/Delete', '/TN', taskName, '/F']);

    // A Task Scheduler failure is reported with its own message and never marks the task registered.
    calls.length = 0;
    await host.setSchedule({ mode: 'on', runAtLocal: '09:00' });
    failNext = 'Access is denied';
    await assert.rejects(host.registerTask(), /Access is denied/);
    assert.equal(host.status().task.registered, false);
    failNext = null;
    const reRegistered = await host.registerTask();
    assert.equal(reRegistered.registered, true);
    failNext = 'Task is locked';
    await assert.rejects(host.unregisterTask(), /Task is locked/);
    assert.equal(host.status().task.registered, true, 'a failed delete keeps the registered state');
    failNext = null;
    await host.unregisterTask();
    assert.equal(host.status().task.registered, false);

    // Missing ground truth leaves a prediction open; future data is skipped; later runs score it.
    clock = new Date('2026-01-13T09:05:00Z');
    await host.saveConfig({
      experiment, taskName, observations: [
        ...observations,
        { dateKey: '2026-01-13', availableAt: '2026-01-13', features: [2] },
        { dateKey: '2026-01-14', availableAt: '2026-01-14', features: [2] },
      ],
      truths: [
        ...truths,
        { dateKey: '2026-01-13', availableAt: '2026-01-13' },
      ],
    });
    const later = host.runNow();
    assert.equal(later.result.addedPredictions, 3);
    assert.equal(later.result.addedScores, 1);
    const reasons = later.result.reasons.join(' ');
    assert.match(reasons, /after the run day/);
    assert.match(reasons, /ground truth is missing; stays open/);
    assert.equal(later.status.totals.predictions, 4);
    assert.equal(later.status.totals.scores, 2);
    assert.equal(later.status.totals.open, 2);
    assert.equal(later.status.lastRun.ok, true);

    // When paused or disabled, the plain runner still records its skip on the manual path? run-now forces a pass,
    // while the scheduled CLI honors pause/off: verify the persisted schedule stays off for scheduled runs.
    await host.setSchedule({ mode: 'off' });
    assert.equal(JSON.parse(fs.readFileSync(files.schedule, 'utf8')).enabled, false);

    // The host validates the exact node.exe path the task will run, and refuses missing or relative paths.
    calls.length = 0;
    const missingNode = path.join(root, 'missing-node', 'node.exe');
    const missingHost = hostLib.create({
      userData: path.join(root, 'missing-node'), platform: 'win32', nodePath: missingNode,
      now: () => clock, runTask,
    });
    await missingHost.saveConfig({ experiment, schedule: { enabled: true, timezone: localZone, runAtLocal: '09:00' } });
    assert.equal(missingHost.status().runtime.nodeAvailable, false);
    assert.match(missingHost.status().runtime.reason, /Node\.js was not found/);
    assert.match(missingHost.status().warnings.join(' '), /Node\.js was not found/);
    await assert.rejects(missingHost.registerTask(), (e) => e.code === 'PAPER_NODE_MISSING');
    // Installing Node at the configured path recovers the host status without a restart.
    fs.mkdirSync(path.dirname(missingNode), { recursive: true });
    fs.writeFileSync(missingNode, '');
    assert.equal(missingHost.status().runtime.nodeAvailable, true);
    assert.equal(missingHost.status().runtime.reason, '');
    assert.doesNotMatch(missingHost.status().warnings.join(' '), /Node\.js was not found/);
    const relativeHost = hostLib.create({
      userData: path.join(root, 'relative-node'), platform: 'win32', nodePath: 'node.exe', now: () => clock, runTask,
    });
    await relativeHost.saveConfig({ experiment, schedule: { enabled: true, timezone: localZone, runAtLocal: '09:00' } });
    await assert.rejects(relativeHost.registerTask(), (e) => e.code === 'PAPER_NODE_MISSING');
    assert.equal(calls.length, 0, 'a missing or relative node path never reaches Task Scheduler');
    assert.equal(hostLib.resolveNodeExecutable('relative/node.exe', { platform: 'win32', existsSync: () => true }).available, false);
    assert.equal(hostLib.resolveNodeExecutable(nodeExe, { platform: 'win32' }).available, true);

    // A build without Windows Task Scheduler reports it and refuses registration with a typed error.
    const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-paper-linux-'));
    try {
      const linuxHost = hostLib.create({ userData: root2, platform: 'linux', now: () => clock, runTask });
      await linuxHost.saveConfig({ experiment, schedule: { enabled: true, timezone: 'UTC', runAtLocal: '09:00' } });
      assert.equal(linuxHost.status().available, false);
      assert.equal(linuxHost.status().task.supported, false);
      await assert.rejects(linuxHost.registerTask(), (e) => e.code === 'PAPER_TASK_UNSUPPORTED');
    } finally {
      fs.rmSync(root2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().then(() => console.log('paper-test-host ok')).catch((error) => { console.error(error); process.exit(1); });
