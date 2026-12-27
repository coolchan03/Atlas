'use strict';
// Browser screenshot validation before Windows OCR reads a temporary file.
const assert = require('node:assert');
const { decodeScreenshotDataUrl } = require('../lib/browserVisual.cjs');

const png = decodeScreenshotDataUrl('data:image/png;base64,iVBORw0KGgo=');
assert.strictEqual(png.ext, 'png');
assert.ok(Buffer.isBuffer(png.bytes) && png.bytes.length > 0);

const jpg = decodeScreenshotDataUrl('data:image/jpeg;base64,/9j/4AAQ');
assert.strictEqual(jpg.ext, 'jpg');
assert.ok(Buffer.isBuffer(jpg.bytes) && jpg.bytes.length > 0);

for (const bad of [undefined, '', 'https://example.com/a.png', 'data:text/html;base64,AAAA', 'data:image/png;base64,', 'data:image/png,notbase64']) {
  assert.ok(decodeScreenshotDataUrl(bad).error, `rejected: ${String(bad)}`);
}
assert.match(decodeScreenshotDataUrl('data:image/svg+xml;base64,AAAA').error, /PNG or JPEG/);
console.log('browser-visual-test ok');
