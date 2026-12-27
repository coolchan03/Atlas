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
assert.match(extras, /ocr\.probe\(\)/);
assert.match(extras, /ocr\.readPictures/);
// Browser visual fallback: only the main window may ask the main process to OCR a guest screenshot.
assert.match(main, /ipcMain\.handle\('browser:ocr'/);
assert.match(main, /browserVisual\.decodeScreenshotDataUrl\(dataUrl\)/);
assert.match(main, /Only the Atlantis window can read browser screenshots/);
const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.cjs'), 'utf8');
assert.match(preload, /readDataUrl: \(dataUrl\) => inv\('browser:ocr', dataUrl\)/);
const shim = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'src', 'shims', 'webview.tsx'), 'utf8');
assert.match(shim, /el\.capturePage\(\)/);
assert.match(shim, /host\.readDataUrl\(dataUrl\)/);
console.log('browser-webview-test ok');
