'use strict';
// Database browser: reads a real SQLite file, lists tables, caps rows, and refuses anything that is not one SELECT.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { schema, preview, query, queryProblem, MAX_ROWS } = require('../lib/dbbrowse.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbbrowse-'));
const file = path.join(dir, 'sample.db');
const db = new DatabaseSync(file);
db.exec('CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT, note BLOB); CREATE TABLE big (n INTEGER);');
db.prepare('INSERT INTO people (name, note) VALUES (?, ?)').run('Ada', new Uint8Array([1, 2, 3]));
db.prepare('INSERT INTO people (name) VALUES (?)').run('Grace');
const ins = db.prepare('INSERT INTO big (n) VALUES (?)');
for (let i = 0; i < MAX_ROWS + 20; i++) ins.run(i);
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
assert.throws(() => schema(path.join(dir, 'missing.db')), /not found/);
fs.rmSync(dir, { recursive: true, force: true });
console.log('dbbrowse-test ok');
