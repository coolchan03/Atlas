'use strict';
// Diagnostics reads the resident and peak memory of each running llama-server (the model lives in that child process).
const assert = require('node:assert/strict');
const path = require('node:path');
const llama = require('../lib/llama.cjs');

(async () => {
  const status = 'Name:\tllama-server\nVmPeak:\t 9000000 kB\nVmHWM:\t 3145728 kB\nVmRSS:\t 2097152 kB\n';
  assert.deepEqual(llama.parseProcStatus(status), { rssMB: 2048, peakMB: 3072 });
  assert.equal(llama.parseProcStatus('Name:\tx\n'), null, 'no VmRSS line: nothing to report');
  assert.deepEqual(llama.parseProcStatus('VmRSS:\t 1024 kB\n'), { rssMB: 1, peakMB: 1 }, 'no VmHWM: the current value stands in');

  assert.deepEqual(await llama.memory(), [], 'no model running: an empty list, no process started');

  // A real (fake) llama-server child, so the pid lookup is exercised end to end. The stand-in is a Node script without .exe.
  if (process.platform === 'win32') { console.log('llama-memory-test ok'); return; }
  llama.init(path.join(__dirname, 'fake-llama'));
  const s = await llama.start({ model: 'm.gguf', n_gpu_layers: 0, n_ctx: 2048 });
  try {
    const calls = [];
    const fakePs = async (script, input) => {
      calls.push({ script, input });
      return { code: 0, out: `${JSON.stringify({ pid: input.pids[0], ws: 512 * 1024 * 1024, peak: 768 * 1024 * 1024 })}\n`, err: '' };
    };
    const win = await llama.memory({ platform: 'win32', runPs: fakePs });
    assert.equal(win.length, 1);
    assert.equal(win[0].id, s.id);
    assert.equal(win[0].rssMB, 512);
    assert.equal(win[0].peakMB, 768);
    assert.equal(calls.length, 1);
    assert.ok(!calls[0].script.includes(String(calls[0].input.pids[0])), 'the pid is passed as input, never pasted into the script');

    const broken = await llama.memory({ platform: 'win32', runPs: async () => ({ code: 1, out: '', err: 'denied' }) });
    assert.equal(broken[0].rssMB, null, 'a failed reading is left empty, not guessed');

    const linux = await llama.memory({ platform: 'linux', readFile: async (p) => { assert.match(p, /^\/proc\/\d+\/status$/); return status; } });
    assert.equal(linux[0].rssMB, 2048);
    assert.equal(linux[0].peakMB, 3072);
  } finally {
    await llama.stop(s.id);
  }
  console.log('llama-memory-test ok');
})().catch((error) => { console.error(error); process.exit(1); });
