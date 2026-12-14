'use strict';
/**
 * Database browser for Windows, read only. Opens a SQLite file the person picked, lists its tables and columns, and runs one
 * SELECT at a time. The file is opened read only, so nothing here can change it, and a query that is not a single SELECT
 * (or WITH, EXPLAIN) is turned away before it reaches the file. Rows come back one page at a time (500 by default), so a huge
 * table cannot fill memory, while the query itself runs on the whole database: a count, a sum or a filter sees every row, and
 * the reply says how many rows there are in all so the screen can load more.
 */
const fs = require('node:fs');

const MAX_ROWS = 500;
/** The most rows one page may ask for, used when saving every row to a file. */
const MAX_PAGE = 5000;
const MAX_CELL = 2000;

function open(file) {
  if (typeof file !== 'string' || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('That database file was not found.');
  const { DatabaseSync } = require('node:sqlite');
  return new DatabaseSync(file, { readOnly: true });
}

const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Why a query is refused, or null when it may run. */
function queryProblem(sql) {
  const text = String(sql ?? '').replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;+\s*$/, '');
  if (!text) return 'Write a query first.';
  if (text.includes(';')) return 'Run one query at a time.';
  if (!/^(select|with|explain)\b/i.test(text)) return 'Only SELECT queries run here. This browser does not change the database.';
  return null;
}

function cell(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) return `[${v.byteLength} bytes]`;
  if (typeof v === 'string' && v.length > MAX_CELL) return `${v.slice(0, MAX_CELL)}...`;
  return v;
}

/** Reads at most `limit` + 1 rows, one at a time where the runtime can, so only one page is ever in memory. */
function firstRows(statement, params, limit) {
  if (typeof statement.iterate !== 'function') return statement.all(...params).slice(0, limit + 1);
  const out = [];
  for (const row of statement.iterate(...params)) {
    out.push(row);
    if (out.length > limit) break;
  }
  return out;
}

/** The page asked for: from `offset`, at most `limit` rows (500 unless asked, never more than MAX_PAGE). */
function pageOf(page) {
  const offset = Math.max(0, Math.floor(Number(page && page.offset) || 0));
  const limit = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(page && page.limit) || MAX_ROWS)));
  return { offset, limit };
}

/**
 * One page of a SELECT or WITH query, and how many rows it has in all. The query is wrapped, so it runs on the whole
 * database and only the page is read. EXPLAIN cannot be wrapped: its rows are few, and it is read from the start.
 */
function pageRows(db, sql, page) {
  const { offset, limit } = pageOf(page);
  const explain = /^explain\b/i.test(sql);
  const all = explain
    ? firstRows(db.prepare(sql), [], offset + limit).slice(offset)
    : firstRows(db.prepare(`SELECT * FROM (${sql}) LIMIT ? OFFSET ?`), [limit + 1, offset], limit);
  const columns = all.length ? Object.keys(all[0]) : [];
  let total = null;
  if (!explain) { try { total = Number(db.prepare(`SELECT COUNT(*) AS n FROM (${sql})`).get().n); } catch { total = null; } }
  return { columns, rows: all.slice(0, limit).map((r) => columns.map((c) => cell(r[c]))), truncated: all.length > limit, offset, total };
}

/** Tables and views in the file with their columns. */
function schema(file) {
  const db = open(file);
  try {
    const found = db.prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    return found.map((t) => ({
      name: t.name,
      type: t.type,
      columns: db.prepare(`PRAGMA table_info(${quote(t.name)})`).all().map((c) => ({ name: c.name, type: c.type, primaryKey: c.pk > 0 })),
    }));
  } finally { db.close(); }
}

/** One page of a table's rows (the first 500 unless asked). */
function preview(file, table, page) {
  const db = open(file);
  try {
    const known = db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('table','view') AND name = ?").get(table);
    if (!known) throw new Error('That table is not in this database.');
    return pageRows(db, `SELECT * FROM ${quote(table)}`, page);
  } finally { db.close(); }
}

/** One read-only query, one page of its rows at a time. */
function query(file, sql, page) {
  const problem = queryProblem(sql);
  if (problem) throw new Error(problem);
  const db = open(file);
  try { return pageRows(db, String(sql).trim().replace(/;+\s*$/, ''), page); } finally { db.close(); }
}

/**
 * Edit mode. One statement that changes the database (INSERT, UPDATE, DELETE, REPLACE, CREATE, ALTER, DROP), run only after the
 * person turned on edit mode and said yes to the exact query. Anything that reaches past this one file (ATTACH, DETACH, PRAGMA,
 * VACUUM INTO, load_extension) is turned away.
 */
const CHANGE_START = /^(insert|update|delete|replace|create|alter|drop)\b/i;
const NEVER = /\b(attach|detach|pragma|vacuum|load_extension)\b/i;

function changeProblem(sql) {
  const text = String(sql ?? '').replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;+\s*$/, '');
  if (!text) return 'Write a query first.';
  if (text.includes(';')) return 'Run one change at a time.';
  if (NEVER.test(text)) return 'That kind of statement is not allowed here, because it reaches past this database file.';
  if (!CHANGE_START.test(text)) return 'Only INSERT, UPDATE, DELETE, REPLACE, CREATE, ALTER or DROP run as a change.';
  return null;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

/**
 * Runs one change. A backup copy of the whole file goes to `backupDir` first, so the change can be undone by hand, and the change
 * runs inside a transaction, so a failure leaves the file as it was. Returns how many rows changed and where the backup is.
 */
function change(file, sql, backupDir) {
  const problem = changeProblem(sql);
  if (problem) throw new Error(problem);
  if (typeof file !== 'string' || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('That database file was not found.');
  const path = require('node:path');
  let backup = null;
  if (backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    backup = path.join(backupDir, `${path.basename(file).replace(/\.[^.]+$/, '')}-${stamp()}${path.extname(file) || '.db'}`);
    fs.copyFileSync(file, backup);
    // A database in WAL mode keeps its newest rows in a file beside it until they are folded in; copy that too, so the backup is whole.
    if (fs.existsSync(`${file}-wal`)) fs.copyFileSync(`${file}-wal`, `${backup}-wal`);
  }
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec('BEGIN');
    try {
      const out = db.prepare(String(sql).trim().replace(/;+\s*$/, '')).run();
      db.exec('COMMIT');
      return { changes: Number(out.changes) || 0, backup };
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  } finally { db.close(); }
}

module.exports = { schema, preview, query, queryProblem, change, changeProblem, MAX_ROWS, MAX_PAGE };
