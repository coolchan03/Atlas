'use strict';
// Database browser: reads a real SQLite file, lists tables, caps rows, and refuses anything that is not one SELECT.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { schema, preview, query, queryProblem, change, changeProblem, MAX_ROWS, MAX_PAGE } = require('../lib/dbbrowse.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbbrowse-'));
const file = path.join(dir, 'sample.db');
const db = new DatabaseSync(file);
db.exec('CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT, note BLOB); CREATE TABLE big (n INTEGER);');
db.prepare('INSERT INTO people (name, note) VALUES (?, ?)').run('Ada', new Uint8Array([1, 2, 3]));
db.prepare('INSERT INTO people (name) VALUES (?)').run('Grace');
const ins = db.prepare('INSERT INTO big (n) VALUES (?)');
const BIG = MAX_ROWS * 4 + 20;
for (let i = 0; i < BIG; i++) ins.run(i);
db.close();

const tables = schema(file);
assert.deepStrictEqual(tables.map((t) => t.name), ['big', 'people']);
assert.strictEqual(tables[1].columns.find((c) => c.name === 'id').primaryKey, true);

const p = preview(file, 'people');
assert.deepStrictEqual(p.columns, ['id', 'name', 'note']);
assert.strictEqual(p.rows[0][2], '[3 bytes]');
assert.strictEqual(p.rows[1][2], null);
assert.strictEqual(preview(file, 'big').rows.length, MAX_ROWS);
assert.strictEqual(preview(file, 'big').truncated, true);
assert.throws(() => preview(file, 'nope; DROP TABLE people'), /not in this database/);

assert.deepStrictEqual(query(file, 'SELECT name FROM people WHERE id = 2;').rows, [['Grace']]);
for (const bad of ['DELETE FROM people', 'DROP TABLE people', 'INSERT INTO big VALUES (1)', 'SELECT 1; DELETE FROM people', 'PRAGMA writable_schema=1', '', '  -- only a comment']) {
  assert.ok(queryProblem(bad), `should refuse: ${bad}`);
}
assert.throws(() => query(file, 'DELETE FROM people'), /Only SELECT/);
assert.strictEqual(query(file, 'SELECT COUNT(*) AS c FROM people').rows[0][0], 2);
assert.strictEqual(query(file, 'SELECT n FROM big').rows.length, MAX_ROWS);
assert.strictEqual(query(file, 'SELECT n FROM big').truncated, true);
// 500 is a page, not the size of the database: later pages load, totals count every row, and queries see the whole table.
assert.strictEqual(preview(file, 'big').total, BIG);
const second = preview(file, 'big', { offset: MAX_ROWS });
assert.strictEqual(second.rows[0][0], MAX_ROWS);
assert.strictEqual(second.offset, MAX_ROWS);
const last = query(file, 'SELECT n FROM big ORDER BY n', { offset: BIG - 5 });
assert.deepStrictEqual(last.rows.map((r) => r[0]), [BIG - 5, BIG - 4, BIG - 3, BIG - 2, BIG - 1]);
assert.strictEqual(last.truncated, false);
assert.strictEqual(last.total, BIG);
assert.strictEqual(query(file, 'SELECT SUM(n) AS s FROM big').rows[0][0], (BIG * (BIG - 1)) / 2);
assert.strictEqual(query(file, 'SELECT n FROM big WHERE n >= 2000').rows.length, BIG - 2000);
assert.strictEqual(query(file, 'SELECT n FROM big', { limit: 100000 }).rows.length, Math.min(MAX_PAGE, BIG));
assert.strictEqual(query(file, 'WITH t AS (SELECT n FROM big) SELECT COUNT(*) FROM t').rows[0][0], BIG);
assert.ok(query(file, 'EXPLAIN QUERY PLAN SELECT n FROM big').rows.length >= 1);
assert.throws(() => schema(path.join(dir, 'missing.db')), /not found/);

// Edit mode: one change at a time, a backup first, and nothing that reaches past the file.
for (const bad of ['SELECT 1', "ATTACH 'x.db' AS x", 'PRAGMA journal_mode=off', 'VACUUM INTO \'c.db\'', 'DELETE FROM people; DROP TABLE big', '']) {
  assert.ok(changeProblem(bad), `should refuse as a change: ${bad}`);
}
for (const ok of ['INSERT INTO people (id, name) VALUES (3, \'Linus\')', 'UPDATE people SET name = 1', 'CREATE TABLE t (a)', 'DROP TABLE t']) {
  assert.strictEqual(changeProblem(ok), null, ok);
}
const backups = path.join(dir, 'backups');
const added = change(file, "INSERT INTO people (id, name) VALUES (3, 'Linus');", backups);
assert.strictEqual(added.changes, 1);
assert.ok(fs.existsSync(added.backup));
assert.strictEqual(query(file, 'SELECT COUNT(*) FROM people').rows[0][0], 3);
assert.strictEqual(change(file, 'DELETE FROM big WHERE n < 10', null).changes, 10);
assert.strictEqual(query(file, 'SELECT COUNT(*) FROM big').rows[0][0], BIG - 10);
assert.throws(() => change(file, 'INSERT INTO people (id, name) VALUES (3, \'Again\')', null), /UNIQUE|constraint/i);
assert.strictEqual(query(file, 'SELECT COUNT(*) FROM people').rows[0][0], 3);
assert.throws(() => change(file, 'PRAGMA writable_schema=1', null), /not allowed/);
// A database in WAL mode: the backup carries the rows still waiting in the -wal file.
const walFile = path.join(dir, 'wal.db');
const writer = new DatabaseSync(walFile);
writer.exec("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE t (a); INSERT INTO t VALUES (1), (2);");
const walBackup = change(walFile, 'INSERT INTO t VALUES (3)', backups).backup;
writer.close();
assert.strictEqual(query(walBackup, 'SELECT COUNT(*) FROM t').rows[0][0], 2);
fs.rmSync(dir, { recursive: true, force: true });
console.log('dbbrowse-test ok');
