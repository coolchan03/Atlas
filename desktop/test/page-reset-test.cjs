'use strict';
// A reload of the page, or its process dying, must stop the model engines it started: the new page has no handle to them.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { stopEnginesWhenPageResets } = require('../lib/pageReset.cjs');

const tick = () => new Promise((resolve) => setImmediate(resolve));

(async () => {
  const contents = new EventEmitter();
  let stops = 0;
  stopEnginesWhenPageResets(contents, async () => { stops++; });
  contents.emit('did-navigate-in-page');
  await tick();
  assert.equal(stops, 0, 'an in-page navigation keeps the engines');
  contents.emit('did-navigate');
  await tick();
  assert.equal(stops, 1, 'a page load stops the engines');
  contents.emit('render-process-gone', {}, { reason: 'crashed' });
  await tick();
  assert.equal(stops, 2, 'a dead page process stops the engines');

  const failing = new EventEmitter();
  const logged = [];
  stopEnginesWhenPageResets(failing, async () => { throw new Error('stuck'); }, (...a) => logged.push(a.join(' ')));
  failing.emit('did-navigate');
  await tick(); await tick();
  assert.equal(logged.length, 1, 'a failed stop is logged, not thrown');
  assert.match(logged[0], /stuck/);
  console.log('page-reset-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
