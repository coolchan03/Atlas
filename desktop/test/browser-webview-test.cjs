'use strict';
// The Windows shell must allow a guest webview for the in-app browser and keep Node out of it.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.cjs'), 'utf8');
assert.match(main, /webviewTag:\s*true/);
assert.match(main, /will-attach-webview/);
assert.match(main, /delete webPreferences\.preload/);
assert.match(main, /webPreferences\.nodeIntegration = false/);
assert.match(main, /about:blank\|https\?:/);
const extras = fs.readFileSync(path.join(__dirname, '..', 'lib', 'extras.cjs'), 'utf8');
assert.match(extras, /'screen:look': \(req\) => lookWithText\(req\)/);
assert.match(extras, /ocrLib\.readPictures/);
console.log('browser-webview-test ok');
