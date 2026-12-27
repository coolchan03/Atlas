'use strict';
/**
 * Local MCP servers: Atlantis starts the server program the person configured (for example `npx -y some-server`) and
 * talks to it with newline-delimited JSON-RPC on its standard input and output. One child stays alive per server
 * (same command, arguments and environment) until it exits or the app quits. The renderer reaches this through
 * `ext:mcp:request`; nothing here approves a call: the approval gate in the app does that first.
 */
const { spawn } = require('node:child_process');

const REQUEST_TIMEOUT_MS = 25000;
const MAX_BUFFER_CHARS = 2 * 1024 * 1024;

function serverKey(server) {
  return JSON.stringify([server.command, server.args || [], server.env || {}]);
}

function finish(entry, id, msg) {
  const pending = entry.pending.get(id);
  if (!pending) return;
  entry.pending.delete(id);
  clearTimeout(pending.timer);
  pending.resolve(msg);
}

function onLine(entry, line) {
  if (!line) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; } // logs or partial junk: not a reply
  if (!msg || typeof msg !== 'object' || msg.id === undefined) return;
  finish(entry, msg.id, msg);
}

function onData(entry, chunk) {
  entry.buffer += chunk;
  let idx;
  while ((idx = entry.buffer.indexOf('\n')) >= 0) {
    onLine(entry, entry.buffer.slice(0, idx).trim());
    entry.buffer = entry.buffer.slice(idx + 1);
  }
  if (entry.buffer.length > MAX_BUFFER_CHARS) entry.buffer = '';
}

function failAll(entry, error) {
  for (const [id, pending] of entry.pending) {
    clearTimeout(pending.timer);
    pending.reject(error);
    entry.pending.delete(id);
  }
}

function create({ spawnFn = spawn, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const children = new Map();

  function getChild(server) {
    const key = serverKey(server);
    const old = children.get(key);
    if (old && !old.dead && old.child.exitCode === null) return old;
    const child = spawnFn(server.command, server.args || [], {
      env: { ...process.env, ...(server.env || {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    const entry = { key, child, buffer: '', pending: new Map(), nextId: 1, dead: false };
    children.set(key, entry);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => onData(entry, chunk));
    child.stderr.on('data', () => { /* the server's own log lines are not shown */ });
    // A broken pipe on stdin (for example after a failed start) must not throw in the main process.
    if (child.stdin) {
      child.stdin.on('error', () => {
        entry.dead = true;
        if (children.get(key) === entry) children.delete(key);
        failAll(entry, new Error('Could not send to the local MCP server. Check that the program is installed and on the PATH.'));
      });
    }
    child.on('error', (err) => {
      entry.dead = true;
      if (children.get(key) === entry) children.delete(key);
      failAll(entry, new Error(`Could not start "${server.command}". Check that it is installed and on the PATH.`));
      return err;
    });
    child.on('exit', () => {
      entry.dead = true;
      if (children.get(key) === entry) children.delete(key);
      failAll(entry, new Error('The local MCP server stopped. Check it again to start it anew.'));
    });
    return entry;
  }

  // A child that does not answer is stopped and forgotten, so the next call starts a fresh one instead of waiting on it forever.
  function dropEntry(entry, error) {
    entry.dead = true;
    if (children.get(entry.key) === entry) children.delete(entry.key);
    try { entry.child.kill(); } catch { /* already gone */ }
    failAll(entry, error);
  }

  function request(server, payload) {
    if (!server || typeof server.command !== 'string' || !server.command.trim()) {
      return Promise.reject(new Error('This local server has no command to run.'));
    }
    if (!payload || typeof payload !== 'object') return Promise.reject(new Error('The MCP request is empty.'));
    const entry = getChild(server);
    const isNotification = payload.id === undefined;
    if (isNotification) {
      try { entry.child.stdin.write(`${JSON.stringify(payload)}\n`); } catch { return Promise.reject(new Error('Could not send to the local MCP server.')); }
      return Promise.resolve({ result: null });
    }
    const id = entry.nextId++;
    const line = `${JSON.stringify({ ...payload, id })}\n`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => dropEntry(entry, new Error('The local server did not answer in time.')), timeoutMs);
      entry.pending.set(id, { resolve, reject, timer });
      try { entry.child.stdin.write(line); } catch {
        clearTimeout(timer);
        entry.pending.delete(id);
        reject(new Error('Could not send to the local MCP server.'));
      }
    });
  }

  function stopAll() {
    for (const entry of children.values()) {
      entry.dead = true;
      try { entry.child.kill(); } catch { /* already gone */ }
      failAll(entry, new Error('Atlantis is closing, so the local MCP server stopped.'));
    }
    children.clear();
  }

  return { request, stopAll };
}

module.exports = { create, serverKey };
