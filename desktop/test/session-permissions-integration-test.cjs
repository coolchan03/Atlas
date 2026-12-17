'use strict';
const assert = require('node:assert/strict');
const { installSessionPermissions } = require('../lib/sessionPermissions.cjs');

let requestHandler;
let checkHandler;
installSessionPermissions({
  setPermissionRequestHandler: (handler) => { requestHandler = handler; },
  setPermissionCheckHandler: (handler) => { checkHandler = handler; },
});

const app = { getURL: () => 'app://atlas/index.html' };
const external = { getURL: () => 'https://example.com' };
const request = (contents, permission, details) => new Promise((resolve) => requestHandler(contents, permission, resolve, details));
const mainAppFrame = { isMainFrame: true, requestingUrl: 'app://atlas/index.html' };
const externalSubframe = { isMainFrame: false, requestingUrl: 'https://example.com/embed' };

(async () => {
  assert.equal(await request(app, 'clipboard-read', mainAppFrame), true);
  assert.equal(await request(app, 'clipboard-read', externalSubframe), false);
  assert.equal(await request(external, 'clipboard-read', { isMainFrame: true, requestingUrl: 'https://example.com' }), false);
  assert.equal(await request(app, 'unknown-permission', mainAppFrame), false);
  assert.equal(checkHandler(app, 'media', 'app://atlas', mainAppFrame), true);
  assert.equal(checkHandler(app, 'media', 'app://atlas', externalSubframe), false);
  assert.equal(checkHandler(external, 'media', 'https://example.com', { isMainFrame: true, requestingUrl: 'https://example.com' }), false);
  assert.equal(checkHandler(app, 'unknown-permission', 'app://atlas', mainAppFrame), false);
  console.log('Desktop session permission integration checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
