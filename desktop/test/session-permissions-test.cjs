'use strict';
const assert = require('node:assert/strict');
const { allowsPermission, isAtlantisApp } = require('../lib/sessionPermissions.cjs');

const contents = (url) => ({ getURL: () => url });

assert.equal(isAtlantisApp(contents('app://atlas/index.html')), true);
assert.equal(isAtlantisApp(contents('https://example.com')), false);
assert.equal(isAtlantisApp(contents('app://atlas.evil/index.html')), false);
assert.equal(isAtlantisApp(contents('app://atlas:1234/index.html')), false);
assert.equal(isAtlantisApp(contents('invalid url')), false);
assert.equal(allowsPermission(contents('app://atlas/index.html'), 'clipboard-read'), true);
assert.equal(allowsPermission(contents('https://example.com'), 'clipboard-read'), false);
assert.equal(allowsPermission(contents('app://atlas/index.html'), 'unknown-permission'), false);
console.log('Desktop session permission policy checks passed.');
