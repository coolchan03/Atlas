'use strict';
// The preload runs sandboxed and cannot require local modules, so this reads its fileUrl function from the source.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'preload.cjs'), 'utf8');
const match = /fileUrl: (\(p\) => .*),\n/.exec(source);
assert.ok(match, 'preload fileUrl not found');
const fileUrl = eval(match[1]);

// What the atlas-file:// protocol handler reads back from the address (desktop/lib/protocol.cjs).
const pathFromUrl = (url) => decodeURIComponent(new URL(url).pathname);

for (const p of ['/C:/Users/Alex/Invoices/Invoice #12.pdf', '/C:/Users/Alex/What now?.png', '/C:/Users/Alex/Q3 100%25 target.pdf', '/C:/Users/Alex/Résumé.docx', 'C:/Users/Alex/plain.txt']) {
  const expected = p.startsWith('/') ? p : `/${p}`;
  assert.equal(pathFromUrl(fileUrl(p)), expected, p);
}
console.log('Desktop file address checks passed.');
