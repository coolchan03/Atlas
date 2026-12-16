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
const request = (contents, permission) => new Promise((resolve) => requestHandler(contents, permission, resolve));

(async () => {
  assert.equal(await request(app, 'clipboard-read'), true);
  assert.equal(await request(external, 'clipboard-read'), false);
  assert.equal(await request(app, 'unknown-permission'), false);
  assert.equal(checkHandler(app, 'media'), true);
  assert.equal(checkHandler(external, 'media'), false);
  assert.equal(checkHandler(app, 'unknown-permission'), false);
  console.log('Desktop session permission integration checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
