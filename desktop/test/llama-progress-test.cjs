'use strict';
// The load percentage the page watches must keep moving while llama-server reads the weights (its row of dots), or the page's stall
// watch gives up on a big model that is still loading from a slow or cold disk.
const assert = require('node:assert/strict');
const path = require('node:path');
const llama = require('../lib/llama.cjs');

(async () => {
  const p = llama.createLoadProgress();
  p.line('load_tensors: loading model');
  assert.equal(p.value, 40);
  p.line('load_tensors: offloaded 33/33 layers to GPU');
  assert.equal(p.value, 60);
  p.partial('..........'); // 10% of the weights
  assert.ok(p.value > 60 && p.value < 80, `weights loading moves the percentage (got ${p.value})`);
  const mid = p.value;
  p.partial('.'.repeat(60));
  assert.ok(p.value > mid, 'more dots, more progress');
  p.partial('llama_model_loader: - kv 0: general.architecture str = llama'); // a line with dots in it is not progress
  assert.ok(p.value < 80);
  p.line('.'.repeat(100));
  p.line('llama_context: n_ctx = 4096');
  assert.equal(p.value, 80);
  p.line('main: server is listening on http://127.0.0.1:1234');
  assert.equal(p.value, 99);

  // A GPU build that crashes is ended by a signal, so exitCode stays null. The wait must stop at once, not poll for 15 minutes.
  const crashed = { exitCode: null, signalCode: 'SIGSEGV' };
  const t0 = Date.now();
  await assert.rejects(llama.waitHealthy(1, crashed, 15 * 60 * 1000), /signal SIGSEGV/);
  assert.ok(Date.now() - t0 < 1000, 'a crashed engine fails fast');

  // With the stand-in engine, which prints its dots over about 0.75 s: the page sees a value between 60 and 80 on the way.
  if (process.platform !== 'win32') {
    const seen = [];
    llama.init(path.join(__dirname, 'fake-llama'), (_id, pct) => seen.push(pct));
    const s = await llama.start({ model: path.join(__dirname, 'model.gguf'), n_gpu_layers: 0 });
    await llama.stop(s.id);
    assert.ok(seen.some((v) => v > 60 && v < 80), `progress moved while the weights loaded: ${seen.join(', ')}`);
    assert.equal(seen.at(-1), 100);
  }
  console.log('llama-progress-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
