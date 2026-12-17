'use strict';
// Code pages (playground, Python, TypeScript, previews) are served from atlas-sandbox://page/<id> so they do not inherit
// the app window's policy. This checks the store and the protocol answers, and that the app window allows these frames.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSandboxPages, PAGE_HEADERS, SCHEME } = require('../lib/sandboxPages.cjs');

(async () => {
  const pages = createSandboxPages({ maxPages: 3, maxBytes: 1024 });
  const html = '<!doctype html><html><head><meta charset="utf-8"></head><body><script>1</script></body></html>';
  const first = pages.register(html);
  assert.match(first.url, /^atlas-sandbox:\/\/page\/[0-9a-f]{32}$/);
  assert.equal(first.url, `${SCHEME}://page/${first.id}`);

  // The page comes back whole, as html, with the headers a frame inside the cross-origin isolated window needs.
  const res = pages.respond(first.url);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), html);
  assert.equal(res.headers.get('content-type'), PAGE_HEADERS['Content-Type']);
  assert.equal(res.headers.get('cross-origin-embedder-policy'), 'credentialless');
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
  // No policy header: the page's own meta policy is the only one that applies.
  assert.equal(res.headers.get('content-security-policy'), null);

  // Unknown, malformed and other-scheme addresses get nothing.
  assert.equal(pages.respond('atlas-sandbox://page/ffffffffffffffffffffffffffffffff').status, 404);
  assert.equal(pages.respond('atlas-sandbox://page/../../etc/passwd').status, 404);
  assert.equal(pages.respond(`atlas-sandbox://other/${first.id}`).status, 404);
  assert.equal(pages.respond(`app://page/${first.id}`).status, 404);
  assert.equal(pages.respond('not a url').status, 404);

  // A released page is gone, and only the newest pages are kept.
  pages.release(first.id);
  assert.equal(pages.respond(first.url).status, 404);
  const kept = [pages.register('a'), pages.register('b'), pages.register('c'), pages.register('d')];
  assert.equal(pages.size(), 3);
  assert.equal(pages.lookup(kept[0].url), null);
  assert.equal(pages.lookup(kept[3].url), 'd');

  // Oversized or non-text pages are refused.
  assert.throws(() => pages.register('x'.repeat(2048)), /too large/);
  assert.throws(() => pages.register(42), /html text/);

  // The app window's policy allows these frames, and the scheme gets no CSP bypass.
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.cjs'), 'utf8');
  assert.match(main, /"frame-src [^"]*atlas-sandbox:/);
  const protocol = fs.readFileSync(path.join(__dirname, '..', 'lib', 'protocol.cjs'), 'utf8');
  assert.match(protocol, /scheme: SANDBOX_SCHEME, privileges: \{ standard: true, secure: true \}/);
  console.log('Desktop sandbox page checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
