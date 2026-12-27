// The image engine's Windows exit codes are explained in plain words, so a failed probe says what to do.
const assert = require('node:assert/strict');
const sd = require('../lib/sd.cjs');

assert.match(sd.explainExitCode(3221225781), /no GPU runtime \(support\/vulkan-1\.dll\)/);
assert.match(sd.explainExitCode(3221225781), /Update the GPU driver/);
assert.equal(sd.explainExitCode(0), '');
assert.equal(sd.explainExitCode(42), 'exit 42');

// A failed GPU probe gives the plain reason in its detail, not only the raw exit code.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-sd-probe-'));
fs.mkdirSync(path.join(dir, 'vulkan'), { recursive: true });
fs.writeFileSync(path.join(dir, 'vulkan', 'sd-cli'), 'x');
sd.init(dir, { real: (p) => p, virtual: (p) => p, spawnSyncProcess: () => ({ status: 3221225781, stdout: '', stderr: '' }) });
const failed = sd.probe('vulkan');
assert.equal(failed.enumerated, false);
assert.match(failed.detail, /no usable GPU/i);
assert.match(failed.detail, /Update the GPU driver/i);
assert.doesNotMatch(failed.detail, /3221225781/);
fs.rmSync(dir, { recursive: true, force: true });
console.log('sd-exit-reason-test passed');
