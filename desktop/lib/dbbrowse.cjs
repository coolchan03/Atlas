'use strict';
/**
 * Database browser for Windows, read only. Opens a SQLite file the person picked, lists its tables and columns, and runs one
 * SELECT at a time. The file is opened read only, so nothing here can change it, and a query that is not a single SELECT
 * (or WITH, EXPLAIN) is turned away before it reaches the file. Rows come back capped so a huge table cannot fill memory.
 */
const fs = require('node:fs');

const MAX_ROWS = 500;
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

/** Reads at most MAX_ROWS + 1 rows, one at a time where the runtime can, so a SELECT with no LIMIT on a huge table stays small. */
function firstRows(statement, params) {
  if (typeof statement.iterate !== 'function') return statement.all(...params).slice(0, MAX_ROWS + 1);
  const out = [];
  for (const row of statement.iterate(...params)) {
    out.push(row);
    if (out.length > MAX_ROWS) break;
  }
  return out;
}

function rows(db, sql, params = []) {
  const all = firstRows(db.prepare(sql), params);
  const columns = all.length ? Object.keys(all[0]) : [];
  return { columns, rows: all.slice(0, MAX_ROWS).map((r) => columns.map((c) => cell(r[c]))), truncated: all.length > MAX_ROWS };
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

/** The first rows of one table. */
function preview(file, table) {
  const db = open(file);
  try {
    const known = db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('table','view') AND name = ?").get(table);
    if (!known) throw new Error('That table is not in this database.');
    return rows(db, `SELECT * FROM ${quote(table)} LIMIT ${MAX_ROWS + 1}`);
  } finally { db.close(); }
}

/** One read-only query. */
function query(file, sql) {
  const problem = queryProblem(sql);
  if (problem) throw new Error(problem);
  const db = open(file);
  try { return rows(db, String(sql).trim().replace(/;+\s*$/, '')); } finally { db.close(); }
}

module.exports = { schema, preview, query, queryProblem, MAX_ROWS };
