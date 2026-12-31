'use strict';
const assert = require('node:assert/strict');
const { allowDroppedFile } = require('../lib/droppedFile.cjs');

const granted = [];
const diskfs = { allow: (p) => granted.push(p), virtualFor: (p) => `/C:/Users/Sam/${p.split(/[\\/]/).pop()}` };
const fs = { statSync: (p) => ({ isFile: () => p.endsWith('.pdf') }) };
assert.equal(allowDroppedFile('C:\\Users\\Sam\\statement.pdf', diskfs, fs), '/C:/Users/Sam/statement.pdf');
assert.deepEqual(granted, ['C:\\Users\\Sam\\statement.pdf']);
assert.throws(() => allowDroppedFile('relative.pdf', diskfs, fs), { code: 'EINVAL' });
assert.throws(() => allowDroppedFile('C:\\Users\\Sam\\folder', diskfs, fs), { code: 'EINVAL' });
assert.deepEqual(granted, ['C:\\Users\\Sam\\statement.pdf']);
console.log('Dropped-file access checks passed.');
