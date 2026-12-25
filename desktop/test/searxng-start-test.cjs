'use strict';
// Two quick start calls must share one server process, not spawn two on the same port and leak one.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const searxng = require('../lib/searxng.cjs');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-searxng-'));
  fs.writeFileSync(path.join(dir, 'installed.json'), '{}');
  let spawns = 0;
  const spawnFn = () => {
    spawns += 1;
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    return child;
  };
  const sx = searxng.create({ dir, port: 18999, spawnFn, fetchFn: async () => ({ ok: true, status: 200 }), ps: async () => '' });
  const [a, b] = await Promise.all([sx.start(), sx.start()]);
  assert.strictEqual(spawns, 1, 'one server is started for two calls');
  assert.strictEqual(a.running, true);
  assert.strictEqual(b.running, true);
  sx.stop();
  assert.strictEqual((await sx.start()).running, true);
  assert.strictEqual(spawns, 2, 'a later start after stop starts one new server');
  sx.stop();
  console.log('searxng-start-test ok');
})().catch((e) => { console.error(e); process.exit(1); });
