'use strict';
// The bundled llama.cpp CLI no longer accepts --no-mmap; a disabled mmap must be sent as --load-mode none.
const assert = require('node:assert/strict');
const { buildArgs } = require('../lib/llama.cjs');

const base = {
  model: '/models/tiny-Q4_0.gguf', n_ctx: 4096, n_threads: 4, n_batch: 512,
  n_gpu_layers: 0, flash_attn: true, cache_type_k: 'q8_0', cache_type_v: 'q8_0',
};

const normal = buildArgs(base, 8080, 'cpu');
assert.equal(normal.includes('--no-mmap'), false, 'the removed --no-mmap flag must not be passed');
assert.equal(normal.includes('--load-mode'), false, 'normal loads keep llama.cpp load-mode auto');

const noMmap = buildArgs({ ...base, use_mmap: false }, 8080, 'cpu');
assert.equal(noMmap.includes('--no-mmap'), false, 'the removed --no-mmap flag must not be passed');
const modeAt = noMmap.indexOf('--load-mode');
assert.notEqual(modeAt, -1, 'a disabled mmap is passed with --load-mode');
assert.equal(noMmap[modeAt + 1], 'none');
assert.equal(noMmap.includes('none'), true);

const gpu = buildArgs({ ...base, n_gpu_layers: 99 }, 8080, 'vulkan');
assert.equal(gpu[gpu.indexOf('-ngl') + 1], '99');
assert.equal(gpu.includes('--cache-type-k'), true);
assert.equal(gpu[gpu.indexOf('--cache-type-v') + 1], 'q8_0');

console.log('llama-args-test ok');
