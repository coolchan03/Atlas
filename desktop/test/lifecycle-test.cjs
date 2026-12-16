'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { stopChild } = require('../lib/childLifecycle.cjs');
const { registerGracefulShutdown } = require('../lib/gracefulShutdown.cjs');
const llama = require('../lib/llama.cjs');

function fakeChild(kill) {
  const child = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.killCalls = 0;
  child.kill = () => { child.killCalls++; return kill(child); };
  return child;
}

(async () => {
  const child = fakeChild((process) => { setTimeout(() => { process.exitCode = 0; process.emit('exit', 0, null); }, 20); return true; });
  let stopped = false;
  const stopping = stopChild(child).then(() => { stopped = true; });
  await Promise.resolve();
  assert.equal(stopped, false, 'shutdown waits for the child exit event');
  await stopping;
  assert.equal(stopped, true);

  const exited = fakeChild(() => true);
  exited.exitCode = 0;
  await stopChild(exited);
  assert.equal(exited.killCalls, 0, 'already-exited children are not killed again');

  const stuck = fakeChild(() => true);
  await assert.rejects(stopChild(stuck, 20), /did not exit within 20ms/);

  let finishCleanup;
  let cleanupCalls = 0;
  let appExited = false;
  const app = new EventEmitter();
  app.quit = () => {
    const event = { prevented: false, preventDefault() { this.prevented = true; } };
    app.emit('before-quit', event);
    appExited = !event.prevented;
  };
  registerGracefulShutdown(app, () => {
    cleanupCalls++;
    return new Promise((resolve) => { finishCleanup = resolve; });
  });
  const firstQuit = { prevented: false, preventDefault() { this.prevented = true; } };
  app.emit('before-quit', firstQuit);
  const duplicateQuit = { prevented: false, preventDefault() { this.prevented = true; } };
  app.emit('before-quit', duplicateQuit);
  assert.equal(firstQuit.prevented, true);
  assert.equal(duplicateQuit.prevented, true);
  assert.equal(cleanupCalls, 0, 'cleanup begins on the next microtask');
  await Promise.resolve();
  assert.equal(cleanupCalls, 1, 'repeated quit requests share one cleanup');
  assert.equal(appExited, false, 'the app remains open while cleanup is pending');
  finishCleanup();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(appExited, true, 'the app quits after cleanup completes');

  await llama.shutdown();
  await assert.rejects(llama.start({}), /Atlantis is shutting down/);
  console.log('lifecycle-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
