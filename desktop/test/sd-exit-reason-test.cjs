// The image engine's Windows exit codes are explained in plain words, so a failed probe says what to do.
const assert = require('node:assert/strict');
const sd = require('../lib/sd.cjs');

assert.match(sd.explainExitCode(3221225781), /Vulkan runtime DLL\) is missing/);
assert.match(sd.explainExitCode(3221225781), /Reinstall the Atlas Windows app/);
assert.equal(sd.explainExitCode(0), '');
assert.equal(sd.explainExitCode(42), 'exit 42');
console.log('sd-exit-reason-test passed');
