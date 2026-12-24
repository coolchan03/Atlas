'use strict';
// Windows text reading (lib/ocr.cjs): the PowerShell part only runs on Windows, so these tests feed made-up word lists
// through a stand-in and check how words become pieces with boxes, the same shape the phone's text reader returns.
const assert = require('node:assert');
const { readPictures, wordsToPieces, probe, SCRIPT, PROBE_SCRIPT } = require('../lib/ocr.cjs');
const { appVersionLabel } = require('../lib/versionLabel.cjs');

(async () => {
  // A made-up statement row: date, description and amount far apart on one line, plus a heading on the next line.
  const image = {
    ok: true, width: 1000, height: 1400,
    words: [
      [0, '12/03', 50, 100, 60, 20], [0, 'Card', 160, 100, 50, 20], [0, 'purchase', 215, 100, 90, 20], [0, 'Fuel', 310, 100, 45, 20],
      [0, '45.10', 800, 100, 60, 20],
      [1, 'Checks', 50, 140, 80, 22], [1, 'paid', 135, 140, 45, 22],
    ],
  };
  const pieces = wordsToPieces(image);
  assert.deepStrictEqual(pieces.map((p) => p.text), ['12/03', 'Card purchase Fuel', '45.10', 'Checks paid']);
  assert.ok(Math.abs(pieces[2].left - 0.8) < 1e-9 && Math.abs(pieces[2].top - 100 / 1400) < 1e-9, 'boxes are fractions of the picture');
  assert.deepStrictEqual(wordsToPieces({ width: 0, height: 0, words: [] }), []);

  // readPictures sends the paths as input, never inside the script, and matches answers to paths.
  let seen = null;
  const run = async (script, input) => {
    seen = { script, input };
    return { code: 0, err: '', out: 'noise\n' + JSON.stringify({ language: 'en-US', images: [image, { ok: false, error: 'Bad picture' }] }) + '\n' };
  };
  const out = await readPictures(['C:\\scans\\a.png', 'C:\\scans\\b.png'], { run, language: 'en-US' });
  assert.strictEqual(seen.script, SCRIPT);
  assert.deepStrictEqual(seen.input, { paths: ['C:\\scans\\a.png', 'C:\\scans\\b.png'], language: 'en-US' });
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].lines.length, 4);
  assert.deepStrictEqual(out[1], { error: 'Bad picture' });

  // One picture comes back from PowerShell as an object, not a list.
  const single = await readPictures('C:\\scans\\a.png', { run: async () => ({ code: 0, err: '', out: JSON.stringify({ images: image }) }) });
  assert.strictEqual(single[0].lines[0].text, '12/03');

  // A script failure surfaces its own first error line.
  await assert.rejects(readPictures(['x.png'], { run: async () => ({ code: 1, out: '', err: 'Windows has no text recognition language installed.\nmore' }) }), /no text recognition language/);
  assert.deepStrictEqual(await readPictures([], { run }), []);

  // Probe: runs a real sample read on Windows, reports engine and language, and returns a plain reason on failure.
  let probed = null;
  const ready = await probe({ language: 'en-US', run: async (script, input) => { probed = { script, input }; return { code: 0, out: JSON.stringify({ ok: true, engine: 'windows-media-ocr', language: 'en-US', languages: ['en-US', 'de-DE'], maxImageDimension: 2600, sample: 'ATLAS' }) }; } });
  assert.strictEqual(probed.script, PROBE_SCRIPT);
  assert.deepStrictEqual(probed.input, { language: 'en-US' });
  assert.match(PROBE_SCRIPT, /DrawString\('ATLAS'/);
  assert.match(PROBE_SCRIPT, /RecognizeAsync\(\$bitmap\)/);
  assert.match(PROBE_SCRIPT, /\$read -notmatch '\(\?i\)atlas'/);
  assert.strictEqual(ready.ok, true);
  assert.strictEqual(ready.engine, 'windows-media-ocr');
  assert.strictEqual(ready.language, 'en-US');
  assert.deepStrictEqual(ready.languages, ['en-US', 'de-DE']);
  assert.strictEqual(ready.maxImageDimension, 2600);
  const noLanguage = await probe({ run: async () => ({ code: 0, out: JSON.stringify({ ok: false, engine: 'windows-media-ocr', error: 'Windows has no text recognition language installed.' }) }) });
  assert.strictEqual(noLanguage.ok, false);
  assert.match(noLanguage.error, /no text recognition language/);
  // A probe that threw no error but did not read the sample picture is not ready.
  const unread = await probe({ run: async () => ({ code: 0, out: JSON.stringify({ ok: true, engine: 'windows-media-ocr', language: 'en-US', sample: '' }) }) });
  assert.strictEqual(unread.ok, false);
  assert.match(unread.error, /did not read the test picture/);
  const broken = await probe({ run: async () => ({ code: 1, out: '', err: 'Boom at line 1' }) });
  assert.strictEqual(broken.ok, false);
  assert.match(broken.error, /Boom/);

  // Version label: matches the Windows release title when a build number is present, and stays plain otherwise.
  const version = require('../package.json').version;
  assert.strictEqual(appVersionLabel(version, 180), `${version} (build 180)`);
  assert.strictEqual(appVersionLabel(version, undefined), version);
  assert.strictEqual(appVersionLabel(version, 'x'), version);
  console.log('ocr tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
