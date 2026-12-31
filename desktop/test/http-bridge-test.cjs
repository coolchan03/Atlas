'use strict';
const assert = require('assert');
const { createHttpBridge } = require('../lib/httpBridge.cjs');

(async () => {
  const seen = [];
  const request = createHttpBridge({ fetch: async (url, init) => { seen.push([url, init]); return { status: 200, headers: new Map([['content-type', 'application/json']]), text: async () => '{"ok":true}' }; } });
  const reply = await request('https://tools.example/mcp', { method: 'POST', headers: { accept: 'application/json' }, body: '{}' });
  assert.deepStrictEqual(reply, { status: 200, headers: { 'content-type': 'application/json' }, body: '{"ok":true}' });
  assert.strictEqual(seen[0][1].body, '{}');
  assert.ok((await request('http://tools.example/mcp', { method: 'POST' })).__err, 'plain http to another computer is refused');
  assert.ok((await request('file:///etc/passwd')).__err, 'files are refused');
  assert.ok((await request('https://tools.example/', { method: 'PUT' })).__err, 'other methods are refused');
  assert.strictEqual((await request('http://127.0.0.1:8080/mcp', { method: 'POST' })).status, 200);
  console.log('PASS http bridge');
})().catch((e) => { console.error(e); process.exit(1); });
