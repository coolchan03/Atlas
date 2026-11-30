'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createOrganizer, scan, find, duplicates, planMoves, refuseRoot, categoryOf } = require('../lib/control/organize.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-org-'));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-org-data-'));
const OLD = new Date('2024-03-10T12:00:00Z');
const put = (rel, text, date = OLD) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, date, date); return f; };
put('photo.JPG', 'img1'); put('notes.txt', 'hello'); put('report.pdf', 'pdf'); put('setup.exe', 'exe'); put('data.csv', 'a,b'); put('mystery.zzz', 'x');
put('copy of notes.txt', 'hello'); put('desktop.ini', 'junk'); put('.hidden', 'x'); put('fresh.txt', 'new', new Date());
put('sub/deep.mp3', 'audio');

assert.strictEqual(categoryOf('a.JPG'), 'Images'); assert.strictEqual(categoryOf('a.zzz'), 'Other');
assert.ok(refuseRoot('/'), 'a drive root is refused'); assert.ok(refuseRoot('C:\\Windows\\System32'), 'system folders are refused'); assert.ok(refuseRoot('C:\\Program Files\\App'));
assert.strictEqual(refuseRoot(root), null);

// Scan summarizes and does not change anything.
const s = scan(root);
assert.strictEqual(s.files, 9); // desktop.ini and .hidden skipped
assert.ok(s.byKind.find((k) => k.kind === 'Images').count === 1);
assert.ok(find(root, { name: 'notes' }).found === 2);
assert.ok(find(root, { extensions: ['.mp3'] }).found === 1);
assert.strictEqual(find(root, { newerThanDays: 1 }).found, 1);
assert.strictEqual(duplicates(root).groups.length, 1);

// A plan by type touches only the top level, skips the file changed a moment ago, and moves nothing yet.
const plan = planMoves(root, { by: 'type' });
assert.strictEqual(plan.moves.length, 7);
assert.ok(!plan.moves.some((m) => /fresh\.txt|deep\.mp3/.test(m.from)));
assert.ok(fs.existsSync(path.join(root, 'photo.JPG')));
assert.ok(plan.moves.find((m) => /photo\.JPG$/.test(m.from)).to.endsWith(path.join('Images', 'photo.JPG')));
assert.ok(planMoves(root, { by: 'date' }).moves.every((m) => m.to.includes('2024-03')));
assert.ok(planMoves(path.parse(root).root).error, 'a drive root gives an error, not a plan');

const org = createOrganizer({ dir: data });
const made = org.plan(root, { by: 'type' });
assert.strictEqual(made.moves, 7);
assert.match(made.preview, /Documents: 3/);
assert.ok(org.summary(made.planId).includes('can be undone'));
assert.throws(() => org.apply('nope'), /expired or does not exist/);

// A name that is taken in the destination gets (2); nothing is overwritten.
fs.mkdirSync(path.join(root, 'Documents'), { recursive: true });
fs.writeFileSync(path.join(root, 'Documents', 'notes.txt'), 'someone else\'s notes');
const applied = org.apply(made.planId);
assert.strictEqual(applied.moved, 7);
assert.strictEqual(fs.readFileSync(path.join(root, 'Documents', 'notes.txt'), 'utf8'), 'someone else\'s notes');
assert.strictEqual(fs.readFileSync(path.join(root, 'Documents', 'notes (2).txt'), 'utf8'), 'hello');
assert.ok(fs.existsSync(path.join(root, 'Images', 'photo.JPG')) && !fs.existsSync(path.join(root, 'photo.JPG')));
assert.throws(() => org.apply(made.planId), /expired or does not exist/, 'a plan can only be applied once');
assert.ok(fs.existsSync(path.join(root, 'fresh.txt')) && fs.existsSync(path.join(root, 'sub', 'deep.mp3')));

// Undo puts everything back (and removes the folders it made), except where the original place is now taken.
fs.writeFileSync(path.join(root, 'report.pdf'), 'a new file with the old name');
const undone = org.undo();
assert.strictEqual(undone.restored, 6);
assert.strictEqual(undone.couldNotRestoreCount, 1);
assert.ok(/original spot is taken/.test(undone.couldNotRestore[0]));
assert.ok(fs.existsSync(path.join(root, 'photo.JPG')) && !fs.existsSync(path.join(root, 'Images')));
assert.strictEqual(fs.readFileSync(path.join(root, 'Documents', 'notes.txt'), 'utf8'), 'someone else\'s notes', 'files that were already there stay');
assert.throws(() => org.undo(), /nothing to undo/);

// Duplicates go to _Duplicates, the oldest copy stays.
const dup = org.plan(root, { by: 'duplicates' });
assert.strictEqual(dup.moves, 1);
org.apply(dup.planId);
assert.ok(fs.readdirSync(path.join(root, '_Duplicates')).length === 1);
console.log('organize-test: ok');

// ---- Bulk rename: plan, apply, undo; nothing is overwritten, other folders are not touched.
const r2 = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-ren-'));
const put2 = (rel, text, date = OLD) => { const f = path.join(r2, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, date, date); return f; };
put2('My Holiday Photo.JPG', 'a', new Date('2024-05-01T10:00:00Z')); put2('Other_File Name.txt', 'b', new Date('2024-06-01T10:00:00Z')); put2('already-clean.txt', 'c', new Date('2024-07-01T10:00:00Z')); put2('sub/Keep Me.txt', 'd');
const { planRenames } = require('../lib/control/organize.cjs');
const lower = planRenames(r2, { by: 'lowercase' });
assert.deepStrictEqual(lower.moves.map((m) => path.basename(m.to)).sort(), ['my holiday photo.jpg', 'other_file name.txt']);
assert.deepStrictEqual(planRenames(r2, { by: 'dashes' }).moves.map((m) => path.basename(m.to)).sort(), ['My-Holiday-Photo.JPG', 'Other-File-Name.txt']);
assert.deepStrictEqual(planRenames(r2, { by: 'date-prefix' }).moves.map((m) => path.basename(m.to)).sort(), ['2024-05-01 My Holiday Photo.JPG', '2024-06-01 Other_File Name.txt', '2024-07-01 already-clean.txt']);
assert.deepStrictEqual(planRenames(r2, { by: 'number' }).moves.map((m) => path.basename(m.to)), ['001-My Holiday Photo.JPG', '002-Other_File Name.txt', '003-already-clean.txt']);
assert.ok(planRenames(r2, { by: 'shout' }).error);
assert.ok(planRenames(path.parse(r2).root, { by: 'lowercase' }).error);
const org2 = createOrganizer({ dir: data });
const rp = org2.plan(r2, { by: 'rename-dashes' });
assert.match(rp.preview, /Rename 2 files inside/); assert.match(rp.preview, /My Holiday Photo\.JPG -> My-Holiday-Photo\.JPG/);
fs.writeFileSync(path.join(r2, 'My-Holiday-Photo.JPG'), 'someone else'); // the new name is taken by the time it is applied: it gets (2), nothing is lost
const ra = org2.apply(rp.planId);
assert.strictEqual(ra.moved, 2);
assert.strictEqual(fs.readFileSync(path.join(r2, 'My-Holiday-Photo.JPG'), 'utf8'), 'someone else');
assert.strictEqual(fs.readFileSync(path.join(r2, 'My-Holiday-Photo (2).JPG'), 'utf8'), 'a');
assert.ok(fs.existsSync(path.join(r2, 'sub', 'Keep Me.txt')), 'a sub-folder is left alone unless asked');
assert.strictEqual(org2.undo().restored, 2);
assert.ok(fs.existsSync(path.join(r2, 'My Holiday Photo.JPG')) && fs.existsSync(path.join(r2, 'Other_File Name.txt')));
console.log('organize-test (rename): ok');
