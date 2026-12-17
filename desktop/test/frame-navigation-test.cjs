'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { blocksFrameNavigation, guardFrameNavigation } = require('../lib/frameNavigation.cjs');

// A playground frame cannot leave for a website, but may load another inline page.
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'https://example.com/?data=secret', frameUrl: 'about:srcdoc' }), true);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'http://192.168.1.2/', frameUrl: 'about:srcdoc' }), true);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'about:srcdoc', frameUrl: 'about:srcdoc' }), false);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'data:text/html,hi', frameUrl: 'about:srcdoc' }), false);
// Code pages served from atlas-sandbox: are guarded the same way, and may only move to the next code page.
const codePage = 'atlas-sandbox://page/0123456789abcdef0123456789abcdef';
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'https://example.com/?data=secret', frameUrl: codePage }), true);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'app://atlas/index.html', frameUrl: codePage }), true);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'atlas-file://local/atlas/files/secret.txt', frameUrl: codePage }), true);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'atlas-sandbox://page/fedcba9876543210fedcba9876543210', frameUrl: codePage }), false);
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'atlas-sandbox://page/fedcba9876543210fedcba9876543210', frameUrl: 'about:srcdoc' }), false);
// Browser frames and the main window keep their own rules.
assert.equal(blocksFrameNavigation({ isMainFrame: false, url: 'https://example.com/next', frameUrl: 'https://example.com/' }), false);
assert.equal(blocksFrameNavigation({ isMainFrame: true, url: 'https://example.com/', frameUrl: 'about:srcdoc' }), false);

// The guard is wired to will-frame-navigate and cancels only the blocked navigation.
const contents = new EventEmitter();
guardFrameNavigation(contents);
const navigate = (url, frameUrl) => {
  let prevented = false;
  contents.emit('will-frame-navigate', { isMainFrame: false, url, frame: { url: frameUrl, isDestroyed: () => false }, preventDefault: () => { prevented = true; } });
  return prevented;
};
assert.equal(navigate('https://example.com/?data=secret', 'about:srcdoc'), true);
assert.equal(navigate('https://example.com/next', 'https://example.com/'), false);
assert.equal(navigate('https://example.com/?data=secret', codePage), true);
console.log('Desktop frame navigation checks passed.');
