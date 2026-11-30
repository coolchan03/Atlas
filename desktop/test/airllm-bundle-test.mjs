// node desktop/test/airllm-bundle-test.mjs : the pieces of the AirLLM bundle that can be checked without Windows.
import assert from 'node:assert/strict';
import { patchPth, embedUrl } from '../scripts/airllmPaths.mjs';

const original = 'python312.zip\r\n.\r\n\r\n# Uncomment to run site.main() automatically\r\n#import site\r\n';
const patched = patchPth(original);
assert.deepEqual(patched.trim().split('\r\n'), ['python312.zip', '.', '# Uncomment to run site.main() automatically', 'Lib\\site-packages', 'import site']);
assert.equal(patchPth(patched), patched); // running it twice changes nothing
assert.ok(patchPth('python312.zip\n.\n').includes('import site'));
assert.equal(patchPth('python312.zip\n.\nimport site\n').match(/site-packages/g).length, 1);
assert.equal(embedUrl('3.12.8'), 'https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip');
console.log('AIRLLM BUNDLE TEST PASSED');
