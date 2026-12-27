'use strict';
/**
 * Audit A04/A06 IPC wiring: paper-test channels use trusted-sender checks, native grants for OS task changes and
 * run-now, and host-owned data only. Screen lease cancel/release/status channels refuse untrusted senders and forged
 * approval flags. Run: node desktop/test/paper-host-ipc-test.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const extras = require('../lib/extras.cjs');

process.env.ATLAS_NO_AUTO_INSTALL = '1';

const experiment = {
  id: 'exp-ipc', features: ['x'], target: 'y', naiveBaseline: 1,
  frozen: { kind: 'linear', means: [0], stds: [1], coefficients: [2], intercept: 1, residualQuantile: 0.2 },
};

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-paper-ipc-'));
  try {
    const handlers = {};
    const ipcMain = { handle: (channel, fn) => { handlers[channel] = fn; } };
    const grants = [];
    let allow = true;
    const fakeGrants = {
      authorize: async (request) => {
        grants.push(request);
        if (!allow) { const error = new Error('The person did not allow this action.'); error.code = 'APPROVAL_DENIED'; throw error; }
        return { grantId: 'g', action: request.action };
      },
      revokeAll: () => {},
    };
    const tasks = [];
    const fakeNode = path.join(root, 'node.exe');
    fs.writeFileSync(fakeNode, '');
    const clock = new Date('2026-01-10T10:00:00Z');
    extras.register({
      ipcMain,
      electron: {
        screen: { getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 100, height: 100 }, size: { width: 100, height: 100 }, scaleFactor: 1 }), getAllDisplays: () => [] },
        desktopCapturer: { getSources: async () => [] },
        shell: { openPath: async () => '' },
      },
      diskfs: { real: (p) => path.join(root, String(p).replace(/^\/+/, '')) },
      userData: root,
      send: () => {},
      secrets: { get: () => null, set: () => {}, remove: () => {} },
      grants: fakeGrants,
      isTrustedSender: (e) => !!e && e.trusted === true,
      settings: { getScreenControl: () => true, setScreenControl: () => {} },
      paperTestOptions: {
        platform: 'win32', nodePath: fakeNode, now: () => clock,
        runTask: async (bin, args) => { tasks.push({ bin, args }); return { code: 0, stdout: 'SUCCESS', stderr: '' }; },
      },
    });
    const trusted = { trusted: true, sender: { id: 7 } };
    const untrusted = { trusted: false, sender: { id: 8 } };

    // Read/config channels require a trusted window but no OS grant.
    let r = await handlers['ext:paper:status'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);
    r = await handlers['ext:paper:status'](trusted, {});
    assert.equal(r.configured, false);
    assert.equal(r.available, true);
    r = await handlers['ext:paper:config:save'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);
    assert.equal(grants.length, 0);
    r = await handlers['ext:paper:config:save'](trusted, {
      experiment, schedule: { enabled: true, paused: false, timezone: 'UTC', runAtLocal: '09:00' },
      observations: [{ dateKey: '2026-01-09', availableAt: '2026-01-09', features: [0.5] }],
      truths: [{ dateKey: '2026-01-09', actual: 2, availableAt: '2026-01-09' }],
    });
    assert.equal(r.configured, true);
    assert.equal(grants.length, 0, 'saving config is a trusted-local write, not an OS action');
    r = await handlers['ext:paper:config:get'](trusted, {});
    assert.equal(r.experiment.id, 'exp-ipc');
    assert.equal(r.observationCount, 1);
    r = await handlers['ext:paper:config:get'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);

    // Register/unregister/run-now require a native grant; untrusted or denied callers never reach schtasks.
    r = await handlers['ext:paper:task:register'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);
    assert.equal(grants.length, 0);
    allow = false;
    r = await handlers['ext:paper:task:register'](trusted, {});
    assert.match(r.__err.message, /did not allow/);
    assert.equal(grants.length, 1);
    assert.equal(grants[0].action, 'paper:task:register');
    assert.equal(grants[0].senderId, 7);
    assert.equal(tasks.length, 0);
    allow = true;
    r = await handlers['ext:paper:task:register'](trusted, {});
    assert.equal(r.registered, true);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].bin, 'schtasks.exe');
    assert.equal(tasks[0].args[0], '/Create');
    assert.equal(extras.HOST_APPROVAL_ACTIONS['paper:task:register'], 'paper:task:register');

    r = await handlers['ext:paper:schedule:set'](untrusted, { mode: 'paused' });
    assert.match(r.__err.message, /Only the Atlantis window/);
    const grantsBeforeSchedule = grants.length;
    r = await handlers['ext:paper:schedule:set'](trusted, { mode: 'paused' });
    assert.equal(r.schedule.paused, true);
    assert.equal(r.status.task.registered, true);
    r = await handlers['ext:paper:schedule:set'](trusted, { mode: 'on' });
    assert.equal(r.schedule.paused, false);
    assert.equal(tasks.length, 1, 'pause and resume are local schedule settings, not OS task changes');
    assert.equal(grants.length, grantsBeforeSchedule, 'local schedule changes never ask for a grant');

    r = await handlers['ext:paper:run:now'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);
    r = await handlers['ext:paper:run:now'](trusted, {});
    assert.equal(r.result.ran, true);
    assert.equal(r.result.addedPredictions, 1);
    assert.equal(r.result.addedScores, 1);
    assert.equal(grants[grants.length - 1].action, 'paper:run:now');
    r = await handlers['ext:paper:task:unregister'](trusted, {});
    assert.equal(r.registered, false);
    assert.equal(grants[grants.length - 1].action, 'paper:task:unregister');
    assert.deepEqual(tasks[tasks.length - 1].args, ['/Delete', '/TN', 'Atlantis Paper Test', '/F']);

    // Screen lease control: trusted-only read/cancel/release, forged flags refused, no approval grant needed.
    const before = grants.length;
    r = await handlers['ext:screen:lease:status'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);
    r = await handlers['ext:screen:lease:status'](trusted, {});
    assert.equal(r.active, false);
    r = await handlers['ext:screen:cancel'](untrusted, {});
    assert.match(r.__err.message, /Only the Atlantis window/);
    r = await handlers['ext:screen:release'](trusted, { approved: true });
    assert.equal(r.__err.code, 'SCREEN_TRUST_FIELDS_FORBIDDEN');
    r = await handlers['ext:screen:cancel'](trusted, { leaseId: 'task-a' });
    assert.equal(r.cancelled, false);
    r = await handlers['ext:screen:release'](trusted, { leaseId: 'task-a' });
    assert.equal(r.released, false);
    assert.equal(grants.length, before, 'lease stop/status never asks for an approval or runs a new action');

    // Disabling screen control clears any active lease and revokes approvals.
    let revoked = 0;
    fakeGrants.revokeAll = () => { revoked += 1; };
    r = await handlers['ext:screen:control:set'](trusted, { enabled: false });
    assert.equal(r.enabled, false);
    assert.equal(revoked, 1);

    extras.stopAll();
    console.log('paper-host-ipc-test ok');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exit(1); });
